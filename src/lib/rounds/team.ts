import { prisma } from "@/lib/prisma";
import { type Actor, requireAdmin } from "./auth";

type Activity = {
  id: string; name: string | null; email: string | null; role: string;
  submitted: number; pending: number; stops: number; completed: number;
  lastReceipt: Date | null; mobileSessions: number;
};

// Scope every aggregate independently. Never return device tokens, unsubmitted
// photos, or inspection data belonging to another team.
export async function teamActivity(viewer: Actor) {
  requireAdmin(viewer);
  return prisma.$queryRaw<Activity[]>`
    WITH work AS (
      SELECT i."ownerId", COUNT(*) FILTER (WHERE r.id IS NOT NULL)::int AS submitted,
        COUNT(*) FILTER (WHERE r.id IS NULL)::int AS pending, MAX(r."receivedAt") AS "lastReceipt"
      FROM "Inspection" i JOIN "UploadSession" u ON u."inspectionId" = i.id
      LEFT JOIN "SyncReceipt" r ON r."sessionId" = u.id
      WHERE i."teamId" = ${viewer.teamId} AND u."teamId" = ${viewer.teamId} AND i."deletedAt" IS NULL
      GROUP BY i."ownerId"
    ), visits AS (
      SELECT CASE WHEN v."completedAt" IS NULL THEN r."assigneeId" ELSE v."ownerId" END AS officer,
        COUNT(*)::int AS stops, COUNT(v."completedAt")::int AS completed
      FROM "Route" r JOIN "Stop" s ON s."routeId" = r.id
      LEFT JOIN "Visit" v ON v."stopId" = s.id
      WHERE r."teamId" = ${viewer.teamId} AND s."archivedAt" IS NULL GROUP BY 1
    )
    SELECT a.id, a.name, a.email, a.role, COALESCE(w.submitted, 0) AS submitted,
      COALESCE(w.pending, 0) AS pending, w."lastReceipt", COALESCE(v.stops, 0) AS stops,
      COALESCE(v.completed, 0) AS completed,
      (SELECT COUNT(*)::int FROM "MobileSession" m WHERE m."userId" = a.id
        AND m."revokedAt" IS NULL AND m."refreshExpiresAt" > (now() AT TIME ZONE 'UTC')) AS "mobileSessions"
    FROM "User" a LEFT JOIN work w ON w."ownerId" = a.id LEFT JOIN visits v ON v.officer = a.id
    WHERE a."teamId" = ${viewer.teamId}
    ORDER BY COALESCE(a.name,a.email),a.id`;
}
