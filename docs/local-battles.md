# Local turns, validated battle settlement

## What changes

- The server still checks stage access, squad levels and energy at battle start.
  It saves the initial battle/initiative, a random session ID, a public combat
  RNG seed, and a simulation version in the existing JSON save (no migration).
- Attack, skill, guard, ultimate, auto combat and enemy responses use the shared
  combat engine on the device. No attack RPC or database transaction is on the
  hit-feedback path. HP and damage are presented together at weapon/projectile
  contact; deliberate choreography durations are not shortened.
- Every legal command is appended to a device-local journal, scoped to player
  and battle ID. It contains only commands/targets, never trusted HP or money.
  On reload the server checkpoint is loaded and the commands replay locally.
- After the post-battle story, the client sends the transcript to settle a win.
  Defeat/retreat also settles, without a first-clear payout or energy refund.
  Normal story choices can still save independently during the after-story.

## Integrity and retries

Settlement runs inside the existing `SELECT ... FOR UPDATE` transaction. The
server uses its own checkpoint/seed, validates every command in order through
the combat engine, verifies victory, and then invokes the existing reward
logic. Client damage, victory flags, seeds, balances, and reward amounts are
ignored. Credits earned by character skills are replayed as well. Mid-battle
account upgrades, purchases, claims and legacy act/finish endpoints cannot
bypass settlement. Recruitment remains server-side crypto RNG; the public
combat seed is never used for pulls.

A persisted last-settlement receipt makes retrying a lost acknowledgement
idempotent. The journal is cleared only after success/a trusted receipt, not
a failed network request. The maximum transcript length is 1,000 commands.
This is not an anti-bot or hidden-RNG system: the combat seed is public and a
modified client could explore legal move sequences. It cannot submit arbitrary
HP/rewards or multiply payouts for the same operation.

## Recovery and compatibility

- Unsaved turns are recoverable on the **same browser/device/account**. Another
  device only has the saved start/checkpoint until settlement. Multiple tabs
  may explore different sequences, but only one settlement can pay.
- If browser storage is blocked/full, the UI warns to keep the tab open. The
  in-memory journal can still settle, but cannot survive closing that tab.
- A corrupt/incompatible device log falls back to the server checkpoint with
  a warning, never to client-supplied account balances. Retreat remains available
  when the combat simulation version changes.
- Existing server-driven battles gain a session on the next normal saved
  action. Their first action may still use the old round trip; subsequent turns
  are local. Old open clients are instructed to reload when calling legacy act.
- Maintenance polling/eviction is retained. Local input stops when the notice
  arrives; the server refuses settlement while maintenance is on. No journal
  is removed by maintenance. Reconnect/reload after reopening to resume.
- Bump `BATTLE_VERSION` when changing combat calculations or RNG consumption;
  never silently interpret old command logs using new mechanics.

Tests cover deterministic replay across all obtainable character kits, invalid
commands/transcripts, duplicate settlements, legacy saves and device recovery.
Production-mode browser tests disable attack RPCs, verify damage at contact,
reload mid-fight, finish locally, and simulate a committed save whose response
was lost to prove retry-safe rewards.
