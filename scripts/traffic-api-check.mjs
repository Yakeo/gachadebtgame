// Real Postgres/API regression check. Local disposable databases ONLY.
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { Client } from "pg";
const base = new URL(process.env.TEST_BASE_URL || "http://localhost:3000");
const dbUrl = new URL(process.env.DATABASE_URL || "postgres://localhost/postgres");
const local = host => ["localhost", "127.0.0.1", "[::1]"].includes(host);
if (!local(base.hostname) || !local(dbUrl.hostname)) throw new Error("Refusing integration writes outside localhost. Use a disposable local database and local app server.");
const db = new Client({ connectionString: dbUrl.href }); await db.connect();
let cookie = "", state;
const ip = "198.51.100.212";
async function call(action, raw = false, address = ip) {
  const response = await fetch(new URL("/api/game", base), {
    method: action ? "POST" : "GET", headers: { "content-type": "application/json", origin: base.origin, "x-forwarded-for": address, ...(cookie ? { cookie } : {}) },
    body: action ? JSON.stringify(action) : undefined,
  });
  const session = response.headers.getSetCookie?.().find(c => c.startsWith("gd_session="));
  if (session) cookie = session.split(";")[0];
  const body = await response.json();
  if (!raw) { assert.equal(response.status, 200, JSON.stringify(body)); state = body.state; }
  return { response, body };
}
const command = args => ({ ...args, requestId: randomUUID(), expectedRevision: state.saveMeta?.revision ?? 0 });
try {
  await call({ action: "init" }); const playerId = (await call()).body.player.id;
  const pull = command({ action: "pull", count: 10 });
  const first = await call(pull); const duplicate = await call(pull);
  assert.deepEqual(duplicate.body.pulls, first.body.pulls);
  assert.equal(state.totalPulls, 10); assert.equal(state.gems, 11200);
  assert.equal(duplicate.body.replayed, true);
  console.log("PASS: lost-response pull retry pays/rolls once");

  const sameRevision = [command({ action: "buy", id: "credits" }), command({ action: "buy", id: "credits" })];
  const results = await Promise.all(sameRevision.map(c => call(c, true)));
  assert.deepEqual(results.map(r => r.response.status).sort(), [200, 409]);
  await call(); assert.equal(state.gems, 11040);
  const retryOldPull = await call(pull, true); assert.equal(retryOldPull.response.status, 409);
  console.log("PASS: concurrent stale tabs and older request replay cannot spend twice");

  const rowLock = new Client({ connectionString: dbUrl.href }); await rowLock.connect();
  const purchase = command({ action: "buy", id: "credits" });
  try {
    await rowLock.query("begin"); await rowLock.query("select user_id from game_saves where user_id=$1 for update", [playerId]);
    const started = Date.now(); const blocked = await call(purchase, true);
    assert.equal(blocked.response.status, 503); assert.ok(Number(blocked.response.headers.get("retry-after")) > 0);
    assert.ok(Date.now() - started < 6000);
  } finally { await rowLock.query("rollback"); await rowLock.end(); }
  await call(purchase); assert.equal(state.gems, 10880);
  console.log("PASS: contended row lock times out, rolls back, and can safely retry");

  await db.query("update game_saves set data=jsonb_set(data, '{saveMeta,windowCount}', '60') where user_id=$1", [playerId]);
  const limited = await call(command({ action: "buy", id: "credits" }), true);
  assert.equal(limited.response.status, 429); assert.ok(Number(limited.response.headers.get("retry-after")) > 0);
  await call(); assert.equal(state.gems, 10880);
  console.log("PASS: distributed per-save rate budget rejects before currency changes");

  const guestIp = "198.51.100.213";
  const key = createHash("sha256").update(`guest-create:${guestIp}:`).digest("hex");
  await db.query("insert into auth_limits(key,attempts,reset_at) values($1,120,now()+interval '10 minutes') on conflict(key) do update set attempts=120,reset_at=now()+interval '10 minutes'", [key]);
  cookie = "";
  const guestLimited = await call({ action: "init" }, true, guestIp);
  assert.equal(guestLimited.response.status, 429); assert.equal(guestLimited.response.headers.getSetCookie?.().length ?? 0, 0);
  console.log("PASS: cross-instance guest limiter refuses account creation with Retry-After");

  const email = "traffic-limited@example.com";
  const authKey = createHash("sha256").update(`auth-credential:${ip}:${email}`).digest("hex");
  await db.query("insert into auth_limits(key,attempts,reset_at) values($1,20,now()+interval '10 minutes') on conflict(key) do update set attempts=20,reset_at=now()+interval '10 minutes'", [authKey]);
  async function login(address) {
    return fetch(new URL("/api/auth", base), { method: "POST", headers: { "content-type": "application/json", origin: base.origin, "x-forwarded-for": ip }, body: JSON.stringify({ action: "login", email: address, password: "TestOnly!42" }) });
  }
  assert.equal((await login(email)).status, 429);
  assert.equal((await login("other-tester@example.com")).status, 400);
  console.log("PASS: one throttled credential does not lock every tester on shared Wi-Fi");
  console.log("ALL TRAFFIC API CHECKS PASSED (local disposable database)");
} finally { await db.end(); }
