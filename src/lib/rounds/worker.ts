/** Wake-ups carry no job, photo, URL or customer data. PostgreSQL owns delivery. */
export async function notifyWorker() {
  const origin = process.env.ROUNDS_VISION_ORIGIN?.replace(/\/+$/, "");
  const token = process.env.ROUNDS_SERVICE_TOKEN;
  if (!origin || !token || process.env.ROUNDS_WORKER_WAKE === "0") return;

  for (let i = 0; i < 2; i++) {
    try {
      const response = await fetch(origin + "/api/v1/jobs/wake", {
        method: "POST",
        headers: { "X-Rounds-Service": token },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(2500),
      });
      if (response.status === 204) return;
      if (response.status < 500 && response.status !== 429) break;
    } catch {
      // Receipt already committed. A startup or periodic sweep can recover it.
    }
    if (!i) await new Promise(resolve => setTimeout(resolve, 300));
  }
  console.warn("Worker wake failed. Pending jobs will be recovered by the next sweep.");
}
