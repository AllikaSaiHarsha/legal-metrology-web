import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { uploadSlot, storeSupabasePanel, verifyObject } from "@/lib/rounds/storage";

const bytes = "sample image";
const panel = {
  id: "2d3455ca-844d-47ac-b889-784ba0e7f768", objectKey: "evidence/a/b",
  mime: "image/jpeg", sha256: createHash("sha256").update(bytes).digest("hex"), byteLength: bytes.length,
};

describe("private Supabase evidence", () => {
  const transport = vi.fn<typeof fetch>();
  beforeEach(() => {
    const settings = {
      SUPABASE_PROJECT_REF: "abcdefghijabcdefghij", NEXTAUTH_URL: "https://workspace.onrender.com",
      NEXTAUTH_SECRET: "unit-test".repeat(5), S3_ENDPOINT: "https://abcdefghijabcdefghij.storage.supabase.co/storage/v1/s3",
      S3_BUCKET: "private", S3_REGION: "ap-south-1", S3_ACCESS_KEY_ID: "test", S3_SECRET_ACCESS_KEY: "fixture",
    };
    for (const [key, value] of Object.entries(settings)) vi.stubEnv(key, value);
    vi.stubGlobal("fetch", transport.mockReset());
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });

  it("binds the grant to a single manifest, writes the bytes and checks stored data", async () => {
    const slot = await uploadSlot(panel);
    expect(slot.url).toBe("https://workspace.onrender.com/api/v2/evidence-upload/" + panel.id);
    expect(slot.url).not.toContain("Signature");
    transport.mockImplementationOnce(async (input, init) => {
      const stored = new Request(input, init);
      expect(stored.method).toBe("PUT");
      expect(new URL(stored.url).pathname).toBe("/storage/v1/s3/private/evidence/a/b");
      expect(new URL(stored.url).searchParams.has("X-Amz-Signature")).toBe(true);
      expect(await stored.text()).toBe(bytes);
      return new Response(null, { status: 200 });
    });
    await storeSupabasePanel(new Request(slot.url, { method: "PUT", headers: slot.headers, body: bytes }), panel);
    for (const [content, expected] of [[bytes, true], [bytes+"!", false], ["wrong image!", false]] as const) {
      transport.mockResolvedValueOnce(new Response(content));
      expect(await verifyObject(panel)).toBe(expected);
    }
    transport.mockResolvedValueOnce(new Response(null, { status: 404 }));
    expect(await verifyObject(panel)).toBe(false);
    transport.mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(verifyObject(panel)).rejects.toMatchObject({ status: 503 });
  });

  it("refuses expired or altered grants, truncated, oversized and substituted bytes before storage", async () => {
    vi.useFakeTimers();
    const slot = await uploadSlot(panel);
    const put = (body: string) => new Request(slot.url, {method:"PUT", body, headers:slot.headers});
    for (const bad of ["bad", bytes+"!", bytes.toUpperCase()]) {
      await expect(storeSupabasePanel(put(bad), panel)).rejects.toThrow();
    }
    await expect(storeSupabasePanel(put(bytes), {...panel, objectKey:"other"})).rejects.toMatchObject({status:403});
    vi.advanceTimersByTime(301000);
    await expect(storeSupabasePanel(put(bytes), panel)).rejects.toMatchObject({status:403});
    expect(transport).not.toHaveBeenCalled();
  });

  it("retains direct presigned uploads and checksum verification on other S3 services", async () => {
    vi.stubEnv("SUPABASE_PROJECT_REF", "");
    vi.stubEnv("S3_ENDPOINT", "https://storage.example.org");
    const slot = await uploadSlot(panel);
    expect(new URL(slot.url).origin).toBe("https://storage.example.org");
    expect(new Headers(slot.headers).get("If-None-Match")).toBe("*");
    transport.mockResolvedValueOnce(new Response(null, { headers: {
      "x-amz-checksum-sha256": Buffer.from(panel.sha256, "hex").toString("base64"),
      "content-length": String(bytes.length),
    }}));
    expect(await verifyObject(panel)).toBe(true);
    expect((transport.mock.calls[0][0] as Request).method).toBe("HEAD");
  });
});

describe("separate browser origin", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  it("allows only the configured Vercel origin and still requires a signed upload grant", async () => {
    const { OPTIONS, PUT } = await import("../src/app/api/v2/evidence-upload/[panel]/route");
    const origin = "https://rounds-fixture.vercel.app";
    vi.stubEnv("ROUNDS_BROWSER_ORIGIN", origin);
    const url = "https://rounds-fixture.onrender.com/api/v2/evidence-upload/" + panel.id;
    const preflight = (value: string) => OPTIONS(new Request(url, {method:"OPTIONS",headers:{Origin:value}}));
    expect(preflight(origin).headers.get("Access-Control-Allow-Origin")).toBe(origin);
    expect(preflight(origin+".example.org").status).toBe(403);
    const response = await PUT(new Request(url, {method:"PUT",headers:{Origin:origin}}),
      {params:Promise.resolve({panel:panel.id})});
    expect(response.status).toBe(403);
    expect(response.headers.has("Access-Control-Allow-Credentials")).toBe(false);
  });
});
