import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
const mode = process.env.ROUNDS_DEMO_MODE === "1";
const { ROUNDS_SETUP_EMAIL, ROUNDS_SETUP_PASSWORD } = process.env;
if (!ROUNDS_SETUP_EMAIL || !ROUNDS_SETUP_PASSWORD || ROUNDS_SETUP_PASSWORD.length < 8) {
 throw new Error("Set ROUNDS_SETUP_EMAIL and ROUNDS_SETUP_PASSWORD for the local account");
}
const database = new URL(process.env.DATABASE_URL);
if (!["localhost","127.0.0.1"].includes(database.hostname) || database.port !== "55432" || database.pathname !== "/rounds") {
 throw new Error("The local setup helper requires the Rounds Compose database");
}
const prisma = new PrismaClient();
try {
 const email = ROUNDS_SETUP_EMAIL.trim().toLowerCase();
 const role = mode ? "inspector" : "admin";
 const teamId = mode ? "demo" : "default";
 await prisma.user.create({data:{email,name:mode?"Demo Inspector":"Local Administrator",
  role,teamId,password:await bcrypt.hash(ROUNDS_SETUP_PASSWORD,12)}});
 console.log("Local Rounds account created");
} finally {await prisma.$disconnect();}
