import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { Actor, hash, requireOwner } from "./auth";
import { HttpError, string, uuid } from "./http";
import { signedObject, uploadHeaders } from "./storage";
import { Assessment, fields, PanelResult, PanelSpec, Review } from "./types";

const json = (value: object) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const limit = 16 * 1024 * 1024;
const includes = {
  product: true, snapshot: true, violations: true, detections: true, events: { orderBy: { revision: "asc" } },
  panels: { where: { supersededAt: null }, orderBy: { ordinal: "asc" } },
  assessments: { orderBy: { revision: "desc" }, take: 1 },
  upload: { include: { receipt: true } },
} satisfies Prisma.InspectionInclude;

export async function inspection(user: Actor, id: string, mutate = false) {
  const row = await prisma.inspection.findFirst({ where: { id, teamId: user.teamId, deletedAt: null }, include: includes });
  if (!row) throw new HttpError(404, "Inspection not found");
  if (mutate || (row.status === "draft" && !row.upload?.receipt)) requireOwner(user, row.ownerId);
  return row;
}

export async function inspectDetail(user: Actor, id: string) {
  const row = await inspection(user, id);
  return { id: row.id, product: { ...row.product, ...(row.snapshot?.data as object || {}) },
    ownerId: row.ownerId, inspector: row.inspector, date: row.date, location: row.location, status: row.status,
    isDemo:user.teamId==="demo",
    createdAt: row.createdAt, revision: row.revision, analysisState: row.analysisState, visitId: row.visitId,
    assessment: row.assessments[0]?.data ?? null, receipt: row.upload?.receipt ?? null,
    panels: row.panels.map(({ objectKey: _key, ...panel }) => ({ ...panel, url: panel.state === "pending" ? null : "/api/v2/inspections/" + row.id + "/evidence/" + panel.id })),
    legacyImage: row.panels.length === 0 && /^(?:https?:\/\/[^/]+)?\/uploads\/[\w.-]+$/.test(row.imageUrl) ? row.imageUrl.replace(/^https?:\/\/[^/]+/, "") : null,
    violations: row.violations, detections: row.detections, reviews: row.events };
}

export async function createInspection(user: Actor, body: Record<string, unknown>) {
  const operationId = string(body.operationId, "operation ID", 36);
  if (!uuid.test(operationId)) throw new HttpError(400, "Invalid operation ID");
  const where = { teamId_operationId: { teamId: user.teamId, operationId } };
  const existing = await prisma.uploadSession.findUnique({ where, include: { receipt: true, inspection: true } });
  const visitId = typeof body.visitId === "string" ? body.visitId : null;
  if (existing) {
    if (existing.inspection.deletedAt) throw new HttpError(404, "Inspection removed");
    requireOwner(user, existing.ownerId);
    if (existing.inspection.visitId !== visitId) throw new HttpError(409, "The visit changed for this operation");
    return { id: existing.inspectionId, receipt: existing.receipt };
  }
  const id = randomUUID();
  const date = typeof body.capturedAt === "string" ? new Date(body.capturedAt) : new Date();
  if (!Number.isFinite(date.getTime())) throw new HttpError(400, "Invalid capture date");
  const location = typeof body.location === "string" ? body.location.trim().slice(0, 240) : "";
  const applicability: Record<string, string> = {};
  if (body.applicability && typeof body.applicability === "object") {
    for (const field of fields) {
      const value = (body.applicability as Record<string, unknown>)[field];
      if (value === "applicable" || value === "not_applicable") applicability[field] = value;
    }
  }
  try {
    return await prisma.$transaction(async tx => {
      if (visitId) {
        const visit = await tx.visit.findFirst({ where: { id: visitId, completedAt: null, stop: { archivedAt: null, route: { teamId: user.teamId, ...(user.role === "admin" ? {} : { assigneeId: user.id }) } } } });
        if (!visit) throw new HttpError(409, "This visit is no longer assigned or open");
      }
      await tx.product.create({ data: { id, name: "", category: "Packaged commodity", manufacturer: "",
        mfgDate: "", expiryDate: "", batchNo: "", netQuantity: "", mrp: null, complianceStatus: "pending" } });
      await tx.inspection.create({ data: { id, productId: id, ownerId: user.id, teamId: user.teamId, visitId,
        inspector: user.name || user.email || user.id, date: date.toISOString(), location, status: "draft", imageUrl: "",
        complianceScore: null, analysisState: "waiting_upload", applicability } });
      await tx.uploadSession.create({ data: { inspectionId: id, operationId, teamId: user.teamId, ownerId: user.id } });
      return { id, receipt: null };
    });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
    const replay = await prisma.uploadSession.findUniqueOrThrow({ where, include: { receipt: true, inspection: true } });
    requireOwner(user, replay.ownerId);
    if (replay.inspection.visitId !== visitId) throw new HttpError(409, "The visit changed for this operation");
    return { id: replay.inspectionId, receipt: replay.receipt };
  }
}

