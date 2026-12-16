import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { Actor, requireAdmin } from "./auth";
import { HttpError, string } from "./http";
import { persistAssessment, previousReviews } from "./inspections";
import { signedObject } from "./storage";
import { Assessment, PanelResult, Stop } from "./types";

export async function claimJob(onlyJob?: string) {
  // One read covers queued retries and running leases. An empty queue must
  // not open a write transaction or sweep the inspection tables.
  const [schedule] = await prisma.$queryRaw<Array<{ delay: number | null }>>(Prisma.sql`
    SELECT EXTRACT(EPOCH FROM (MIN(CASE WHEN j.state = 'running' THEN j."leaseUntil"
      ELSE j."runAfter" END) - (now() AT TIME ZONE 'UTC')))::float8 AS delay
    FROM "AnalysisJob" j JOIN "Inspection" i ON i.id = j."inspectionId"
    WHERE i."deletedAt" IS NULL ${onlyJob ? Prisma.sql`AND j.id = ${onlyJob}` : Prisma.empty} AND
      ((j.state = 'queued' AND j.attempts < 4) OR j.state = 'running')`);
  if (schedule.delay === null) return { job: null, nextCheckSeconds: null };
  if (schedule.delay > 0) return { job: null, nextCheckSeconds: Math.ceil(schedule.delay) };

  // The schedule is a hint. Recheck eligibility under the existing row lock.
  const claim = await prisma.$transaction(async tx => {
    await tx.$executeRaw(Prisma.sql`UPDATE "AnalysisJob" SET state = 'failed', "lastError" = 'Worker lease expired'
      WHERE state = 'running' AND "leaseUntil" <= (now() AT TIME ZONE 'UTC') AND attempts >= 4`);
    await tx.$executeRaw(Prisma.sql`UPDATE "Inspection" AS i SET "analysisState" = 'failed' WHERE i."analysisState" = 'running' AND
      EXISTS (SELECT 1 FROM "AnalysisJob" j WHERE j."inspectionId" = i.id AND j.state = 'failed' AND j."lastError" = 'Worker lease expired') AND
      NOT EXISTS (SELECT 1 FROM "AnalysisJob" j WHERE j."inspectionId" = i.id AND j.state IN ('queued','running'))`);
    await tx.$executeRaw(Prisma.sql`UPDATE "InspectionPanel" AS p SET state = 'failed' WHERE p.state = 'queued' AND
      EXISTS (SELECT 1 FROM "Inspection" i WHERE i.id = p."inspectionId" AND i."analysisState" = 'failed')`);
    const [job] = await tx.$queryRaw<Array<{id: string}>>(Prisma.sql`
      SELECT job.id FROM "AnalysisJob" AS job JOIN "Inspection" AS inspection
      ON inspection.id = job."inspectionId"
      WHERE inspection."deletedAt" IS NULL AND job.attempts < 4
      ${onlyJob ? Prisma.sql`AND job.id = ${onlyJob}` : Prisma.empty} AND
      ((job.state = 'queued' AND job."runAfter" <= (now() AT TIME ZONE 'UTC')) OR (job.state = 'running' AND job."leaseUntil" <= (now() AT TIME ZONE 'UTC')))
      ORDER BY job."runAfter", job.id LIMIT 1 FOR UPDATE OF job SKIP LOCKED`);
    if (!job) return null;
    const row = await tx.analysisJob.update({ where: { id: job.id }, data: { state: "running",
      attempts: { increment: 1 }, leaseToken: randomUUID(), leaseUntil: new Date(Date.now() + (onlyJob ? 6 : 15) * 60000) },
      include: { inspection: { include: { panels: { where: { supersededAt: null } }, events: { orderBy: { revision: "asc" } } } } } });
    await tx.inspection.update({ where: { id: row.inspectionId }, data: { analysisState: "running" } });
    return row;
  });
  // A competing worker won the lease, or cleanup exhausted the last attempt.
  if (!claim) return { job: null, nextCheckSeconds: 2 };
  const panels = claim.inspection.panels;
  return { job: { id: claim.id, inspectionId: claim.inspectionId, attempts: claim.attempts, leaseToken: claim.leaseToken, applicability: claim.inspection.applicability,
    reviews: previousReviews(claim.inspection.events), previous: panels.flatMap(p => p.result ? [p.result] : []),
    panels: await Promise.all(panels.filter(p => claim.panelIds.includes(p.id)).map(async p => ({
      id: p.id, url: (await signedObject(p.objectKey, "GET", undefined, true)).url }))) } };
}

