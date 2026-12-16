// Explicit one-off commands for a brand new Supabase project only.
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { validateDatabase } from "../../scripts/rounds-production.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const action = process.argv[2];
if (!["check", "init-empty", "first-admin"].includes(action)) {
  throw new Error("Choose check, init-empty or first-admin.");
}
let file;
try {
  file = parseEnv(readFileSync(new URL("../../.env.render-setup", import.meta.url), "utf8"));
} catch {
  throw new Error("Create a private .env.render-setup in the Rounds web checkout first.");
}
if (!file.SUPABASE_PROJECT_REF || !URL.canParse(file.DATABASE_URL)) {
  throw new Error("Set SUPABASE_PROJECT_REF and DATABASE_URL in .env.render-setup.");
}
// Do not inherit a developer's database URL, deployment flags or provider keys.
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) =>
    /^(path|systemroot|temp|tmp|home|userprofile|appdata|localappdata)$/i.test(k))),
  ROUNDS_ENV: "production", ROUNDS_DEMO_MODE: "0",
  ROUNDS_SETUP_DB_HOST: new URL(file.DATABASE_URL).hostname, ROUNDS_SETUP_DB_NAME: "postgres",
  SUPABASE_PROJECT_REF: file.SUPABASE_PROJECT_REF, DATABASE_URL: file.DATABASE_URL,
};
validateDatabase(env);
if (action === "check") {
  console.log("Supabase URL and project reference match. No network connection made.");
} else {
  if (action === "first-admin") {
    env.ROUNDS_SETUP_EMAIL = file.ROUNDS_SETUP_EMAIL || "";
    env.ROUNDS_SETUP_PASSWORD = file.ROUNDS_SETUP_PASSWORD || "";
  }
  const args = action === "first-admin" ? ["scripts/rounds-first-admin.mjs"] :
    ["scripts/rounds-production.mjs", "init-empty"];
  const result = spawnSync(process.execPath, args, { cwd: root, env, stdio: "inherit" });
  process.exitCode = result.status ?? 1;
}
