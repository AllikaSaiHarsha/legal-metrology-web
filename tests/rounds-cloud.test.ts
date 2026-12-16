import { expect, test, vi, beforeEach, afterEach } from "vitest";
import { claimJob, finishJob } from "@/lib/rounds/operations";
import { assessOnBackend } from "@/lib/rounds/inspections";
import { runAnalysis, RetryLater } from "@/lib/rounds/cloud-worker";
import { enqueueAnalysis } from "@/lib/rounds/enqueue";
import { prisma } from "@/lib/prisma";
import { send } from "@vercel/queue";
import { verifyObject } from "@/lib/rounds/storage";

vi.mock("@vercel/queue", () => ({ send: vi.fn() }));
vi.mock("@/lib/rounds/operations", () => ({ claimJob: vi.fn(), finishJob: vi.fn() }));
vi.mock("@/lib/rounds/inspections", () => ({ assessOnBackend: vi.fn() }));
const previous = { panelId: "old", state: "complete", observations: [] };
const current = { panelId: "new", state: "complete", observations: [] };
const claim = { job: { id: "job", attempts: 1, inspectionId: "inspection", leaseToken: "lease",
  reviews: {}, applicability: {}, previous: [previous], panels: [{id:"new", url:"https://signed.invalid"}] } };

beforeEach(() => {
  vi.stubEnv("ROUNDS_SERVICE_TOKEN", "service");
  vi.stubEnv("ROUNDS_VISION_ORIGIN", "https://vision.example.invalid");
  vi.mocked(claimJob).mockResolvedValue(claim);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

test("a missing object returns immediately even if a runtime holds a second stream branch", async () => {
  vi.stubEnv("SUPABASE_PROJECT_REF", "test");
  vi.stubEnv("S3_BUCKET", "unit");
  vi.stubEnv("S3_ENDPOINT", "https://storage.example.invalid");
  vi.stubEnv("S3_ACCESS_KEY_ID", "unit");
  vi.stubEnv("S3_SECRET_ACCESS_KEY", "unit");
  const [body, other] = new ReadableStream<Uint8Array>().tee();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, { status:404 })));
  try {
    await expect(verifyObject({objectKey:"test",byteLength:12,mime:"image/jpeg",sha256:"abc"})).resolves.toBe(false);
  } finally { void other.cancel(); }
}, 2000);

test("only the job identifier is sent, with a stable deduplication key", async () => {
  vi.spyOn(prisma.analysisJob, "findFirst").mockResolvedValue({ id:"job", attempts:0 } as never);
  await enqueueAnalysis("inspection");
  expect(send).toHaveBeenCalledWith("rounds-analysis", {jobId:"job"}, {idempotencyKey:"job-0-initial"});
});
test("a duplicate delivery cannot process another job or overwrite a result", async () => {
  vi.mocked(claimJob).mockResolvedValue({ job:null,nextCheckSeconds:null });
  await runAnalysis("finished");
  expect(claimJob).toHaveBeenCalledWith("finished");
  expect(finishJob).not.toHaveBeenCalled();
});
test("pending leases delay redelivery without sleeping in a function", async () => {
  vi.mocked(claimJob).mockResolvedValue({job:null,nextCheckSeconds:87});
  await expect(runAnalysis("job")).rejects.toMatchObject({seconds:87});
  expect(finishJob).not.toHaveBeenCalled();
});
test("panel retry retains the earlier reading and finishes with the correct lease", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(current)));
  vi.mocked(finishJob).mockResolvedValue({state:"complete"});
  await runAnalysis("job");
  expect(assessOnBackend).toHaveBeenCalledWith([previous, current], {}, {});
  expect(finishJob).toHaveBeenCalledWith("job",expect.objectContaining({leaseToken:"lease",panels:[current]}));
});
test("temporary service failure requests redelivery without inventing violations", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null,{status:503})));
  vi.mocked(finishJob).mockResolvedValue({state:"queued"});
  await expect(runAnalysis("job")).rejects.toBeInstanceOf(RetryLater);
  expect(finishJob).toHaveBeenCalledWith("job",expect.objectContaining({
    panels:[expect.objectContaining({panelId:"new",state:"failed",observations:[],retryable:true})],
  }));
});
