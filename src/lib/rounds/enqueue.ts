import { send } from "@vercel/queue";
import { prisma } from "@/lib/prisma";

// PostgreSQL owns the job. Only an opaque reference crosses the queue.
export async function enqueueAnalysis(inspectionId: string, recover = false) {
  try {
    const now = Date.now();
    const row = await prisma.analysisJob.findFirst({
      where: { inspectionId, OR: [
        { state: "queued", ...(recover ? { runAfter: { lte: new Date(now - 60000) } } : {}) },
        { state: "running", leaseUntil: { lte: new Date(now) } },
      ] },
      select: { id: true, attempts: true },
    });
    if (!row) return;
    const idempotencyKey = [row.id, row.attempts, recover ? Math.floor(now / 120000) : "initial"].join("-");
    for (let i = 0; i < 3; i++) {
      try {
        await send("rounds-analysis", { jobId: row.id }, { idempotencyKey });
        return;
      } catch {
        if (i < 2) await new Promise(resolve => setTimeout(resolve, 200 * (i + 1)));
      }
    }
  } catch { /* Never turn a committed receipt into an upload failure. */ }
  console.warn("Analysis dispatch deferred. The inspection retains its durable job.");
}
