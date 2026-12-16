import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { claimJob } from "@/lib/rounds/operations";
import { notifyWorker } from "@/lib/rounds/worker";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("worker schedule", () => {
  it.each([[null, null], [0.1, 1], [15.8, 16]])("avoids a transaction when delay is %s", async (delay, expected) => {
    const read = vi.spyOn(prisma, "$queryRaw").mockResolvedValue([{ delay }]);
    const write = vi.spyOn(prisma, "$transaction");
    expect(await claimJob()).toEqual({ job: null, nextCheckSeconds: expected });
    expect(read).toHaveBeenCalledOnce();
    expect(write).not.toHaveBeenCalled();
  });
});

describe("private post-commit notification", () => {
  beforeEach(() => {
    vi.stubEnv("ROUNDS_WORKER_WAKE", "1");
    vi.stubEnv("ROUNDS_VISION_ORIGIN", "http://vision:7860/");
    vi.stubEnv("ROUNDS_SERVICE_TOKEN", "test-worker");
  });

  it("only sends service authentication to the configured endpoint", async () => {
    const send = vi.fn().mockResolvedValue({ status: 204 });
    vi.stubGlobal("fetch", send);
    await notifyWorker();
    expect(send).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith("http://vision:7860/api/v1/jobs/wake", {
      method: "POST", headers: { "X-Rounds-Service": "test-worker" },
      redirect: "error", cache: "no-store", signal: expect.any(AbortSignal),
    });
  });

  it("does not initiate a request with a missing secret or disabled worker", async () => {
    const send = vi.fn();
    vi.stubGlobal("fetch", send);
    vi.stubEnv("ROUNDS_WORKER_WAKE", "0");
    await notifyWorker();
    vi.stubEnv("ROUNDS_WORKER_WAKE", "1");
    vi.stubEnv("ROUNDS_SERVICE_TOKEN", "");
    await notifyWorker();
    expect(send).not.toHaveBeenCalled();
  });

  it("bounds retries and redacts errors without failing the receipt", async () => {
    const send = vi.fn().mockResolvedValueOnce({ status: 503 }).mockRejectedValue(new Error("test-worker"));
    vi.stubGlobal("fetch", send);
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(notifyWorker()).resolves.toBeUndefined();
    expect(send).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledOnce();
    expect(JSON.stringify(log.mock.calls)).not.toContain("test-worker");
  });
});
