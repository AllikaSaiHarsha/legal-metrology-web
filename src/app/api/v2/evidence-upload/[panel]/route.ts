import { prisma } from "@/lib/prisma";
import { fail, HttpError, uuid } from "@/lib/rounds/http";
import { storeSupabasePanel } from "@/lib/rounds/storage";

export const runtime = "nodejs";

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
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return fail(error); }
}