export function parseManifest(value: unknown): PanelSpec[] {
  if (!Array.isArray(value) || !value.length || value.length > 24) throw new HttpError(400, "Supply between 1 and 24 photos");
  const ids = new Set<string>();
  return value.map(panel => {
    const id = panel?.id;
    if (typeof id !== "string" || !uuid.test(id) || ids.has(id)) throw new HttpError(400, "Invalid or duplicate panel ID");
    ids.add(id);
    if (!["image/jpeg", "image/png", "image/webp"].includes(panel.mime)) throw new HttpError(415, "Use JPEG, PNG or WebP");
    if (typeof panel.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(panel.sha256)) throw new HttpError(400, "Invalid photo checksum");
    if (!Number.isInteger(panel.byteLength) || panel.byteLength < 1 || panel.byteLength > limit) throw new HttpError(413, "A photo exceeds the upload limit");
    return { id, label: string(panel.label, "panel label", 80), mime: panel.mime, sha256: panel.sha256, byteLength: panel.byteLength };
  });
}

async function verifyObject(panel: { objectKey: string; sha256: string; byteLength: number }) {
  const request = await signedObject(panel.objectKey, "HEAD", { "x-amz-checksum-mode": "ENABLED" }, true);
  const response = await fetch(request, { cache: "no-store" });
  if (response.status === 404) return false;
  if (!response.ok) throw new HttpError(503, "Evidence storage could not verify the transfer");
  const checksum = Buffer.from(panel.sha256, "hex").toString("base64");
  return response.headers.get("x-amz-checksum-sha256") === checksum
    && Number(response.headers.get("content-length")) === panel.byteLength;
}

export async function registerPanels(user: Actor, id: string, value: unknown) {
  const row = await inspection(user, id, true);
  if (!row.upload) throw new HttpError(409, "This inspection has no upload session");
  const manifest = parseManifest(value);
  const manifestHash = hash(JSON.stringify(manifest));
  await prisma.$transaction(async tx => {
    const locked = await tx.$queryRaw<Array<{manifestHash: string | null; id: string}>>(
      Prisma.sql`SELECT id, "manifestHash" FROM "UploadSession" WHERE "inspectionId" = ${id} FOR UPDATE`);
    const session = locked[0];
    if (session.manifestHash && session.manifestHash !== manifestHash) throw new HttpError(409, "The submitted photo manifest changed");
    if (!session.manifestHash) {
      await tx.uploadSession.update({ where: { id: session.id }, data: { manifestHash, manifest: json(manifest) } });
      await tx.inspectionPanel.createMany({ data: manifest.map((p, ordinal) => ({ ...p, ordinal, inspectionId: id, objectKey: "evidence/" + id + "/" + p.id })) });
      await tx.uploadPart.createMany({ data: manifest.map(({ id }) => ({ id, sessionId: session.id })) });
    }
  });
  const panels = await prisma.inspectionPanel.findMany({ where: { inspectionId: id }, orderBy: { ordinal: "asc" } });
  return { uploads: await Promise.all(panels.map(async panel => {
    if (row.upload?.receipt || await verifyObject(panel)) return { id: panel.id, uploaded: true };
    const headers = uploadHeaders(panel.mime, panel.sha256);
    const signed = await signedObject(panel.objectKey, "PUT", headers);
    return { id: panel.id, uploaded: false, url: signed.url, headers };
  })) };
}