export async function finishJob(id: string, body: Record<string, unknown>) {
  if (!Array.isArray(body.panels) || !body.assessment || typeof body.leaseToken !== "string") {
    throw new HttpError(400, "Incomplete job result");
  }
  const panels = body.panels as PanelResult[];
  const assessment = body.assessment as Assessment;
  if (assessment.fields?.length !== 9 || panels.some(p => !["complete", "failed"].includes(p.state) || !Array.isArray(p.observations))) {
    throw new HttpError(400, "Invalid analysis result");
  }
  return prisma.$transaction(async tx => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM "AnalysisJob" WHERE id = ${id} FOR UPDATE`);
    const job = await tx.analysisJob.findUnique({ where: { id }, include: { inspection: true } });
    if (!job || job.state !== "running" || job.leaseToken !== body.leaseToken || !job.leaseUntil || job.leaseUntil < new Date()) {
      throw new HttpError(409, "The job lease expired");
    }
    if (panels.length !== job.panelIds.length || !job.panelIds.every(panelId => panels.filter(p => p.panelId === panelId).length === 1)) {
      throw new HttpError(400, "Result panels do not match the job");
    }
    for (const panel of panels) {
      await tx.inspectionPanel.update({ where: { id: panel.panelId }, data: { state: panel.state, result: panel as unknown as Prisma.InputJsonValue } });
      await tx.detection.deleteMany({ where: { inspectionId: job.inspectionId, panelId: panel.panelId } });
      if (panel.observations.length) await tx.detection.createMany({ data: panel.observations.map(obs => ({
        id: obs.id, inspectionId: job.inspectionId, panelId: panel.panelId, category: obs.field, canonicalField: obs.field,
        label: obs.text, status: obs.outcome === "passed" ? "Passed" : obs.outcome === "failed" ? "Failed" : "Pending",
        boxX: obs.box?.x ?? 0, boxY: obs.box?.y ?? 0, boxWidth: obs.box?.width ?? 0, boxHeight: obs.box?.height ?? 0,
      })) });
    }
    const retry = panels.filter(p => p.retryable && p.state === "failed").map(p => p.panelId);
    const pending = retry.length > 0 && job.attempts < 4;
    const bad = panels.some(p => p.state === "failed");
    const remainingFailed = await tx.inspectionPanel.count({ where: { inspectionId: job.inspectionId, supersededAt: null, state: "failed" } });
    const state = pending ? "queued" : remainingFailed ? "failed" : "complete";
    await tx.analysisJob.update({ where: { id }, data: { state: pending ? "queued" : bad ? "failed" : "complete",
      leaseToken: null, leaseUntil: null, lastError: bad ? "One or more photos need attention" : null,
      ...(pending ? { panelIds: retry, runAfter: new Date(Date.now() + 5000 * 2 ** job.attempts) } : {}) } });
    await persistAssessment(tx, job.inspectionId, job.inspection.revision + 1, assessment, state);
    return { state };
  });
}

export async function dashboard(user: Actor) {
  const recent = await prisma.inspection.findMany({ where: { teamId: user.teamId, deletedAt: null, status: { not: "draft" } },
    orderBy: { createdAt: "desc" }, take: 8, include: { product: true, snapshot: true } });
  const where = { teamId: user.teamId, deletedAt: null, status: { not: "draft" } };
  const [total, compliant, reviewed, openFlags, pending, uploads, delayed, visitCount, completedVisits] = await Promise.all([
    prisma.inspection.count({ where }), prisma.inspection.count({ where: { ...where, status: "completed", complianceScore: 100 } }),
    prisma.inspection.count({ where: { ...where, status: "completed" } }),
    prisma.violation.count({ where: { status: "open", inspection: where } }),
    prisma.inspection.count({ where: { ...where, status: "in-progress" } }),
    prisma.uploadSession.count({ where: { teamId: user.teamId, receipt: null, inspection: { deletedAt: null } } }),
    prisma.analysisJob.count({ where: { inspection: where, OR: [{ state: "failed" }, { state: "queued", runAfter: { lt: new Date(Date.now() - 60000) } }] } }),
    prisma.visit.count({ where: { stop: { route: { teamId: user.teamId } } } }),
    prisma.visit.count({ where: { completedAt: { not: null }, stop: { route: { teamId: user.teamId } } } }),
  ]);
  return { total, reviewed, complianceRate: reviewed ? Math.round(100 * compliant / reviewed) : null,
    openFlags, pending, uploads, delayed, visitCount, completedVisits, recent: recent.map(row => ({
      id: row.id, date: row.date, inspector: row.inspector, status: row.status, product: (row.snapshot?.data as { name?: string } | undefined)?.name || row.product.name, score: row.complianceScore })) };
}

const routeWithStops = {
  stops: { where: { archivedAt: null }, orderBy: { ordinal: "asc" }, include: {
    visit: { include: { inspections: { where: { deletedAt: null, status: { not: "draft" } },
      select: { id: true, status: true, analysisState: true, product: { select: { name: true } },
        upload: { select: { receipt: { select: { id: true, receivedAt: true } } } } } } } }
  } }
} satisfies Prisma.RouteInclude;

export function routes(user: Actor, assignee?: string) {
  return prisma.route.findMany({ where: { teamId: user.teamId, assigneeId: user.role === "admin" ? assignee : user.id },
    orderBy: [{ date: "desc" }, { name: "asc" }], take: 60, include: routeWithStops });
}

function parseStop(value: Partial<Stop>, ordinal: number): Stop {
  if (!value || typeof value !== "object") throw new HttpError(400, "Invalid stop");
  const latitude = value.latitude ?? null;
  const longitude = value.longitude ?? null;
  if ((latitude === null) !== (longitude === null) || (latitude !== null && (!Number.isFinite(latitude) || Math.abs(latitude) > 90))
      || (longitude !== null && (!Number.isFinite(longitude) || Math.abs(longitude) > 180))) {
    throw new HttpError(400, "Supply valid latitude and longitude or leave both blank");
  }
  if (!Number.isInteger(value.expected) || value.expected! < 0 || value.expected! > 999) throw new HttpError(400, "Invalid expected package count");
  return { id: value.id, name: string(value.name, "shop name"), address: string(value.address, "address"),
    ordinal, latitude, longitude, expected: value.expected! };
}

export async function saveRoute(user: Actor, body: Record<string, unknown>, id?: string) {
  requireAdmin(user);
  const name = string(body.name, "route name");
  const date = string(body.date, "route date", 10);
  const when = new Date(date + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(when.getTime()) || !when.toISOString().startsWith(date)) throw new HttpError(400, "Invalid route date");
  const assigneeId = string(body.assigneeId, "assignee");
  if (!await prisma.user.findFirst({ where: { id: assigneeId, teamId: user.teamId } })) throw new HttpError(400, "Choose an officer on this team");
  if (!Array.isArray(body.stops) || !body.stops.length || body.stops.length > 60) throw new HttpError(400, "Supply between 1 and 60 stops");
  const stops = body.stops.map((value, order) => parseStop(value, order));
  if (!id) return prisma.route.create({ data: { teamId: user.teamId, name, date, assigneeId,
    stops: { create: stops.map(({ id: _id, ...stop }) => stop) } }, include: routeWithStops });
  return prisma.$transaction(async tx => {
    const match = await tx.route.updateMany({ where: { id, teamId: user.teamId, revision: Number(body.revision) },
      data: { name, date, assigneeId, revision: { increment: 1 } } });
    if (!match.count) throw new HttpError(409, "This route changed or is unavailable");
    const existing = await tx.stop.findMany({ where: { routeId: id, archivedAt: null }, include: { visit: true } });
    const incoming = stops.flatMap(stop => stop.id ? [stop.id] : []);
    if (new Set(incoming).size !== incoming.length || incoming.some(id => !existing.some(stop => stop.id === id))) {
      throw new HttpError(400, "A stop does not belong to this route");
    }
    for (const previous of existing) {
      if (incoming.includes(previous.id)) continue;
      if (previous.visit) throw new HttpError(409, "A started stop must stay on the route");
      await tx.stop.update({ where: { id: previous.id }, data: { archivedAt: new Date() } });
    }
    for (const { id: stopId, ...data } of stops) {
      if (stopId) await tx.stop.update({ where: { id: stopId }, data });
      else await tx.stop.create({ data: { ...data, routeId: id } });
    }
    await tx.visit.updateMany({ where: { stop: { routeId: id }, completedAt: null }, data: { ownerId: assigneeId } });
    return tx.route.findUniqueOrThrow({ where: { id }, include: routeWithStops });
  });
}

export async function startVisit(user: Actor, stopId: string) {
  const stop = await prisma.stop.findFirst({ where: { id: stopId, archivedAt: null,
    route: { teamId: user.teamId, ...(user.role === "admin" ? {} : { assigneeId: user.id }) } }, include: { route: true } });
  if (!stop) throw new HttpError(404, "This stop is unavailable or reassigned");
  return prisma.visit.upsert({ where: { stopId }, update: {},
    create: { stopId, ownerId: stop.route.assigneeId } });
}

export async function loadVisit(user: Actor, id: string) {
  const visit = await prisma.visit.findFirst({ where: { id, stop: { archivedAt: null, route: { teamId: user.teamId,
    ...(user.role === "admin" ? {} : { assigneeId: user.id }) } } },
    include: { stop: true, inspections: { where: { deletedAt: null }, include: { upload: { include: { receipt: true } } } } } });
  if (!visit) throw new HttpError(404, "Visit not available");
  return visit;
}

export async function completeVisit(user: Actor, id: string) {
  const visit = await loadVisit(user, id);
  if (visit.completedAt) return visit;
  if (visit.inspections.some(i => !i.upload?.receipt)) throw new HttpError(409, "Upload pending inspections before completing this visit");
  return prisma.visit.update({ where: { id }, data: { completedAt: new Date() } });
}
