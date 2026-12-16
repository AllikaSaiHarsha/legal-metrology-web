import { after, NextResponse } from "next/server";
import { teamActivity } from "@/lib/rounds/team";
import { notifyWorker } from "@/lib/rounds/worker";
import { enqueueAnalysis } from "@/lib/rounds/enqueue";

async function dispatch(id: string) {
  if (process.env.ROUNDS_WORKER_MODE === "vercel") await enqueueAnalysis(id);
  else after(notifyWorker);
}
import type { Prisma } from "@prisma/client";
import { demoOfficer } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { actor, hash, requireService, requireOwner, tokens, verifyCredentials } from "@/lib/rounds/auth";
import { fail, HttpError, input, string } from "@/lib/rounds/http";
import { commitInspection, createInspection, evidence, inspectDetail, inspection, registerPanels, replacePanel, retryInspection, reviewInspection } from "@/lib/rounds/inspections";
import { claimJob, completeVisit, dashboard, finishJob, loadVisit, routes, saveRoute, startVisit } from "@/lib/rounds/operations";

export const runtime = "nodejs";
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
type RouteContext = { params: Promise<{ rounds: string[] }> };

async function handle(request: Request, context: RouteContext) {
  try {
    const path = (await context.params).rounds.join("/");
    const verb = request.method;
    if (verb === "POST" && path.startsWith("auth/mobile/")) {
      const body = await input(request);
      if (path === "auth/mobile/demo") {
        const user = await demoOfficer();
        if (!user) throw new HttpError(403, "Demo workspace unavailable");
        const {response,row}=tokens();
        await prisma.mobileSession.create({data:{...row,userId:user.id}});
        return json({...response,user});
      }
      if (path.endsWith("/login")) {
        if (typeof body.password !== "string" || !body.password || body.password.length > 256) {
          throw new HttpError(400, "Invalid password");
        }
        const user = await verifyCredentials(string(body.email, "email"), body.password);
        const { response, row } = tokens();
        await prisma.mobileSession.create({ data: { ...row, userId: user.id } });
        return json({ ...response, user });
      }
      if (path.endsWith("/refresh") || path.endsWith("/logout")) {
        const refreshHash = hash(string(body.refreshToken, "refresh token", 128));
        if (path.endsWith("/logout")) {
          await prisma.mobileSession.updateMany({ where: { refreshHash, revokedAt: null }, data: { revokedAt: new Date() } });
          return json({ success: true });
        }
        const { response, row } = tokens();
        const updated = await prisma.mobileSession.updateMany({ where: { refreshHash, revokedAt: null,
          refreshExpiresAt: { gt: new Date() } }, data: row });
        if (!updated.count) throw new HttpError(401, "Sign in to resume syncing");
        return json(response);
      }
    }
    if (verb === "POST" && path.startsWith("jobs/")) {
      requireService(request);
      if (path === "jobs/claim") return json(await claimJob());
      const job = /^jobs\/([^/]+)\/finish$/.exec(path);
      if (job) return json(await finishJob(job[1], await input(request)));
    }
    const user = await actor(request);
    if (path === "me" && verb === "GET") return json(user);
    if (path === "team" && verb === "GET") return json(await teamActivity(user));
    if (path === "dev-analyze" && verb === "POST" && process.env.NODE_ENV === "development") {
      const origin = process.env.ROUNDS_VISION_ORIGIN?.replace(/\/$/, "");
      const token = process.env.ROUNDS_SERVICE_TOKEN;
      if (!origin || !token) throw new HttpError(503, "Analysis service is not configured.");
      const form = await request.formData();
      const photo = form.get("file");
      if (!(photo instanceof File) || !photo.size || photo.size > 16 * 1024 * 1024) {
        throw new HttpError(400, "Choose a package photo up to 16 MB.");
      }
      const remote = await fetch(origin + "/api/v1/analyze", {
        method: "POST", body: form, headers: { "X-Rounds-Service": token },
        signal: AbortSignal.timeout(65000), redirect: "error", cache: "no-store",
      });
      if (!remote.ok) throw new HttpError(remote.status, "Analysis unavailable.");
      return json(await remote.json());
    }
    if (path === "vision-health" && verb === "GET") {
      const origin=process.env.ROUNDS_VISION_ORIGIN;
      const remote=origin?await fetch(origin.replace(/\/$/,"")+"/api/v1/health",{cache:"no-store",signal:AbortSignal.timeout(12000)}).catch(()=>null):null;
      const health=remote?.ok?await remote.json().catch(()=>null):null;
      return json({available:health?.status==="ok",configured:typeof health?.keys_configured==="number"&&health.keys_configured>0});
    }
    if (path === "dashboard" && verb === "GET") return json(await dashboard(user));
    if (path === "me/preferences") {
      if (verb === "GET") return json((await prisma.userPreference.findUnique({ where: { userId: user.id } }))?.data || {});
      if (verb === "PATCH") {
        const body = await input(request);
        const data = Object.fromEntries(["autoSave","strictReview","emailAlerts","haptics","sounds","saveToGallery"].flatMap(key =>
          typeof body[key] === "boolean" ? [[key, body[key]]] : []));
        const previous = await prisma.userPreference.findUnique({ where: { userId: user.id } });
        const updated = { ...previous?.data as object, ...data };
        await prisma.userPreference.upsert({ where: { userId: user.id }, create: { userId: user.id, data: updated }, update: { data: updated } });
        return json(updated);
      }
    }
    if (path === "inspections") {
      if (verb === "POST") return json(await createInspection(user, await input(request)));
      if (verb === "GET") {
        const params = new URL(request.url).searchParams;
        const q = params.get("q")?.trim().slice(0, 100);
        const page = Math.max(1, Math.min(10000, Number.parseInt(params.get("page") || "1") || 1));
        const status = params.get("status");
        const officer = params.get("officer")?.trim().slice(0, 100);
        const location = params.get("location")?.trim().slice(0, 100);
        const dateFilter = (value: string | null) => value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
        const from = dateFilter(params.get("from"));
        const to = dateFilter(params.get("to"));
        const ownerId = params.get("ownerId")?.trim().slice(0, 128);
        const visible = { teamId: user.teamId, deletedAt: null, status: { not: "draft" },
          ...(ownerId ? { ownerId } : {}) };
        const where: Prisma.InspectionWhereInput = { ...visible,
          ...(officer ? { inspector: { contains: officer, mode: "insensitive" } } : {}),
          ...(location ? { location: { contains: location, mode: "insensitive" } } : {}),
          ...(from || to ? { date: { gte: from, lte: to ? to + "T23:59:59.999Z" : undefined } } : {}),
          status: status && ["completed", "in-progress", "scheduled"].includes(status) ? status :
          status && ["compliant","non-compliant"].includes(status) ? "completed" : { not: "draft" },
          ...(status === "compliant" ? { complianceScore: 100 } : {}),
          ...(status === "non-compliant" ? { complianceScore: { lt: 100 } } : {}),
          ...(status === "violations" ? { violations: { some: { status: { not: "resolved" } } } } : {}),
          ...(q ? { OR: [{ id: { contains: q, mode: "insensitive" as const } }, { inspector: { contains: q, mode: "insensitive" as const } },
            { location: { contains: q, mode: "insensitive" as const } }, { product: { name: { contains: q, mode: "insensitive" as const } } }] } : {}) };
        const [rows, total, inspections, reviewed, compliant, findings, average] = await Promise.all([
          prisma.inspection.findMany({ where, skip: (page - 1) * 20, take: 20,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            include: { product: true, snapshot: true, _count: { select: { violations: { where: { status: { not: "resolved" } } } } } } }),
          prisma.inspection.count({ where }),
          prisma.inspection.count({ where: visible }),
          prisma.inspection.count({ where: { ...visible, status: "completed" } }),
          prisma.inspection.count({ where: { ...visible, status: "completed", complianceScore: 100 } }),
          prisma.inspection.count({ where: { ...visible, violations: { some: { status: { not: "resolved" } } } } }),
          prisma.inspection.aggregate({ where: { ...visible, status: "completed" }, _avg: { complianceScore: true } }),
        ]);
        const items = rows.map(({ snapshot, product, ...row }) => ({
          ...row, product: { ...product, ...(snapshot?.data as Record<string, unknown> | undefined) },
        }));
        return json({ items, page, total, perPage: 20,
          summary: { inspections, reviewed, compliant, findings, average: average._avg.complianceScore } });
      }
    }
    const match = /^inspections\/([^/]+)(?:\/(.+))?$/.exec(path);
    if (match) {
      const [, id, sub] = match;
      if (!sub && verb === "GET") {
        const detail = await inspectDetail(user, id);
        if (process.env.ROUNDS_WORKER_MODE === "vercel" && ["queued", "running"].includes(detail.analysisState)) {
          after(() => enqueueAnalysis(id, true));
        }
        return json(detail);
      }
      if (!sub && verb === "DELETE") {
        await inspection(user, id, true);
        await prisma.inspection.update({ where: { id }, data: { deletedAt: new Date(), deletedBy: user.id } });
        return json({ success: true });
      }
      if (sub === "panels" && verb === "POST") return json(await registerPanels(user, id, (await input(request)).panels));
      if (sub?.startsWith("replace/") && verb === "POST") {
        const result = await replacePanel(user, id, sub.slice(8), await input(request));
        if ("state" in result && result.state === "queued") await dispatch(id);
        return json(result);
      }
      if (sub === "commit" && verb === "POST") {
        const result = await commitInspection(user, id);
        if (result.analysisState === "queued") await dispatch(id);
        return json(result);
      }
      if (sub === "reviews" && verb === "POST") return json(await reviewInspection(user, id, await input(request)));
      if (sub === "retry" && verb === "POST") {
        const result = await retryInspection(user, id, (await input(request)).panelIds);
        await dispatch(id);
        return json(result);
      }
      if (sub?.startsWith("evidence/") && verb === "GET") return evidence(user, id, sub.slice(9));
      if (sub?.startsWith("reports/") && verb === "GET") {
        const full = await inspectDetail(user,id);
        const revision=Number(sub.slice(8));
        const found=await prisma.reportRevision.findUnique({where:{inspectionId_revision:{inspectionId:id,revision}}});
        if(!found)throw new HttpError(404,"Report revision not found");
        return json({...full,...(found.data as object),revision});
      }
      if (sub === "reports" && verb === "GET") {
        await inspection(user, id);
        return json(await prisma.reportRevision.findMany({ where: { inspectionId: id }, orderBy: { revision: "desc" } }));
      }
    }
    if (path.startsWith("sync/") && verb === "GET") {
      const session = await prisma.uploadSession.findUnique({ where: { teamId_operationId: { teamId: user.teamId, operationId: path.slice(5) } },
        include: { receipt: true, inspection: { select: { analysisState: true, deletedAt: true } } } });
      if (!session || session.inspection.deletedAt) throw new HttpError(404, "Operation not found");
      requireOwner(user, session.ownerId);
      return json({ id: session.inspectionId, receipt: session.receipt, analysisState: session.inspection.analysisState });
    }
    if (path === "routes" && verb === "GET") {
      const assignee = new URL(request.url).searchParams.get("assignee");
      return json(await routes(user, assignee || undefined));
    }
    if (path === "routes" && verb === "POST") return json(await saveRoute(user, await input(request)), 201);
    if (/^routes\/[^/]+$/.test(path) && verb === "PATCH") return json(await saveRoute(user, await input(request), path.slice(7)));
    if (/^routes\/[^/]+$/.test(path) && verb === "GET") {
      const route = (await routes(user)).find(r => r.id === path.slice(7));
      if (!route) throw new HttpError(404, "Route not found");
      return json(route);
    }
    if (path === "visits" && verb === "POST") return json(await startVisit(user, string((await input(request)).stopId, "stop ID")));
    const visit = /^visits\/([^/]+)(?:\/commit)?$/.exec(path);
    if (visit && verb === "GET") return json(await loadVisit(user, visit[1]));
    if (visit && (verb === "PATCH" || (verb === "POST" && path.endsWith("/commit")))) {
      if (verb === "PATCH" && (await input(request)).status !== "completed") throw new HttpError(400, "Only visit completion is supported");
      return json(await completeVisit(user, visit[1]));
    }
    throw new HttpError(404, "Endpoint not found");
  } catch (error) { return fail(error); }
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
