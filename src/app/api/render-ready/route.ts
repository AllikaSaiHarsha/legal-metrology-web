export const dynamic = "force-dynamic";

// No database queries, keys, or model calls on platform readiness checks.
export async function GET() {
  if (process.env.ROUNDS_SINGLE_CONTAINER !== "1") return new Response(null, { status: 404 });
  const response = await fetch("http://127.0.0.1:7860/api/v1/health", {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(2500),
  }).catch(() => null);
  return new Response(null, {status: response?.ok ? 204 : 503, headers: {"Cache-Control":"no-store"}});
}
