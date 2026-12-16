import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { AwsClient } from "aws4fetch";
import { HttpError } from "./http";

const URL_TTL = 300;

// A server runtime may tee the HTTP body. Waiting for cancel() on just
// one branch can hang until the other branch is consumed or released.
function discard(body?: ReadableStream<Uint8Array> | ReadableStreamDefaultReader<Uint8Array> | null) {
  void body?.cancel().catch(() => undefined);
}

export async function signedObject(key: string, method: "PUT" | "GET" | "HEAD" | "DELETE", headers?: HeadersInit, internal = false) {
  const endpoint = (internal && process.env.S3_INTERNAL_ENDPOINT) || process.env.S3_ENDPOINT;
  const { S3_BUCKET: bucket, S3_ACCESS_KEY_ID: accessKeyId, S3_SECRET_ACCESS_KEY: secretAccessKey } = process.env;
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) throw new HttpError(503, "Evidence storage is unavailable");
  const client = new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: process.env.S3_REGION || "us-east-1" });
  const url = new URL(endpoint.replace(/\/$/, "") + "/" + encodeURIComponent(bucket) + "/" + key.split("/").map(encodeURIComponent).join("/"));
  url.searchParams.set("X-Amz-Expires", String(internal && method === "GET" ? 900 : URL_TTL));
  return client.sign(url.toString(), { method, headers, aws: { signQuery: true, allHeaders: Boolean(headers) } });
}

export function uploadHeaders(mime: string, hex: string) {
  return { "Content-Type": mime, "x-amz-checksum-sha256": Buffer.from(hex, "hex").toString("base64"),
    "If-None-Match": "*" };
}

export type UploadPanel = {
  id: string; objectKey: string; mime: string; byteLength: number; sha256: string;
};

function ticket(panel: UploadPanel, until: number) {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new HttpError(503, "Upload signing unavailable");
  return createHmac("sha256", secret).update(JSON.stringify([
    "rounds:put:v1", panel.id, panel.objectKey, panel.mime, panel.byteLength, panel.sha256, until,
  ])).digest("hex");
}

// Supabase S3 has no documented SHA-256 HEAD / conditional PUT contract.
// Give clients a short-lived write grant for exactly the bytes in their manifest.
// Only the server can write the final object. Even concurrent replays must be identical.
// Vercel Hobby accepts 4.5 MB per request. Larger panels go to a
// temporary private key. A replay can never overwrite committed evidence.
function usesStaging(size: number) {
  return process.env.ROUNDS_WORKER_MODE === "vercel" &&
    Boolean(process.env.SUPABASE_PROJECT_REF) && size > 4 * 1024 * 1024;
}

async function acceptStaged(panel: Pick<UploadPanel, "objectKey" | "byteLength" | "sha256" | "mime">) {
  const key = "staging/" + panel.objectKey;
  const request = await signedObject(key, "GET", undefined, true);
  const response = await fetch(request, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(45000) });
  if (!response.ok || !response.body) {
    discard(response.body);
    if (response.status === 404) return false;
    throw new HttpError(503, "Unable to verify the staged upload");
  }
  const reader = response.body.getReader();
  const bytes = new Uint8Array(panel.byteLength);
  let offset = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (offset + value.length > bytes.length) { discard(reader); return false; }
    bytes.set(value, offset);
    offset += value.length;
  }
  if (offset !== bytes.length || createHash("sha256").update(bytes).digest("hex") !== panel.sha256) return false;
  const put = await signedObject(panel.objectKey, "PUT", { "Content-Type": panel.mime }, true);
  const saved = await fetch(put, { body: bytes, cache: "no-store", redirect: "error",
    signal: AbortSignal.timeout(45000) });
  discard(saved.body);
  if (!saved.ok) throw new HttpError(503, "Unable to save the verified photo");
  const remove = await signedObject(key, "DELETE", undefined, true);
  const cleanup = await fetch(remove, { redirect: "error", signal: AbortSignal.timeout(8000) }).catch(() => null);
  discard(cleanup?.body);
  if (!cleanup?.ok) console.warn("Temporary upload cleanup deferred.");
  return true;
}

export async function uploadSlot(panel: UploadPanel) {
  if (usesStaging(panel.byteLength)) {
    const headers = { "Content-Type": panel.mime };
    const upload = await signedObject("staging/" + panel.objectKey, "PUT", headers, true);
    return { url: upload.url, headers };
  }
  if (!process.env.SUPABASE_PROJECT_REF) {
    const headers = uploadHeaders(panel.mime, panel.sha256);
    return { url: (await signedObject(panel.objectKey, "PUT", headers)).url, headers };
  }
  const until = Date.now() + URL_TTL * 1000;
  return {
    url: new URL("/api/v2/evidence-upload/" + panel.id, process.env.NEXTAUTH_URL).href,
    headers: { "Content-Type": panel.mime, "X-Rounds-Upload": until + "." + ticket(panel, until) },
  };
}

export async function storeSupabasePanel(request: Request, panel: UploadPanel) {
  const token = request.headers.get("X-Rounds-Upload") || "";
  const parts = /^(\d{13})\.([0-9a-f]{64})$/.exec(token);
  if (!process.env.SUPABASE_PROJECT_REF || !parts || Number(parts[1]) <= Date.now() ||
    !timingSafeEqual(Buffer.from(parts[2]), Buffer.from(ticket(panel, Number(parts[1]))))) {
    throw new HttpError(403, "Upload expired. Resume to obtain a new upload link.");
  }
  if (request.headers.get("content-type") !== panel.mime ||
      panel.byteLength > 16 * 1024 * 1024 || !request.body) {
    throw new HttpError(400, "Unexpected photo format");
  }
  const bytes = new Uint8Array(panel.byteLength);
  let used = 0;
  const reader = request.body.getReader();
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (used + value.length > bytes.length) {
      discard(reader);
      throw new HttpError(413, "Photo exceeds the registered size");
    }
    bytes.set(value, used);
    used += value.length;
  }
  if (used !== bytes.length || createHash("sha256").update(bytes).digest("hex") !== panel.sha256) {
    throw new HttpError(400, "Photo differs from the registered manifest");
  }
  const put = await signedObject(panel.objectKey, "PUT", { "Content-Type": panel.mime }, true);
  const response = await fetch(put, { body: bytes, cache: "no-store", redirect: "error",
    signal: AbortSignal.timeout(45000) });
  discard(response.body);
  if (!response.ok) throw new HttpError(503, "Storage could not save the photo");
}

export async function verifyObject(panel: Pick<UploadPanel, "objectKey" | "byteLength" | "sha256" | "mime">) {
  const supabase = Boolean(process.env.SUPABASE_PROJECT_REF);
  const request = supabase
    ? await signedObject(panel.objectKey, "GET", undefined, true)
    : await signedObject(panel.objectKey, "HEAD", { "x-amz-checksum-mode": "ENABLED" }, true);
  const response = await fetch(request, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(45000) });
  if (!response.ok) {
    discard(response.body);
    if (response.status === 404) return usesStaging(panel.byteLength) ? acceptStaged(panel) : false;
    throw new HttpError(503, "Evidence storage could not verify the transfer");
  }
  if (!supabase) {
    return response.headers.get("x-amz-checksum-sha256") === Buffer.from(panel.sha256, "hex").toString("base64")
      && Number(response.headers.get("content-length")) === panel.byteLength;
  }
  if (!response.body) return false;
  const reader = response.body.getReader();
  const hash = createHash("sha256");
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > panel.byteLength) { discard(reader); return false; }
    hash.update(value);
  }
  return size === panel.byteLength && hash.digest("hex") === panel.sha256;
}
