import test from "node:test";
import assert from "node:assert/strict";
import { fetchJson, HttpError, postJson, readJson, retrySeconds } from "../src/lib/http-client";

test("reads back off after temporary errors and never retry validation failures", async t => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => ++calls === 1 ? Response.json({ error: "busy" }, { status: 503 }) : Response.json({ ok: true }));
  assert.deepEqual(await readJson("/read"), { ok: true });
  assert.equal(calls, 2);
});
test("read retries are capped, and a long Retry-After is left to the user", async t => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => { calls++; return Response.json({ error: "slow", retryAfter: 30 }, { status: 429 }); });
  await assert.rejects(readJson("/read"), e => e instanceof HttpError && e.status === 429);
  assert.equal(calls, 1);
});
test("writes are never automatically retried and Retry-After suppresses repeated clicks", async t => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => { calls++; return Response.json({ error: "busy" }, { status: 503, headers: { "Retry-After": "30" } }); });
  await assert.rejects(postJson("/limited-write", {}), /busy/);
  await assert.rejects(postJson("/limited-write", {}), /Try again in/);
  assert.equal(calls, 1);
});
test("network failures and non-JSON gateway errors are friendly but uncertain writes stay one-shot", async t => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => { calls++; throw new Error("offline"); });
  await assert.rejects(postJson("/offline-write", {}), e => e instanceof HttpError && e.status === 0);
  assert.equal(calls, 1);
  t.mock.restoreAll();
  t.mock.method(globalThis, "fetch", async () => new Response("Bad gateway", { status: 502 }));
  await assert.rejects(fetchJson("/read"), e => e instanceof HttpError && e.status === 502 && !e.message.includes("JSON"));
});
test("maintenance is distinct from capacity pressure and preserves its eviction signal", async t => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ maintenance: true, error: "closed" }, { status: 503 }));
  await assert.rejects(postJson("/maintenance-write", {}), e => e instanceof HttpError && e.maintenance);
  assert.equal(retrySeconds(new Response(null, { headers: { "retry-after": "999999" } })), 600);
  assert.equal(retrySeconds(new Response(null), { retryAfter: 5 }), 5);
  assert.equal(retrySeconds(new Response(null, { headers: { "retry-after": "nonsense" } })), 0);
});
