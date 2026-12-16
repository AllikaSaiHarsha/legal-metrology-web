// This writes one synthetic receipt on a disposable CI database only.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
assert.equal(process.env.GITHUB_ACTIONS, "true");
const base = "https://rounds-ci.example.org";
const http = await fetch("http://rounds-ci.example.org/login", { redirect:"manual" });
assert.equal(http.status,308);
assert.equal(http.headers.get("location"), base + "/login");
assert.equal((await fetch(base + "/api/v2/me")).status,401);
assert.equal((await fetch(base + "/api/db/users")).status,401);
assert.equal((await fetch(base + "/api/v2/dev-analyze", {method:"POST"})).status,404);
assert.equal((await fetch(base + "/api/v2/auth/mobile/login", {
  method:"POST", headers:{"Content-Type":"application/json"},
  body:JSON.stringify({email:process.env.ROUNDS_SETUP_EMAIL,password:"wrong"}),
})).status,401);
let auth = {};
async function call(path, body) {
  const response = await fetch(base + "/api/v2" + path, {
    method: body ? "POST" : "GET", headers: { ...auth, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  assert.ok(response.ok, path + " HTTP " + response.status);
  return response.json();
}
const mobile = await call("/auth/mobile/login", {
  email: process.env.ROUNDS_SETUP_EMAIL, password: process.env.ROUNDS_SETUP_PASSWORD,
});
assert.ok(mobile.accessToken);
auth = { Authorization: "Bearer " + mobile.accessToken };
assert.equal((await call("/dashboard")).total, 0);
const operationId = randomUUID();
const draft = await call("/inspections", { operationId });
const path = "/inspections/" + draft.id;
const data = Buffer.from("Synthetic object transport test");
const panel = { id:randomUUID(), label:"Front", mime:"image/png", byteLength:data.length,
  sha256:createHash("sha256").update(data).digest("hex") };
const {uploads:[upload]} = await call(path + "/panels", { panels:[panel] });
const target = new URL(upload.url);
assert.equal(target.origin,base);
const signed = base + target.pathname + target.search;
const put = body => fetch(signed, {method:"PUT", headers:upload.headers, body, redirect:"error"});
assert.equal((await fetch(base + target.pathname, {method:"PUT",body:data})).status,403);
assert.equal((await put(Buffer.from("invalid"))).status,400);
assert.equal((await put(data)).status,200);
assert.equal((await put(data)).status,412);
const result = await call(path + "/commit", {});
assert.ok(result.receipt.id);
assert.equal((await call("/inspections", {operationId})).receipt.id,result.receipt.id);
const detail = await call(path);
const url = base + detail.panels[0].url;
assert.equal((await fetch(url)).status,401);
const photo = await fetch(url, {headers:auth});
assert.equal(photo.status,200);
assert.deepEqual(Buffer.from(await photo.arrayBuffer()),data);
assert.equal((await fetch(base + "/api/v2/jobs/claim",{method:"POST"})).status,404);
console.log("Verified sign-in, empty database, signed transfer, private evidence and receipt replay.");