export async function commitInspection(user: Actor, id: string) {
  const row = await inspection(user, id, true);
  const session = row.upload;
  if (!session?.manifestHash || !row.panels.length) throw new HttpError(409, "Register evidence before submitting");
  if (session.receipt) return { id, receipt: session.receipt, analysisState: row.analysisState };
  if (!(await Promise.all(row.panels.map(verifyObject))).every(Boolean)) throw new HttpError(409, "Some photos are missing or failed verification");
  const receipt = await prisma.$transaction(async tx => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM "UploadSession" WHERE id = ${session.id} FOR UPDATE`);
    const replay = await tx.syncReceipt.findUnique({ where: { sessionId: session.id } });
    if (replay) return replay;
    await tx.uploadPart.updateMany({ where: { sessionId: session.id }, data: { verified: true } });
    await tx.inspectionPanel.updateMany({ where: { inspectionId: id }, data: { state: "queued" } });
    const receipt = await tx.syncReceipt.create({ data: { sessionId: session.id } });
    // Prisma DateTime values use UTC even when PostgreSQL's session time zone is local.
    await tx.analysisJob.create({ data: { inspectionId: id, generation: 0, runAfter: new Date(), panelIds: row.panels.map(p => p.id) } });
    await tx.inspection.update({ where: { id }, data: { status: "in-progress", analysisState: "queued" } });
    return receipt;
  });
  return { id, receipt, analysisState: "queued" };
}

export async function evidence(user: Actor, id: string, panelId: string) {
  const row = await inspection(user, id);
  const panel = await prisma.inspectionPanel.findFirst({where:{id:panelId,inspectionId:row.id,state:{not:"pending"}}});
  if (!panel) throw new HttpError(404, "Photo unavailable");
  const asset = await fetch(await signedObject(panel.objectKey, "GET", undefined, true), { cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (!asset.ok || !asset.body) throw new HttpError(404, "Photo unavailable");
  return new Response(asset.body, {headers:{"Content-Type":panel.mime,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}

export async function retryInspection(user: Actor, id: string, panelIds: unknown) {
  const row = await inspection(user, id, true);
  if (!Array.isArray(panelIds) || !panelIds.length || panelIds.some(id => !row.panels.some(p => p.id === id && p.state === "failed"))) {
    throw new HttpError(400, "Select failed photos to retry");
  }
  return prisma.$transaction(async tx => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM "Inspection" WHERE id = ${id} FOR UPDATE`);
    const open = await tx.analysisJob.findFirst({ where: { inspectionId: id, state: { in: ["queued", "running"] } } });
    if (open) return { id: open.id };
    const latest = await tx.analysisJob.aggregate({ where: { inspectionId: id }, _max: { generation: true } });
    const job = await tx.analysisJob.create({ data: { inspectionId: id, generation: (latest._max.generation ?? 0) + 1, runAfter: new Date(), panelIds } });
    await tx.inspectionPanel.updateMany({ where: { inspectionId: id, id: { in: panelIds } }, data: { state: "queued" } });
    await tx.inspection.update({ where: { id }, data: { analysisState: "queued", status: "in-progress" } });
    return { id: job.id };
  });
}

export function previousReviews(events: {field: string; value: Prisma.JsonValue}[]) {
  return Object.fromEntries(events.filter(event => fields.includes(event.field as never)).map(event => [event.field, event.value]));
}

function price(value: string | null | undefined) {
  const match = value?.replace(/,/g, "").match(/^\s*(?:MRP\s*[:\-]?\s*)?(?:₹|Rs\.?\s*|INR\s*)?\s*(\d+(?:\.\d{1,2})?)(?:\s|$)/i);
  return match ? Number(match[1]) : null;
}

