import { AwsClient } from "aws4fetch";
import { HttpError } from "./http";

const URL_TTL = 300;

export async function signedObject(key: string, method: "PUT" | "GET" | "HEAD", headers?: HeadersInit, internal = false) {
  const endpoint = (internal && process.env.S3_INTERNAL_ENDPOINT) || process.env.S3_ENDPOINT;
  const { S3_BUCKET: bucket, S3_ACCESS_KEY_ID: accessKeyId, S3_SECRET_ACCESS_KEY: secretAccessKey } = process.env;
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) throw new HttpError(503, "Evidence storage is unavailable");
  const client = new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: process.env.S3_REGION || "us-east-1" });
  const url = new URL(endpoint.replace(/\/$/, "") + "/" + encodeURIComponent(bucket) + "/" + key.split("/").map(encodeURIComponent).join("/"));
  url.searchParams.set("X-Amz-Expires", String(URL_TTL));
  return client.sign(url.toString(), { method, headers, aws: { signQuery: true, allHeaders: Boolean(headers) } });
}

export function uploadHeaders(mime: string, hex: string) {
  return { "Content-Type": mime, "x-amz-checksum-sha256": Buffer.from(hex, "hex").toString("base64"),
    "If-None-Match": "*" };
}
