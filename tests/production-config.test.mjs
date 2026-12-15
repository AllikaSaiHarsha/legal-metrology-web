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
