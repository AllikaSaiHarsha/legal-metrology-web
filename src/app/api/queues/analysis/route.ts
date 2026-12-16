import { handleCallback } from "@vercel/queue";
import { runAnalysis, RetryLater } from "@/lib/rounds/cloud-worker";

export const runtime = "nodejs";
export const maxDuration = 300;

// The queue trigger makes this a private callback, scoped to its deployment.
const callback = handleCallback<{ jobId: string }>(
  async ({ jobId }) => {
    if (typeof jobId !== "string" || !jobId) throw new Error("Invalid analysis job");
    await runAnalysis(jobId);
  },
  { retry: (error) => error instanceof RetryLater ? { afterSeconds: error.seconds } : undefined },
);

export async function POST(request: Request) {
  if (process.env.ROUNDS_WORKER_MODE !== "vercel" || !process.env.VERCEL) {
    return new Response(null, { status: 404 });
  }
  return callback(request);
}
