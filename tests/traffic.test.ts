import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { initialState } from "../src/lib/game-data";
import { applyGameRequest, requestFingerprint } from "../src/lib/game-request";
import { createAdmissionGate, createHealthProbe, createLocalLimiter, MAX_GAME_BODY_BYTES, nextWindow, positiveInt, readJsonObject, TrafficError } from "../src/lib/traffic-policy";
import { parsePendingRequest, pendingRequestKey } from "../src/lib/pending-request";
const session = () => ({ id: randomUUID(), version: 1, seed: 123456789 });
const input = (state: ReturnType<typeof initialState>, args: Record<string, unknown>) => ({ ...args, requestId: randomUUID(), expectedRevision: state.saveMeta?.revision ?? 0 });
const apply = (state: ReturnType<typeof initialState>, args: Record<string, unknown>, now = 100000, limit = 60) => applyGameRequest(state, args, () => .8, session, now, limit);

test("save requests return the identical pull result after a lost response without consuming RNG again", () => {
  const state = initialState(); const request = input(state, { action: "pull", count: 10 });
  const result = apply(state, request);
  const retry = applyGameRequest(result.state, request, () => { throw new Error("must not reroll"); }, session);
  assert.equal(retry.replayed, true);
  assert.deepEqual(retry.pulls, "pulls" in result ? result.pulls : []);
  assert.deepEqual(retry.state, result.state);
  assert.equal(retry.state.gems, state.gems - 1600);
  assert.equal(retry.state.totalPulls, 10);
  assert.equal(state.saveMeta, undefined, "input is never mutated");
});
test("old requests cannot execute again after their receipt is superseded", () => {
  const state = initialState(); const request = input(state, { action: "pull", count: 1 });
  const pulled = apply(state, request).state;
  const upgraded = apply(pulled, input(pulled, { action: "upgrade", id: "ynna" })).state;
  assert.throws(() => apply(upgraded, request), e => e instanceof TrafficError && e.status === 409);
  assert.equal(upgraded.totalPulls, 1);
});
test("simultaneous tabs cannot spend from the same revision; request IDs cannot be repurposed", () => {
  const state = initialState(); const one = input(state, { action: "buy", id: "credits" });
  const two = input(state, { action: "buy", id: "credits" });
  const paid = apply(state, one).state;
  assert.throws(() => apply(paid, two), /save changed/);
  assert.throws(() => apply(paid, { ...one, id: "energy" }), /already used/);
  assert.equal(paid.gems, state.gems - 160);
  assert.equal(paid.credits, state.credits + 5000);
});
test("init/reload preserves the receipt and legacy clients must reload before spending", () => {
  const state = initialState(); const request = input(state, { action: "pull", count: 1 });
  const paid = apply(state, request).state;
  const reconnected = apply(paid, { action: "init" }).state;
  assert.equal(apply(reconnected, request).replayed, true);
  assert.throws(() => apply(state, { action: "pull", count: 1 }), /Reload/);
  assert.throws(() => apply(state, { action: "pull", count: 1, requestId: "made-up", expectedRevision: 0 }), /Reload/);
});
test("per-save limits run before expensive simulation; receipt retries do not consume budget", () => {
  let state = initialState(); let last: Record<string, unknown> = {};
  for (let i = 0; i < 3; i++) { last = input(state, { action: "companion", id: "ynna" }); state = apply(state, last, 100000, 3).state; }
  assert.equal(apply(state, last, 100001, 3).replayed, true);
  const request = input(state, { action: "pull", count: 10 });
  assert.throws(() => apply(state, request, 100001, 3), e => e instanceof TrafficError && e.status === 429 && e.retryAfter === 60);
  assert.equal(state.totalPulls, 0);
  assert.equal(apply(state, request, 160000, 3).state.totalPulls, 10);
});
test("invalid mutations do not advance revisions or use a rate window", () => {
  const state = initialState();
  assert.throws(() => apply(state, input(state, { action: "pull", count: 999 })), /single pull/);
  assert.equal(state.saveMeta, undefined);
  assert.equal(requestFingerprint({ action: "pull", count: 1 }), requestFingerprint({ count: 1, action: "pull", requestId: "ignored", expectedRevision: 100 }));
});
test("admission is bounded and release is idempotent after success or error", () => {
  const enter = createAdmissionGate(2); const a = enter(), b = enter();
  assert.throws(enter, e => e instanceof TrafficError && e.status === 503);
  a(); a(); const c = enter();
  assert.throws(enter, /busy/); b(); c(); enter()();
});
test("instance pressure map is bounded and expires rather than evicting active counters", () => {
  const check = createLocalLimiter(2);
  check("a", 2, 100000); check("a", 2, 100001); check("b", 2, 100001);
  assert.throws(() => check("a", 2, 100002), /too many requests/);
  assert.throws(() => check("c", 2, 100002), /busy/);
  check("c", 2, 160001);
  assert.deepEqual(nextWindow(200000, 100, 100000, 1), { start: 100000, count: 1 });
  assert.equal(positiveInt("99999", 4, 32), 4);
});
test("body size is bounded with and without Content-Length; invalid JSON is a 400", async () => {
  const make = (body: string, headers = {}) => new Request("http://test/api/game", { method: "POST", body, headers });
  assert.deepEqual(await readJsonObject(make('{"action":"init"}'), 100), { action: "init" });
  for (const body of ["null", "[]", "oops"]) await assert.rejects(readJsonObject(make(body), 100), e => e instanceof TrafficError && e.status === 400);
  await assert.rejects(readJsonObject(make("x".repeat(101)), 100), e => e instanceof TrafficError && e.status === 413);
  await assert.rejects(readJsonObject(make("{}", { "content-length": "101" }), 100), /too large/);
  const transcript = JSON.stringify({ action: "settleBattle", sessionId: "x", version: 1, moves: Array.from({ length: 1000 }, () => ({ command: "ultimate", target: 20 })) });
  assert.ok(new TextEncoder().encode(transcript).byteLength < MAX_GAME_BODY_BYTES);
  await readJsonObject(make(transcript), MAX_GAME_BODY_BYTES);
});
test("health checks coalesce concurrent probes and cache failure/success briefly", async () => {
  let calls = 0; let release!: () => void;
  const probe = createHealthProbe(async () => { calls++; await new Promise<void>(r => { release = r; }); });
  const requests = Array.from({ length: 100 }, () => probe());
  assert.equal(calls, 1); release();
  assert.ok((await Promise.all(requests)).every(Boolean));
  assert.equal(await probe(), true); assert.equal(calls, 1);
  const down = createHealthProbe(async () => { throw new Error("offline"); });
  assert.equal(await down(), false);
});
test("pending command logs are player-scoped and contain only validated request envelopes", () => {
  const command = { action: "buy", id: "credits" };
  const pending = { command: JSON.stringify(command), input: { ...command, requestId: randomUUID(), expectedRevision: 0 } };
  assert.deepEqual(parsePendingRequest(JSON.stringify(pending)), pending);
  assert.notEqual(pendingRequestKey("one"), pendingRequestKey("two"));
  assert.throws(() => parsePendingRequest(JSON.stringify({ ...pending, command: "changed" })));
  assert.throws(() => parsePendingRequest("null"));
});
