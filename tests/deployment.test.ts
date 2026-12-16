import test from "node:test";
import assert from "node:assert/strict";
import { assignSquadMember, deploymentSquad } from "../src/lib/deployment";
import { initialState, stats } from "../src/lib/game-data";
import { applySavedGameAction, BATTLE_VERSION } from "../src/lib/battle-session";
import { stages } from "../src/lib/campaign";
const session = () => ({ id: "deployment-session", version: BATTLE_VERSION, seed: 42 });
const start = (state: ReturnType<typeof initialState>, squad?: unknown, id = "1-1") => applySavedGameAction(state, { action: "startBattle", id, ...(squad === undefined ? {} : { squad }) }, () => .8, session).state;
function roster() { const state = initialState(); state.roster.push({ id: "penelope", level: 17, potential: 2, duplicates: 0 }); return state; }

test("preparation validates one to four distinct owned recruits, including owned legacy units", () => {
  const state = roster();
  assert.deepEqual(deploymentSquad(["penelope"], state.roster), ["penelope"]);
  for (const invalid of [null, {}, "ynna", [], ["ynna", "ynna"], ["ynna", "ninette", "edgelord", "penelope", "purp"], ["not-real"], ["purp"], [{ id: "ynna", level: 50 }]]) {
    assert.throws(() => deploymentSquad(invalid, state.roster), /Choose one to four|only deploy recruits you own/);
  }
  const copy = deploymentSquad(state.squad, state.roster); copy.reverse();
  assert.notDeepEqual(copy, state.squad, "validation returns a copy");
});

test("draft slot edits fill, replace, and swap without duplicates or modifying the saved squad", () => {
  const squad = ["ynna", "ninette", "edgelord"];
  assert.deepEqual(assignSquadMember(squad, "penelope", 3), ["ynna", "ninette", "edgelord", "penelope"]);
  assert.deepEqual(assignSquadMember(squad, "penelope", 1), ["ynna", "penelope", "edgelord"]);
  assert.deepEqual(assignSquadMember(squad, "edgelord", 0), ["edgelord", "ninette", "ynna"]);
  assert.deepEqual(assignSquadMember(squad, "ynna", 3), ["ninette", "edgelord", "ynna"]);
  assert.deepEqual(assignSquadMember([], "penelope", 3), ["penelope"]);
  assert.deepEqual(squad, ["ynna", "ninette", "edgelord"]);
});

test("deployment saves the exact selected lineup and server-owned stats with one energy charge", () => {
  const state = roster(), before = structuredClone(state), squad = ["penelope", "ynna"];
  const deployed = start(state, squad);
  assert.deepEqual(deployed.squad, squad);
  assert.deepEqual(deployed.battle!.allies.map(c => c.id), squad);
  assert.equal(deployed.battle!.allies[0].attack, stats(state.roster.find(c => c.id === "penelope")!).attack);
  assert.equal(deployed.energy, state.energy - 8);
  assert.deepEqual(deployed.battle!.session, session());
  assert.deepEqual(state, before, "preparation/start never mutates its input save");
  squad.reverse(); assert.deepEqual(deployed.squad, ["penelope", "ynna"]);
});

test("invalid, unaffordable, and underlevel deployment cannot save a partial squad or spend energy", () => {
  for (const invalid of [[], ["purp"], ["ynna", "ynna"], ["penelope", "ynna", "ninette", "edgelord", "purp"]]) {
    const state = roster(), before = structuredClone(state);
    assert.throws(() => start(state, invalid)); assert.deepEqual(state, before);
  }
  const poor = roster(); poor.energy = 0; poor.energyAt = Date.now();
  const before = structuredClone(poor);
  assert.throws(() => start(poor, ["penelope"]), /Not enough energy/);
  assert.deepEqual(poor, before);
  const level = roster(); level.cleared = stages.slice(0, 5).map(s => s.id);
  assert.throws(() => start(level, ["ynna"], "2-1"), /average squad level of 7/);
  assert.deepEqual(level.squad, initialState().squad);
  assert.equal(level.energy, 120);
  assert.ok(start(level, ["penelope"], "2-1").battle, "a stronger owned reserve can fix the entry floor");
});

test("legacy clients can still deploy their saved squad and active battles ignore replacement attempts", () => {
  const state = roster();
  const existing = start(state);
  assert.deepEqual(existing.battle!.allies.map(c => c.id), state.squad);
  const resumed = start(existing, ["penelope"]);
  assert.deepEqual(resumed.battle!.allies, existing.battle!.allies);
  assert.deepEqual(resumed.squad, existing.squad);
  assert.equal(resumed.energy, existing.energy);
});

test("boss/replay energy and existing battle journal restrictions stay unchanged", () => {
  const state = roster(); state.cleared = stages.slice(0, 5).map(s => s.id);
  const boss = start(state, ["penelope"], "1-5");
  assert.equal(boss.energy, 108);
  assert.throws(() => applySavedGameAction(boss, { action: "equip", id: "ynna" }, () => .8, session), /Finish or retreat/);
  assert.throws(() => start(boss, ["ynna"], "1-1"), /Finish or retreat/);
});

test("a lost deployment acknowledgement retries the same squad once under save protection", async () => {
  const { applyGameRequest } = await import("../src/lib/game-request");
  const state = roster();
  const input = { action: "startBattle", id: "1-1", squad: ["penelope", "ninette"], requestId: "10000000-0000-4000-8000-000000000001", expectedRevision: 0 };
  let sessions = 0;
  const create = () => { sessions++; return session(); };
  const saved = applyGameRequest(state, input, () => .8, create, 1800000000000);
  const retried = applyGameRequest(saved.state, input, () => .8, create, 1800000000001);
  assert.equal(retried.replayed, true);
  assert.equal(sessions, 1);
  assert.equal(retried.state.energy, 112);
  assert.deepEqual(retried.state.battle!.allies.map(c => c.id), input.squad);
  assert.throws(() => applyGameRequest(saved.state, { ...input, squad: ["ynna"] }, () => .8, create), /already used for another action/);
});
