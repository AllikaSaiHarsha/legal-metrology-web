import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { claimJob } from "@/lib/rounds/operations";
import { createInspection, retryInspection } from "@/lib/rounds/inspections";

// Queue claims see the whole database. Run ONLY on a dedicated local fixture.
it.skipIf(process.env.ROUNDS_QUEUE_TEST !== "1")("honours retries, competing claims and expired leases in Postgres", async () => {
  const target = new URL(process.env.DATABASE_URL!);
  expect(target.hostname).toBe("127.0.0.1");
  expect(target.pathname).toBe("/rounds_worker_test");
  expect(await claimJob()).toEqual({ job: null, nextCheckSeconds: null });
  const officer = { id: randomUUID(), name: "Test", teamId: "test", email: "test@example.invalid", role: "inspector" };
  const { id } = await createInspection(officer, { operationId: randomUUID() });
  const job = await prisma.analysisJob.create({data: {
    inspectionId: id, generation: 0, panelIds: [], runAfter: new Date(Date.now() + 60000),
  }});
  const future = await claimJob();
  expect(future.job).toBeNull();
  expect(future.nextCheckSeconds).toBeGreaterThan(40);
  expect(future.nextCheckSeconds).toBeLessThanOrEqual(61);
  const past = new Date(Date.now() - 1000);
  await prisma.analysisJob.update({where: { id: job.id }, data: {runAfter: past}});
  const burst = await Promise.all([claimJob(), claimJob()]);
  expect(burst.filter(item => item.job?.id === job.id)).toHaveLength(1);
  const leased = await claimJob();
  expect(leased.job).toBeNull();
  expect(leased.nextCheckSeconds).toBeGreaterThan(850);
  await prisma.analysisJob.update({where: { id: job.id }, data: {leaseUntil: past}});
  expect((await claimJob()).job?.id).toBe(job.id);
  await prisma.analysisJob.update({where: { id: job.id }, data: {attempts: 4, leaseUntil: past}});
  expect((await claimJob()).job).toBeNull();
  expect((await prisma.inspection.findUniqueOrThrow({where: {id}})).analysisState).toBe("failed");
  const panelId = randomUUID();
  await prisma.inspectionPanel.create({data: {
    id: panelId, inspectionId: id, ordinal: 0, label: "front", state: "failed",
    objectKey: panelId, sha256: "a".repeat(64), byteLength: 1, mime: "image/png",
  }});
  const retried = await retryInspection(officer, id, [panelId]);
  const retry = await prisma.analysisJob.findUniqueOrThrow({where: {id: retried.id}});
  expect(Math.abs(retry.runAfter.getTime() - Date.now())).toBeLessThan(10000);
  await prisma.inspection.update({where: {id}, data: {deletedAt: new Date()}});
  expect(await claimJob()).toEqual({job: null, nextCheckSeconds: null});
});
