import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { getServerSession } from "next-auth";
import { prisma } from "@/lib/prisma";
import { authOptions } from "@/lib/auth";
import { HttpError } from "./http";

export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export const publicUser = { id: true, name: true, email: true, teamId: true, role: true } as const;

export async function verifyCredentials(email: string, password: string) {
  const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user?.password || !await bcrypt.compare(password, user.password)) throw new HttpError(401, "Invalid email or password");
  return { id: user.id, name: user.name, email: user.email, role: user.role, teamId: user.teamId };
}

export async function actor(request: Request) {
  const header = request.headers.get("authorization");
  const bearer = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
  let userId: string | undefined;
  if (bearer) {
    const session = await prisma.mobileSession.findUnique({ where: { accessHash: hash(bearer) } });
    if (session && !session.revokedAt && session.accessExpiresAt > new Date()) userId = session.userId;
  } else {
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {
      const origin = request.headers.get("origin");
      if (origin && origin !== new URL(process.env.NEXTAUTH_URL || request.url).origin) throw new HttpError(403, "Request origin is not allowed");
    }
    const session = await getServerSession(authOptions);
    userId = (session?.user as { id?: string } | undefined)?.id;
  }
  const user = userId ? await prisma.user.findUnique({ where: { id: userId }, select: publicUser }) : null;
  if (!user) throw new HttpError(401, "Sign in to continue");
  return user;
}

export type Actor = Awaited<ReturnType<typeof actor>>;

export function requireOwner(user: Actor, ownerId: string | null) {
  if (user.role !== "admin" && user.id !== ownerId) throw new HttpError(403, "Only the owner or an administrator can change this inspection");
}

export function requireAdmin(user: Actor) {
  if (user.role !== "admin") throw new HttpError(403, "Administrator access required");
}

export function requireService(request: Request) {
  const expected = Buffer.from(process.env.ROUNDS_SERVICE_TOKEN || "");
  const actual = Buffer.from(request.headers.get("x-rounds-service") || "");
  if (!expected.length || expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new HttpError(401, "Service authentication required");
  }
}

export function tokens() {
  const accessToken = randomBytes(32).toString("base64url");
  const refreshToken = randomBytes(48).toString("base64url");
  const accessExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
  const refreshExpiresAt = new Date(Date.now() + 30 * 86400 * 1000);
  return { response: { accessToken, refreshToken, accessExpiresAt },
    row: { accessHash: hash(accessToken), refreshHash: hash(refreshToken), accessExpiresAt, refreshExpiresAt } };
}
