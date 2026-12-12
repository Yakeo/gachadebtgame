import test from "node:test";
import assert from "node:assert/strict";
import { initialState, STARTER_GEMS, STARTER_CREDITS } from "../src/lib/game-data";
import { applyGameAction } from "../src/lib/game-engine";
import { applySavedGameAction, battleRandom, BATTLE_VERSION, simulateBattleMove, type BattleJournal } from "../src/lib/battle-session";
import { needsFirstOperation, needsTutorialDebrief } from "../src/lib/tutorial";
const rng = () => .8;
const session = () => ({ id: "tutorial-session", seed: 123456789, version: BATTLE_VERSION });
const savedAction = (state: ReturnType<typeof initialState>, input: Record<string, unknown>) => applySavedGameAction(state, input, rng, session).state;
function wonBattle() {
  const saved = savedAction(initialState(), { action: "startBattle", id: "1-1" });
  const journal: BattleJournal = { sessionId: session().id, version: BATTLE_VERSION, moves: [] };
  let state = saved;
  while (state.battle!.status === "active" && journal.moves.length < 100) {
    const move = { command: "attack" as const, target: state.battle!.enemies.findIndex(e => e.hp > 0) };
    state = simulateBattleMove(state, move, journal.moves.length).state;
    journal.moves.push(move);
  }
  assert.equal(state.battle!.status, "victory");
  return { saved, state, journal };
}

test("only newly created saves opt into first-operation orientation", () => {
  const state = initialState();
  assert.equal(needsFirstOperation(state), true);
  assert.equal(state.gems, STARTER_GEMS);
  assert.equal(state.credits, STARTER_CREDITS);
  assert.equal(state.energy, 120);
  assert.equal(state.battle, null);
  assert.equal(state.starterUrClaimed, null);
  const older = initialState(); delete older.tutorial;
  assert.equal(needsFirstOperation(older), false);
  assert.equal(needsTutorialDebrief(savedAction(older, { action: "init" })), false);
  assert.equal(savedAction(older, { action: "init" }).tutorial, undefined);
});

test("skipping is persisted, repeatable, and never spends currency or energy", () => {
  const before = initialState(); before.energy = 119;
  const skipped = savedAction(before, { action: "skipTutorial" });
  assert.deepEqual(skipped, { ...before, tutorial: "complete" });
  assert.equal(needsFirstOperation(skipped), false);
  assert.deepEqual(savedAction(skipped, { action: "skipTutorial" }), skipped);
  assert.equal(before.tutorial, "first-operation");
  assert.equal(savedAction(skipped, { action: "startBattle", id: "1-1" }).battle!.stageId, "1-1");
});

test("refresh and retreat preserve orientation; account actions cannot skip during a local battle", () => {
  const { saved } = wonBattle();
  assert.equal(needsFirstOperation(savedAction(JSON.parse(JSON.stringify(saved)), { action: "init" })), true);
  for (const action of ["skipTutorial", "completeTutorial"]) assert.throws(() => savedAction(saved, { action }), /Finish or retreat/);
  const retreated = savedAction(saved, { action: "retreat" });
  assert.equal(retreated.tutorial, "first-operation");
  assert.equal(retreated.energy, 112);
  assert.equal(retreated.gems, STARTER_GEMS);
  assert.equal(needsFirstOperation(retreated), true);
  assert.equal(needsTutorialDebrief(retreated), false);
});

test("debrief is unlocked only by server-validated victory and paid atomically with the real first clear", () => {
  const { saved, state, journal } = wonBattle();
  assert.equal(needsTutorialDebrief(state), false, "local victory is not a server-paid result");
  const input = { action: "settleBattle", outcome: "finishStage", ...journal };
  const paid = savedAction(saved, input);
  assert.equal(paid.tutorial, "debrief");
  assert.equal(needsFirstOperation(paid), false);
  assert.equal(needsTutorialDebrief(paid), true);
  assert.equal(paid.gems, STARTER_GEMS + 200);
  assert.equal(paid.credits, STARTER_CREDITS + 2900);
  assert.deepEqual(paid.cleared, ["1-1"]);
  assert.equal(paid.battle, null);
  assert.deepEqual(savedAction(paid, input), paid, "lost acknowledgement never pays twice");
  assert.equal(needsTutorialDebrief(savedAction(JSON.parse(JSON.stringify(paid)), { action: "init" })), true);
  const completed = savedAction(paid, { action: "completeTutorial" });
  assert.deepEqual(completed, { ...paid, tutorial: "complete" });
  assert.deepEqual(savedAction(completed, { action: "completeTutorial" }), completed);
  assert.equal(needsTutorialDebrief(completed), false);
  assert.equal(completed.starterUrClaimed, null, "onboarding never spends the free UR entitlement");
});

test("an orientation request cannot forge a clear, a reward or completion", () => {
  const before = initialState();
  assert.throws(() => savedAction(before, { action: "completeTutorial", cleared: ["1-1"], tutorial: "debrief" }), /Finish 1-1/);
  assert.throws(() => savedAction(before, { action: "finishStage" }), /Win the battle/);
  assert.equal(before.tutorial, "first-operation");
  assert.equal(before.gems, STARTER_GEMS);
});

test("legacy players clearing 1-1 are not enrolled retroactively", () => {
  const { state } = wonBattle(); delete state.tutorial;
  const paid = applyGameAction(state, { action: "finishStage" }, rng).state;
  assert.equal(paid.tutorial, undefined);
  assert.equal(needsTutorialDebrief(paid), false);
});

test("the unmodified level-one starter squad can clear the tutorial across varied initiative and combat seeds", () => {
  for (let seed = 1; seed <= 30; seed++) {
    let state = applySavedGameAction(initialState(), { action: "startBattle", id: "1-1" }, battleRandom(seed, 0), () => ({ ...session(), seed })).state;
    let moves = 0;
    while (state.battle!.status === "active" && moves < 100) {
      state = simulateBattleMove(state, { command: "attack", target: state.battle!.enemies.findIndex(e => e.hp > 0) }, moves++).state;
    }
    assert.equal(state.battle!.status, "victory", `starter squad lost seed ${seed}`);
  }
});
