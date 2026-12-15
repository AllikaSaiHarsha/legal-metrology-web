import { prisma } from "@/lib/prisma";
import { fail, HttpError, uuid } from "@/lib/rounds/http";
import { storeSupabasePanel } from "@/lib/rounds/storage";

export const runtime = "nodejs";

// The browser can send a signed photo directly to Render without passing a
// large body through a Vercel Function. The upload grant is still mandatory.
function cors(request: Request, response: Response) {
  const origin = request.headers.get("Origin");
  if (origin && origin === process.env.ROUNDS_BROWSER_ORIGIN) {
    response.headers.set("Access-Control-Allow-Origin", origin);
    response.headers.set("Access-Control-Allow-Methods", "PUT");
    response.headers.set("Access-Control-Allow-Headers", "Content-Type, X-Rounds-Upload");
    response.headers.append("Vary", "Origin");
  }
  return response;
}

export function OPTIONS(request: Request) {
  if (!process.env.ROUNDS_BROWSER_ORIGIN || request.headers.get("Origin") !== process.env.ROUNDS_BROWSER_ORIGIN) {
    return new Response(null, { status: 403 });
  }
  return cors(request, new Response(null, { status: 204 }));
}

export async function PUT(request: Request, context: { params: Promise<{ panel: string }> }) {
  try {
    const { panel } = await context.params;
    if (!process.env.SUPABASE_PROJECT_REF || !uuid.test(panel) || !request.headers.has("X-Rounds-Upload")) {
      throw new HttpError(403, "A signed upload grant is required");
    }
    const row = await prisma.inspectionPanel.findFirst({
      where: { id: panel, state: "pending", inspection: { deletedAt: null } },
      select: { id: true, objectKey: true, mime: true, sha256: true, byteLength: true },
    });
    if (!row) throw new HttpError(403, "Upload is no longer available");
    await storeSupabasePanel(request, row);
    return cors(request, new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } }));
  } catch (error) { return cors(request, fail(error)); }
}
