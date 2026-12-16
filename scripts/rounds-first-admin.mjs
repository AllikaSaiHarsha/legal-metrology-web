// Run once as an isolated job after migrating a new empty database.
// The web service never receives the bootstrap password or runs this script.
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const {
  DATABASE_URL, ROUNDS_SETUP_DB_HOST, ROUNDS_SETUP_DB_NAME,
  ROUNDS_SETUP_EMAIL, ROUNDS_SETUP_PASSWORD,
} = process.env;
if (process.env.ROUNDS_ENV === "production") {
  const { validateDatabase } = await import("./rounds-production.mjs");
  validateDatabase(process.env);
}
const email = ROUNDS_SETUP_EMAIL?.trim().toLowerCase();
const db = URL.canParse(DATABASE_URL) ? new URL(DATABASE_URL) : null;
if (!db || !["postgresql:", "postgres:"].includes(db.protocol)
    || !ROUNDS_SETUP_DB_HOST || !ROUNDS_SETUP_DB_NAME
    || db.hostname !== ROUNDS_SETUP_DB_HOST || db.pathname !== "/" + ROUNDS_SETUP_DB_NAME
    || /(^|\.)neon\.tech\.?$/i.test(db.hostname) || process.env.ROUNDS_DEMO_MODE === "1") {
  console.error("Verify the new database host and name. Setup stopped.");
  process.exit(1);
}
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
    || !ROUNDS_SETUP_PASSWORD || ROUNDS_SETUP_PASSWORD.length < 16 || Buffer.byteLength(ROUNDS_SETUP_PASSWORD) > 72) {
  console.error("Provide a valid email and a unique password of at least 16 characters and at most 72 bytes.");
  process.exit(1);
}

const prisma = new PrismaClient();
try {
  const password = await bcrypt.hash(ROUNDS_SETUP_PASSWORD, 12);
  await prisma.$transaction(async tx => {
    await tx.$executeRaw`LOCK TABLE "User" IN SHARE ROW EXCLUSIVE MODE`;
    if (await tx.user.count() || await tx.inspection.count() || await tx.product.count() || await tx.route.count()) {
      throw new Error("Workspace already in use");
    }
    await tx.user.create({ data: { email, password, role: "admin", teamId: "default" } });
  });
  console.log("First administrator created. Remove the setup job secrets.");
} catch {
  console.error("Stopped. Check migrations, database access and that the workspace is empty. Existing accounts are never changed.");
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
