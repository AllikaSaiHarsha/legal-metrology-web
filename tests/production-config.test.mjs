import { test } from "node:test";
import assert from "node:assert/strict";
import { validateDatabase, validateWeb } from "../scripts/rounds-production.mjs";

const config = {
  DATABASE_URL: "postgresql://test:test@db.internal:5432/rounds",
  ROUNDS_SETUP_DB_HOST: "db.internal", ROUNDS_SETUP_DB_NAME: "rounds",
  NEXTAUTH_URL: "https://web.example.org", S3_ENDPOINT: "https://storage.example.org",
  NEXTAUTH_SECRET: "a".repeat(48), ROUNDS_SERVICE_TOKEN: "b".repeat(48),
  S3_BUCKET: "test", S3_REGION: "test", S3_ACCESS_KEY_ID: "test", S3_SECRET_ACCESS_KEY: "test",
  ROUNDS_WORKER_WAKE: "1", ROUNDS_VISION_ORIGIN: "http://vision:7860", ROUNDS_DEMO_MODE: "0",
};

test("accepts matching targets and separate secrets", () => validateWeb(config));
test("refuses the previous hosts even if the hostname was copied too", () => {
  for (const host of ["db.neon.tech", "db.onrender.com", "127.0.0.1"]) {
    assert.throws(() => validateDatabase({...config, DATABASE_URL: config.DATABASE_URL.replace("db.internal", host), ROUNDS_SETUP_DB_HOST: host}));
  }
});
test("fails closed on wrong database, missing settings, exposed secrets or demo", () => {
  for (const change of [{ROUNDS_SETUP_DB_NAME:"other"}, {S3_BUCKET:""}, {ROUNDS_DEMO_MODE:"1"},
    {ROUNDS_SETUP_PASSWORD:"private"}, {NEXTAUTH_SECRET:config.ROUNDS_SERVICE_TOKEN},
    {NEXTAUTH_URL:"http://web:3000"}, {ROUNDS_VISION_ORIGIN:"https://service.onrender.com"},
    {DATABASE_URL:config.DATABASE_URL+"?host=other"}]) {
    assert.throws(() => validateWeb({...config, ...change}));
  }
});

test("private worker and internal storage targets are configurable", () => {
  validateWeb({...config, ROUNDS_VISION_ORIGIN:"http://processor:8150/", S3_INTERNAL_ENDPOINT:"http://photos.internal:9000"});
  validateWeb({...config, ROUNDS_VISION_ORIGIN:"https://processor.svc.cluster.local"});
  for (const invalid of ["", "http://localhost:3000", "http://worker:0", "http://worker/redirect",
    "https://user:pass@worker", "http://api.internal?key=test", "https://worker.invalid", "http://old.onrender.com"]) {
    assert.throws(() => validateWeb({...config, ROUNDS_VISION_ORIGIN:invalid}));
    if (invalid) assert.throws(() => validateWeb({...config, S3_INTERNAL_ENDPOINT:invalid}));
  }
});

const ref = "abcdefghijabcdefghij";
const host = "aws-0-ap-south-1.pooler.supabase.com";
const render = {
  ...config, ROUNDS_SINGLE_CONTAINER:"1", SUPABASE_PROJECT_REF:ref,
  DATABASE_URL:"postgresql://postgres."+ref+":test@"+host+":5432/postgres?schema=rounds&sslmode=require&connection_limit=3",
  ROUNDS_SETUP_DB_HOST:host, ROUNDS_SETUP_DB_NAME:"postgres",
  NEXTAUTH_URL:"https://rounds-test.onrender.com", RENDER_EXTERNAL_URL:"https://rounds-test.onrender.com",
  S3_ENDPOINT:"https://"+ref+".storage.supabase.co/storage/v1/s3", ROUNDS_VISION_ORIGIN:"http://127.0.0.1:7860",
};
test("Render only trusts its own web origin, local worker and corresponding Supabase project", () => {
  validateWeb(render);
  for (const change of [
    {NEXTAUTH_URL:"https://another.onrender.com"}, {ROUNDS_VISION_ORIGIN:"https://worker.onrender.com"},
    {ROUNDS_SINGLE_CONTAINER:"0"}, {SUPABASE_PROJECT_REF:"x".repeat(20)},
    {S3_ENDPOINT:render.S3_ENDPOINT+"?debug=1"}, {S3_ENDPOINT:render.S3_ENDPOINT.replace(ref, "other")},
    {S3_INTERNAL_ENDPOINT:"http://storage:9000"},
  ]) assert.throws(() => validateWeb({...render, ...change}));
});
test("Supabase initialization refuses other projects, public schema, transaction pools and missing TLS", () => {
  for (const bad of [":6543", "public", "disable", "wrong", "duplicate"]) {
    const value = bad === ":6543" ? render.DATABASE_URL.replace(":5432", bad) :
      bad === "public" ? render.DATABASE_URL.replace("rounds", bad) :
      bad === "disable" ? render.DATABASE_URL.replace("require", bad) :
      bad === "wrong" ? render.DATABASE_URL.replace(ref, bad) : render.DATABASE_URL+"&schema=public";
    assert.throws(() => validateDatabase({...render, DATABASE_URL: value}));
  }
});
