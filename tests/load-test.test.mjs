import test from "node:test";
import assert from "node:assert/strict";
import { plan, percentile } from "../scripts/load-test.mjs";
test("load probes default to a small dry run and never accept production", () => {
  const config = plan([], {});
  assert.equal(config.run, false); assert.equal(config.users, 5); assert.equal(config.maxRequests, 150);
  assert.throws(() => plan(["--url=https://gachadebtgame.vercel.app"], {}), /Production/);
  assert.throws(() => plan(["--url=https://staging.example.com"], {}), /exact staging host/);
  assert.throws(() => plan(["--url=https://user:secret@staging.example.com"], {}), /without credentials/);
  assert.throws(() => plan(["--url=https://staging.example.com?cookie=secret"], {}), /without credentials/);
});
test("execution and remote load require explicit staging acknowledgement and bounded budgets", () => {
  assert.throws(() => plan(["--run"], {}), /staging-only/);
  assert.throws(() => plan(["--users=101"], {}), /users/);
  assert.throws(() => plan(["--rps=51"], {}), /rps/);
  assert.throws(() => plan(["--seconds=301"], {}), /seconds/);
  assert.equal(plan(["--run"], { LOAD_TEST_ACK: "staging-only" }).run, true);
});
test("save load tests need distinct test accounts and only use the non-spending init path", () => {
  assert.throws(() => plan(["--scenario=save"], {}), /distinct/);
  const cookies = Array.from({ length: 5 }, (_, i) => `gd_session=${String(i).repeat(64)}`);
  assert.equal(plan(["--scenario=save"], { LOAD_TEST_COOKIES_JSON: JSON.stringify(cookies) }).scenario, "save");
  assert.throws(() => plan(["--scenario=pull"], {}), /scenario/);
  assert.equal(percentile([100, 20, 50], .95), 100);
  assert.equal(percentile([], .95), 0);
});
