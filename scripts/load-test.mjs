// Controlled staging-only traffic probe. Defaults to DRY RUN and never recruits,
// purchases, registers or creates guests. Dedicated cookies are env-only.
import { pathToFileURL } from "node:url";
export function plan(args, env = process.env) {
  const arg = name => args.find(a => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
  const target = new URL(arg("url") || "http://localhost:3000");
  if (!["http:", "https:"].includes(target.protocol) || target.username || target.password || target.search || target.hash || target.pathname !== "/") throw new Error("Use an origin URL without credentials, a path, or query parameters.");
  if (target.hostname === "gachadebtgame.vercel.app") throw new Error("Production load tests are refused. Use a separate staging deployment/database.");
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname);
  if (!local && (target.protocol !== "https:" || env.LOAD_TEST_ALLOW_HOST !== target.host)) throw new Error("Remote tests require HTTPS and LOAD_TEST_ALLOW_HOST matching the exact staging host.");
  const number = (name, fallback, max) => {
    const value = Number(arg(name) ?? fallback);
    if (!Number.isInteger(value) || value < 1 || value > max) throw new Error(`${name} must be 1–${max}.`);
    return value;
  };
  const users = number("users", 5, 100), seconds = number("seconds", 30, 300), rps = number("rps", 5, 50);
  const scenario = arg("scenario") || "read";
  if (!["read", "save"].includes(scenario)) throw new Error("scenario must be read or save.");
  const run = args.includes("--run");
  if (run && env.LOAD_TEST_ACK !== "staging-only") throw new Error("Set LOAD_TEST_ACK=staging-only after verifying the staging DB is not production.");
  const cookies = JSON.parse(env.LOAD_TEST_COOKIES_JSON || "[]");
  if (!Array.isArray(cookies) || cookies.some(c => typeof c !== "string" || !/^gd_session=[a-f0-9]{64}$/.test(c))) throw new Error("Cookies must be an array of gd_session test-cookie strings.");
  if (scenario === "save" && (cookies.length < users || new Set(cookies).size !== cookies.length)) throw new Error("Save tests need one distinct dedicated staging-account cookie per virtual user.");
  return { origin: target.origin, users, seconds, rps, scenario, run, cookies, maxRequests: Math.min(5000, rps * seconds) };
}
export function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)]) : 0;
}
export async function runLoad(config) {
  const { cookies, ...safe } = config;
  console.log(JSON.stringify({ ...safe, authenticatedUsers: cookies.length }, null, 2));
  if (!config.run) { console.log("DRY RUN: no requests sent. Read docs/playtest-traffic.md before using --run."); return; }
  const records = [], statusCounts = {};
  let issued = 0, nextSlot = performance.now();
  const start = performance.now(), deadline = start + config.seconds * 1000;
  async function worker(id) {
    while (issued < config.maxRequests && performance.now() < deadline) {
      const slot = issued++;
      const due = Math.max(performance.now(), nextSlot); nextSlot = due + 1000 / config.rps;
      await new Promise(r => setTimeout(r, Math.max(0, due - performance.now())));
      if (performance.now() >= deadline) return;
      const write = config.scenario === "save";
      const path = write || slot % 5 ? "/api/game" : "/api/status";
      const before = performance.now(); let status = 0;
      try {
        const response = await fetch(config.origin + path, {
          method: write ? "POST" : "GET",
          headers: { ...(cookies.length ? { cookie: cookies[id % cookies.length] } : {}), ...(write ? { "content-type": "application/json", origin: config.origin } : {}) },
          body: write ? JSON.stringify({ action: "init" }) : undefined,
          redirect: "error", signal: AbortSignal.timeout(10000),
        });
        await response.arrayBuffer(); status = response.status;
      } catch { /* Count network/timeout as status 0; never print cookies/URLs. */ }
      records.push(performance.now() - before);
      statusCounts[status] = (statusCounts[status] || 0) + 1;
      // Stop generating pressure when the test is being shed; no retry storm.
      if ([0, 429, 503].includes(status)) await new Promise(r => setTimeout(r, 2000));
    }
  }
  await Promise.all(Array.from({ length: config.users }, (_, id) => worker(id)));
  console.log(JSON.stringify({ requests: records.length, elapsedSeconds: Math.round((performance.now() - start) / 1000), statusCounts, p50Ms: percentile(records, .5), p95Ms: percentile(records, .95), p99Ms: percentile(records, .99) }, null, 2));
  if (Object.keys(statusCounts).some(code => Number(code) < 200 || Number(code) >= 400)) process.exitCode = 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await runLoad(plan(process.argv.slice(2))); }
  catch (e) { console.error(e.message); process.exitCode = 1; }
}
