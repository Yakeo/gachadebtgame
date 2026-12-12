# Live-playtest traffic protection and runbook

This patch reduces avoidable database work and sheds excess load safely. It does
**not** promise a particular concurrent-player capacity, upgrade Supabase/Vercel,
or act as a global bot/DDoS firewall. Measure your actual staging deployment and
plan limits before announcing the session. Never load-test during a DB restore.

## What is protected

| Path | Protection |
| --- | --- |
| Game API | 4 in-flight requests per warm instance by default; immediate 503 + Retry-After rather than an unbounded application queue. |
| Account POST | Separate 2-request instance gate bounds password hashing/admission; existing database auth limiter now separates network and credentials. |
| New guests | Shared PostgreSQL counter: 120 creations / 10 min / network; checked **before** creating an account. Existing signed-in `init` does not consume guest quota. |
| Email login/register | Shared counters: 240 attempts / 10 min / network, plus 20 / 10 min / network + normalized email. A classroom is not locked out after 20 different people sign in. |
| Saved game actions | 60 accepted actions / minute / player; counter is checked under the existing save row lock, persisted with the existing JSON update—no extra per-action limiter query/table. Local combat turns do not count. |
| Large requests | Streamed caps: auth 4 KiB; game 96 KiB, including 1,000-command battle journals. Missing/fake Content-Length cannot bypass these. |
| Instance hot-IP pressure | Bounded local counters (4,096 keys): game 600/min/network, auth 240/min/network. These are a cheap second layer, NOT a distributed limit. |
| Database waits | Pool stays at 1 connection per instance by default; acquire/connect deadline 3 s. Game transactions use transaction-local 1.5 s lock and 6 s statement timeouts. No unsafe Promise.race around a committing transaction. |
| Health monitoring | One coalesced DB probe per 5 s per warm instance; HTTP response remains no-store. This can report up to 5 s of stale health, not a global cache. |

Vercel production uses its platform-overwritten `x-vercel-forwarded-for` header
for network limits, not client-controlled X-Forwarded-For. Non-Vercel deployments
must put the app behind a trusted proxy that overwrites X-Forwarded-For. Missing
or invalid IPs share the conservative `unknown` bucket. Verify real header
behavior for any hosting change. None of these counters logs IPs or emails;
shared keys are SHA-256 digests. Expired limiter rows already present in
`auth_limits` are reused on the next attempt; for long-running public launches,
add an indexed/batched expired-row retention job and monitor table growth.

## Save safety under timeouts

- The client assigns each logical save mutation a random UUID and the revision
  of the save it read. The server accepts no client-supplied balance/state.
- The row-locked transaction stores the new revision and most recent receipt
  **atomically** with the change, including the original recruitment results.
- A same-ID/same-command retry returns that result without new RNG, energy
  cost, rewards, or currency spend. A reused ID with different args is rejected.
- A superseded request cannot execute again: its revision is stale, even once
  its receipt is replaced. Competing stale tabs get 409 and must reload.
- Battle settlement keeps its existing session-level receipt/replay validation;
  it is safe to confirm across revisions/tabs without granting twice.
- The browser retains an uncertain request in player-scoped device storage.
  Retry the **same** action to confirm it. A different write is blocked until
  confirmation or a reload of authoritative state. Reload clears an acknowledged
  or superseded outbox. If browser storage is blocked, recovery is tab-local.
- Mutating POSTs (including auth/guest creation) are **never automatically
  retried**. Retry-After suppresses repeat clicks in that tab. Auth registration
  is not given game-action idempotency: after an ambiguous registration response,
  check sign-in rather than repeatedly registering. Email uniqueness still holds.
- Game reads retry transient failures at most twice, with backoff/jitter. A long
  Retry-After is surfaced instead of keeping the user waiting automatically.
- Boot no longer probes `/api/health` on every visit. Authenticated load joins
  session/user/save in one query instead of two. A temporary busy DB shows the
  connection-retry UI, not a false maintenance eviction. Real maintenance still
  evicts players. Hidden-tab status polling skips work and focus checks debounce.