export async function persistAssessment(tx: Prisma.TransactionClient, id: string, revision: number, assessment: Assessment, analysisState: string, finalize = false) {
  const current = await tx.inspection.findUniqueOrThrow({ where: { id }, include: { snapshot: true } });
  if (current.deletedAt) return;
  await tx.assessment.create({ data: { inspectionId: id, revision, data: json(assessment) } });
  const value = (field: string) => assessment.fields.find(item => item.id === field)?.value || "";
  const observed = { name: value("product_name"), manufacturer: value("manufacturer"), mfgDate: value("manufacture_date"),
    expiryDate: value("expiry_date"), netQuantity: value("net_quantity"), mrp: price(value("mrp")),
    ...((current.snapshot?.data as Record<string, unknown>)?.manual as object || {}),
    complianceStatus: assessment.verdict === "needs_review" ? "pending" : assessment.verdict.replaceAll("_", "-") };
  await tx.productSnapshot.upsert({ where: { inspectionId: id },
    create: { inspectionId: id, data: json(observed) }, update: { data: json({ ...(current.snapshot?.data as object || {}), ...observed }) } });
  const { location: _location, ...catalog } = observed as typeof observed & { location?: string };
  await tx.product.update({ where: { id: current.productId }, data: catalog });
  for (const field of assessment.fields) {
    const violationId = id + ":" + field.id;
    if (field.outcome === "failed") await tx.violation.upsert({ where: { id: violationId },
      create: { id: violationId, inspectionId: id, ruleCode: "Rule 6 · " + field.id, ruleTitle: field.label,
        description: field.reason, severity: ["mrp", "net_quantity"].includes(field.id) ? "critical" : "major",
        status: finalize && !assessment.provisional ? "open" : "under-review", remediation: "Review the declaration against the package evidence." },
      update: { description: field.reason, status: finalize && !assessment.provisional ? "open" : "under-review" } });
    else await tx.violation.updateMany({ where: { id: violationId }, data: { status: "resolved" } });
  }
  const status = finalize && !assessment.provisional ? "completed" : "in-progress";
  await tx.inspection.update({ where: { id }, data: { revision, analysisState, status: analysisState === "failed" ? "in-progress" : status,
    complianceScore: assessment.score } });
  const reportPanels = await tx.inspectionPanel.findMany({ where:{inspectionId:id,supersededAt:null,state:{not:"pending"}},orderBy:{ordinal:"asc"} });
  const reportReviews = await tx.reviewEvent.findMany({where:{inspectionId:id,revision:{lte:revision}},orderBy:{revision:"asc"}});
  const findings = await tx.violation.findMany({where:{inspectionId:id}});
  await tx.reportRevision.create({ data: { inspectionId: id, revision,
    data: json({ assessment, product: observed, status, inspector: current.inspector, date: current.date, location: current.location,
      panels: reportPanels.map(({objectKey: _objectKey,...panel})=>({...panel,url:"/api/v2/inspections/"+id+"/evidence/"+panel.id})),
      reviews:reportReviews,violations:findings }) } });
}

export async function reviewInspection(user: Actor, id: string, body: Record<string, unknown>) {
  const row = await inspection(user, id, true);
  if (row.revision !== body.revision) throw new HttpError(409, "This inspection changed. Refresh and review again");
  if (!["complete", "failed"].includes(row.analysisState)) throw new HttpError(409, "Wait for analysis to finish before reviewing");
  const reviews = previousReviews(row.events);
  let review: Review | undefined;
  if (body.field !== undefined) {
    if (!fields.includes(body.field as never) || !["passed", "failed", "needs_review", "not_applicable"].includes(String(body.outcome))) {
      throw new HttpError(400, "Invalid review declaration or outcome");
    }
    review = { field: body.field as Review["field"], outcome: body.outcome as Review["outcome"], reason: string(body.reason, "review reason", 2000) };
    if (body.value) review.value = string(body.value, "review value", 2000);
    if (typeof body.observationId === "string") {
      const available = row.panels.some(p => (p.result as PanelResult | null)?.observations.some(o => o.id === body.observationId && o.field === body.field));
      if (!available) throw new HttpError(400, "The reading does not belong to this declaration");
      review.observationId = body.observationId;
    }
    if (review.outcome === "passed" && !review.observationId && !review.value) throw new HttpError(400, "Choose a source reading or provide a value");
    review.original = (row.assessments[0]?.data as Assessment | undefined)?.fields.find(f => f.id === review?.field)?.value;
    reviews[review.field] = json(review) as Prisma.JsonObject;
  }
  const manual: Record<string, string> = { ...((row.snapshot?.data as {manual?:Record<string,string>} | undefined)?.manual || {}) };
  for (const key of ["name", "manufacturer", "batchNo", "location"]) {
    if (typeof body[key] === "string") manual[key] = (body[key] as string).trim().slice(0, 400);
  }
  const assessment = await assessOnBackend(row.panels.map(p => p.result || { state: p.state }), row.applicability, reviews);
  return prisma.$transaction(async tx => {
    const match = await tx.inspection.updateMany({ where: { id, revision: row.revision, analysisState: row.analysisState, deletedAt: null },
      data: { revision: { increment: 1 }, ...(manual.location !== undefined ? { location: manual.location } : {}) } });
    if (!match.count) throw new HttpError(409, "This inspection changed. Refresh and review again");
    if (review) await tx.reviewEvent.create({ data: { inspectionId: id, actorId: user.id, field: review.field, revision: row.revision + 1, value: json(review) } });
    if (Object.keys(manual).length) {
      const data = json({ ...(row.snapshot?.data as object || {}), manual });
      await tx.productSnapshot.upsert({ where: { inspectionId: id }, create: { inspectionId: id, data }, update: { data } });
    }
    await persistAssessment(tx, id, row.revision + 1, assessment, row.analysisState, body.finalize === true);
    return { revision: row.revision + 1, assessment };
  });
}

