import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

function check(valid, key) {
  if (!valid) throw new Error("Check production " + key + ". No credentials have been logged.");
}

export function validateDatabase(env) {
  const db = URL.canParse(env.DATABASE_URL) && new URL(env.DATABASE_URL);
  const pooler = db && db.hostname.endsWith(".pooler.supabase.com");
  if (pooler || env.SUPABASE_PROJECT_REF) {
    const ref = env.SUPABASE_PROJECT_REF;
    check(pooler && /^[a-z0-9]{20}$/.test(ref || "") &&
      db.username === "postgres." + ref && db.port === "5432" && db.pathname === "/postgres" &&
      db.searchParams.get("sslmode") === "require" && db.searchParams.get("schema") === "rounds" &&
      db.searchParams.size === 3 && !db.hash &&
      ["schema", "sslmode", "connection_limit"].every(k => db.searchParams.getAll(k).length === 1)
      && db.searchParams.get("connection_limit") === "3", "Supabase session pooler and private schema");
  }
  check(db && ["postgres:", "postgresql:"].includes(db.protocol) &&
    db.hostname && db.username && db.password && !/(^|\.)(neon\.tech|onrender\.com|localhost)\.?$/i.test(db.hostname)
    && !/^(?:\[|127\.|0\.0\.0\.0)/.test(db.hostname)
    && !db.searchParams.has("host") && (pooler || !db.searchParams.has("schema") || db.searchParams.get("schema") === "public")
    && db.hostname === env.ROUNDS_SETUP_DB_HOST && env.ROUNDS_SETUP_DB_NAME
    && db.pathname === "/" + env.ROUNDS_SETUP_DB_NAME, "PostgreSQL target");
}

function privateService(value, key) {
  const url = URL.canParse(value) && new URL(value);
  const internal = url && /^[a-z][a-z0-9-]*(?:\.internal|\.svc\.cluster\.local)?$/.test(url.hostname);
  check(url && /^https?:\/\/[a-z0-9.-]+(?::\d+)?\/?$/i.test(value) &&
    url.hostname !== "localhost" && url.port !== "0" && internal, key);
}

export function validateWeb(env) {
  validateDatabase(env);
  for (const key of ["NEXTAUTH_URL", "S3_ENDPOINT"]) {
    const v = env[key];
    const url = URL.canParse(v) && new URL(v);
    if (key === "S3_ENDPOINT" && env.SUPABASE_PROJECT_REF) {
      const ref = env.SUPABASE_PROJECT_REF;
      check([ref + ".storage.supabase.co", ref + ".supabase.co"].some(host =>
        v === "https://" + host + "/storage/v1/s3"), "Supabase S3 endpoint");
      check(!env.S3_INTERNAL_ENDPOINT, "Supabase private bucket endpoint");
      continue;
    }
    if (key === "NEXTAUTH_URL" && env.ROUNDS_SINGLE_CONTAINER === "1") {
      check(v === env.RENDER_EXTERNAL_URL && /^https:\/\/[a-z0-9][a-z0-9-]*\.onrender\.com$/.test(v),
        "Render service HTTPS origin");
      continue;
    }
    check(url && url.protocol === "https:" && url.origin === v.replace(/\/$/, "")
      && !/(^|\.)(localhost|onrender\.com|neon\.tech|invalid|example\.com)$/.test(url.hostname)
      && !/^(?:\[|127\.|0\.0\.0\.0)/.test(url.hostname), key);
  }
  for (const key of ["NEXTAUTH_SECRET", "ROUNDS_SERVICE_TOKEN"]) {
    check(env[key]?.length >= 32 && !/[<>\s]/.test(env[key]), key);
  }
  check(env.NEXTAUTH_SECRET !== env.ROUNDS_SERVICE_TOKEN, "independent secrets");
  for (const key of ["S3_BUCKET", "S3_REGION", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]) {
    check(env[key] && !/[<>\s]/.test(env[key]), key);
  }
  check(env.ROUNDS_WORKER_WAKE === "1", "worker wake notifications");
  if (env.ROUNDS_SINGLE_CONTAINER === "1") {
    check(env.SUPABASE_PROJECT_REF && env.ROUNDS_VISION_ORIGIN === "http://127.0.0.1:7860",
      "private Render worker");
  } else {
    privateService(env.ROUNDS_VISION_ORIGIN, "vision service");
  }
  if (env.S3_INTERNAL_ENDPOINT) privateService(env.S3_INTERNAL_ENDPOINT, "internal evidence endpoint");
  check(env.ROUNDS_DEMO_MODE === "0" && env.NEXT_PUBLIC_ROUNDS_DEMO !== "1", "demo mode");
  check(!env.ROUNDS_SETUP_PASSWORD && !env.ROUNDS_SETUP_EMAIL, "setup secrets must be job-only");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const action = process.argv[2];
  if (action === "start" && process.env.ROUNDS_ENV !== "production") process.exit(0);
  check(process.env.ROUNDS_ENV === "production", "ROUNDS_ENV");
  if (action === "start" || action === "check") {
    validateWeb(process.env);
    console.log("Production web settings validated.");
  } else if (action === "init-empty") {
    validateDatabase(process.env);
    const { PrismaClient } = await import("@prisma/client");
    const prisma = new PrismaClient();
    try {
      const schema = process.env.SUPABASE_PROJECT_REF ? "rounds" : "public";
      const [target] = await prisma.$queryRaw`
        SELECT current_database() AS name,
          EXISTS (SELECT FROM information_schema.tables WHERE table_schema IN ('public', ${schema})) AS occupied`;
      check(target.name === process.env.ROUNDS_SETUP_DB_NAME && !target.occupied, "empty database");
    } catch {
      throw new Error("Cannot confirm a new, empty database. Initialization stopped.");
    } finally {
      await prisma.$disconnect();
    }
    const result = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
      stdio: "pipe", timeout: 120000,
    });
    check(result.status === 0, "migration status before attempting another initialization");
    console.log("Initialized the empty database. Check migration status before creating an administrator.");
  } else {
    throw new Error("Expected check, start or init-empty.");
  }
}