Old saves need no migration. Their first revision defaults to zero. Old open
clients must **reload before mutating**; this avoids accepting unprotected spend
requests during rollout. Normal assets/stories/rewards/combat RNG are unchanged.

## Before playtesting

1. Confirm Supabase restore is finished, existing saves load, and the latest
   deployment's health check passes. Verify the production `DATABASE_URL` is
   the **transaction pooler on 6543**, not the session/direct connection.
2. Check Supabase compute, connection/storage headroom and Vercel function and
   bandwidth limits. Pick an appropriate plan; code cannot remove plan quotas.
   Keep Vercel and the DB in nearby regions where your plan allows it. Do not
   blindly raise DB_POOL_MAX: instance count multiplies this number.
3. Set Vercel firewall/WAF limits for abuse on `/api/game` and `/api/auth` if
   available on your plan. Allow ordinary school/shared-IP traffic. A distributed
   attack can still cost DB/function work with the app-level limiters here.
4. Prepare a **separate staging deployment and database** with dedicated accounts.
   A Vercel preview pointing at production DB is NOT isolated staging.
5. Run staged authenticated reads and non-spending save tests (below), increasing
   slowly. Record p95 save latency, 429/503 rates, DB CPU/connections and Vercel
   timeouts. Choose launch waves from measurements, not a guessed player count.
6. Invite testers in waves. Keep MAINTENANCE_MODE ready and avoid combat-rule
   deployments during the session. Have testers link their guest accounts.

## Controlled load tool

`npm run load:plan` prints a **dry run** and sends zero requests. Defaults:
5 virtual users, 5 aggregate requests/s, 30 s. Hard caps: 100 virtual users,
50 requests/s, 300 s and 5,000 requests. It never catches up missed slots with a
request burst, retries failed writes, or follows redirects. 429/503/network
errors slow workers down and produce a nonzero exit code. The canonical live
production hostname is explicitly refused.

Local disposable test server:

```sh
LOAD_TEST_ACK=staging-only node scripts/load-test.mjs \
  --url=http://localhost:3000 --users=5 --rps=5 --seconds=30 --run
```

Remote staging requires HTTPS, explicit exact-host approval, and confirmation
that its DB is separate. Replace the example host with your own staging host:

```sh
LOAD_TEST_ALLOW_HOST=your-staging.example.com LOAD_TEST_ACK=staging-only \
  node scripts/load-test.mjs --url=https://your-staging.example.com \
  --users=10 --rps=5 --seconds=60 --run
```

Read scenario uses `/api/game` and `/api/status`. **Unauthenticated reads do not
exercise the database save path** and cannot prove player capacity. Supply
`LOAD_TEST_COOKIES_JSON` through your local secret environment (never chat/git)
with an array of `gd_session=…` cookies from dedicated staging accounts to test
authenticated reads. Output reports only counts/statuses/percentiles, not cookies.

For `--scenario=save`, provide **one distinct test cookie per virtual user**.
It POSTs only non-spending `init`, exercising the save lock/update without
pulls, purchases, guest creation or rewards. This changes those test accounts'
revisions, so never use active human players' accounts. Start at 5 users/2 rps;
scale gradually and stop if errors or resource usage climb. These are HTTP
virtual users, not browser render/performance or exact concurrent-player counts.

## Regression checks

- `npm run typecheck && npm test`: policy, body limits, bounded concurrency,
  health coalescing, read retry/write cooldown, replayed pulls, revision conflicts,
  superseded receipts and guarded load-tool plans.
- `npm run test:traffic:api`: with a local disposable app/database and
  DATABASE_URL set, checks **real PostgreSQL** atomic replay/concurrent tabs,
  row-lock timeout/rollback, per-save budgets, guest quotas and shared-Wi-Fi auth.
  Refuses non-loopback app/DB targets. Run only with default traffic thresholds.
- Production-mode browser checks in `tests/traffic.smoke.spec.ts` cover busy boot,
  desktop/mobile lost pull acknowledgement, cooldown and reload of pending saves.

No production load test or billing/plan change is automatically performed by
this patch. A successful small local run is a regression check, not a production
capacity certification.