export async function assessOnBackend(panels: unknown, applicability: unknown, reviews: unknown): Promise<Assessment> {
  const origin = process.env.ROUNDS_VISION_ORIGIN;
  const token = process.env.ROUNDS_SERVICE_TOKEN;
  if (!origin || !token) throw new HttpError(503, "The analysis service is unavailable");
  const response = await fetch(origin.replace(/\/$/, "") + "/api/v1/assessment", { method: "POST",
    headers: { "Content-Type": "application/json", "X-Rounds-Service": token },
    body: JSON.stringify({ panels, applicability, reviews }), redirect: "error", signal: AbortSignal.timeout(12000) }).catch(() => null);
  if (!response?.ok) throw new HttpError(503, "The assessment could not be refreshed. Try again.");
  return response.json();
}

export async function replacePanel(user: Actor, id: string, panelId: string, body: Record<string, unknown>) {
  const row = await inspection(user, id, true);
  const previous = await prisma.inspectionPanel.findFirst({where:{id:panelId,inspectionId:id}});
  if (!row.upload?.receipt || !previous) throw new HttpError(404, "Photo not found");
  if (typeof body.commitId === "string") {
    const replacement = await prisma.inspectionPanel.findFirst({where:{id:body.commitId,inspectionId:id,replacementOfId:panelId}});
    if (!replacement) throw new HttpError(404, "Replacement not found");
    if (replacement.state !== "pending") return {id:replacement.id, state:replacement.state};
    if (!(await verifyObject(replacement))) throw new HttpError(409, "The replacement photo has not been received");
    return prisma.$transaction(async tx=>{
      await tx.$queryRaw(Prisma.sql`SELECT id FROM "Inspection" WHERE id = ${id} FOR UPDATE`);
      const current = await tx.inspectionPanel.findUniqueOrThrow({where:{id:replacement.id}});
      if (current.state !== "pending") return {id:current.id,state:current.state};
      const parent = await tx.inspection.findUniqueOrThrow({where:{id}});
      if (parent.deletedAt) throw new HttpError(404, "Inspection removed");
      if (!["complete","failed"].includes(parent.analysisState)) throw new HttpError(409, "Wait until the current analysis completes");
      const moved=await tx.inspectionPanel.updateMany({where:{id:panelId,supersededAt:null},data:{supersededAt:new Date()}});
      if (!moved.count) throw new HttpError(409, "This photo already has a replacement");
      await tx.inspectionPanel.update({where:{id:replacement.id},data:{state:"queued",supersededAt:null}});
      const latest = await tx.analysisJob.aggregate({where:{inspectionId:id},_max:{generation:true}});
      await tx.analysisJob.create({data:{inspectionId:id,generation:(latest._max.generation??0)+1,runAfter:new Date(),panelIds:[replacement.id]}});
      await tx.inspection.update({where:{id},data:{analysisState:"queued",status:"in-progress"}});
      return {id:replacement.id,state:"queued"};
    });
  }
  if (previous.supersededAt) throw new HttpError(409, "This photo was replaced");
  if (!["complete","failed"].includes(row.analysisState)) throw new HttpError(409, "Wait until the current analysis completes");
  const [part] = parseManifest([body.panel]);
  const replacement = await prisma.inspectionPanel.upsert({
    where:{id:part.id},
    create:{...part,inspectionId:id,ordinal:previous.ordinal,replacementOfId:panelId,
      objectKey:"evidence/"+id+"/"+part.id,supersededAt:new Date()},
    update:{},
  });
  if (replacement.inspectionId !== id || replacement.replacementOfId !== panelId || replacement.sha256 !== part.sha256 || replacement.byteLength !== part.byteLength) {
    throw new HttpError(409, "Replacement photo does not match the original request");
  }
  if (replacement.state !== "pending" || await verifyObject(replacement)) return {id:part.id,uploaded:true};
  const headers = uploadHeaders(part.mime,part.sha256);
  return {id:part.id,uploaded:false,headers,url:(await signedObject(replacement.objectKey,"PUT",headers)).url};
}
