import { claimJob, finishJob } from "./operations";
import { assessOnBackend } from "./inspections";
import type { PanelResult } from "./types";

export class RetryLater extends Error {
  constructor(readonly seconds: number) { super("Analysis scheduled for retry"); }
}

type Photo = { id: string; url: string };

async function processPhoto(inspectionId: string, photo: Photo, cutoff: number): Promise<PanelResult> {
  const origin = process.env.ROUNDS_VISION_ORIGIN;
  const token = process.env.ROUNDS_SERVICE_TOKEN;
  const remaining = cutoff - Date.now();
  const failed: PanelResult = { panelId: photo.id, state: "failed", observations: [],
    retryable: true, error: "Analysis temporarily unavailable" };
  if (!origin || !token || remaining < 5000) return failed;
  try {
    const response = await fetch(new URL("/api/v1/jobs/panel", origin), {
      method: "POST", cache: "no-store", redirect: "error",
      headers: { "Content-Type": "application/json", "X-Rounds-Service": token },
      body: JSON.stringify({ inspectionId, ...photo }),
      signal: AbortSignal.timeout(Math.min(remaining, 145000)),
    });
    if (!response.ok) return failed;
    const result: PanelResult = await response.json();
    if (result.panelId === photo.id && Array.isArray(result.observations) &&
        (result.state === "complete" || result.state === "failed")) return result;
  } catch { /* No signed URLs or provider errors in function logs. */ }
  return failed;
}

export async function runAnalysis(jobId: string) {
  // Reserve time within the 300s function for consolidation and the database commit.
  const cutoff = Date.now() + 220000;
  const { job, nextCheckSeconds } = await claimJob(jobId);
  if (!job) {
    if (nextCheckSeconds) throw new RetryLater(Math.max(1, nextCheckSeconds));
    return; // Already finished, deleted or duplicate delivery.
  }
  const results: PanelResult[] = [];
  for (let i = 0; i < job.panels.length; i += 2) {
    results.push(...await Promise.all(job.panels.slice(i, i + 2).map(
      panel => processPhoto(job.inspectionId, panel, cutoff))));
  }
  const merged = new Map<string, PanelResult>();
  for (const old of job.previous as unknown as PanelResult[]) merged.set(old.panelId, old);
  for (const result of results) merged.set(result.panelId, result);
  const assessment = await assessOnBackend(Array.from(merged.values()), job.applicability, job.reviews);
  const { state } = await finishJob(job.id, { leaseToken: job.leaseToken, panels: results, assessment });
  if (state === "queued") throw new RetryLater(5 * 2 ** job.attempts + 1);
}
