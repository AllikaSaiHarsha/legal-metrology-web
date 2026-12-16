import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { assessOnBackend } from "@/lib/rounds/inspections";

beforeEach(() => {
  vi.stubEnv("ROUNDS_VISION_ORIGIN", "https://vision.invalid");
  vi.stubEnv("ROUNDS_SERVICE_TOKEN", "test");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("an interrupted assessment retries only the pure calculation", async () => {
  const fetcher = vi.fn().mockRejectedValueOnce(new Error("network"))
    .mockResolvedValueOnce(Response.json({ fields: [] }));
  vi.stubGlobal("fetch", fetcher);
  await expect(assessOnBackend([], {}, {})).resolves.toEqual({ fields: [] });
  expect(fetcher).toHaveBeenCalledTimes(2);
  for (const [url] of fetcher.mock.calls) expect(url).toBe("https://vision.invalid/api/v1/assessment");
  expect(fetcher.mock.calls[0][1].body).toBe(fetcher.mock.calls[1][1].body);
});

test.each([[401,1],[422,1],[503,2]])("bounds retries for HTTP %i", async (status, calls) => {
  const fetcher = vi.fn().mockImplementation(() => Promise.resolve(new Response(null, {status})));
  vi.stubGlobal("fetch", fetcher);
  await expect(assessOnBackend([], {}, {})).rejects.toMatchObject({status:503});
  expect(fetcher).toHaveBeenCalledTimes(calls);
});
