import test from "node:test";
import assert from "node:assert/strict";
import { applyGameAction } from "../src/lib/game-engine";
import { choicePoints } from "../src/lib/campaign";
import { initialState, characters } from "../src/lib/game-data";
import { applySavedGameAction, battleRandom, BATTLE_VERSION, MAX_BATTLE_MOVES, parseBattleMove, replayBattle, simulateBattleMove, type BattleJournal } from "../src/lib/battle-session";
import { battleJournalKey, parseJournal } from "../src/lib/battle-journal";
const ordinary = () => .8;
const session = () => ({ id: "server-issued-unique-id", seed: 123456789, version: BATTLE_VERSION });
const start = () => applySavedGameAction(initialState(), { action: "startBattle", id: "1-1" }, ordinary, session).state;
function win() {
  const saved = start();
  const journal: BattleJournal = { sessionId: saved.battle!.session!.id, version: BATTLE_VERSION, moves: [] };
  let current = saved;
  while (current.battle!.status === "active" && journal.moves.length < 100) {
    const move = { command: "attack" as const, target: current.battle!.enemies.findIndex(e => e.hp > 0) };
    current = simulateBattleMove(current, move, journal.moves.length).state;
    journal.moves.push(move);
  }
  assert.equal(current.battle!.status, "victory");
  return { saved, current, journal };
}
const settle = (saved: ReturnType<typeof initialState>, journal: BattleJournal, outcome = "finishStage", extra = {}) => applySavedGameAction(saved, { ...extra, action: "settleBattle", ...journal, outcome }, ordinary, session);

test("a new battle checkpoints energy/initiative and receives only server-issued simulation metadata", () => {
  const before = initialState();
  const result = applySavedGameAction(before, { action: "startBattle", id: "1-1", session: { id: "forged", seed: 0 } }, ordinary, session).state;
  assert.deepEqual(result.battle!.session, session());
  assert.equal(result.energy, before.energy - 8);
  const resumed = applySavedGameAction(result, { action: "startBattle", id: "1-1" }, ordinary, () => { throw new Error("Do not reseed resumed battles"); }).state;
  assert.equal(resumed.energy, result.energy);
  assert.deepEqual(resumed.battle, result.battle);
});

test("combat RNG is deterministic per move, bounded, and independent of recruitment RNG", () => {
  const a = battleRandom(123, 3), b = battleRandom(123, 3), c = battleRandom(123, 4);
  const samples = Array.from({ length: 100 }, () => a());
  assert.deepEqual(samples, Array.from({ length: 100 }, () => b()));
  assert.notDeepEqual(samples, Array.from({ length: 100 }, () => c()));
  assert.ok(samples.every(value => value >= 0 && value < 1));
  let rolls = 0;
  applySavedGameAction(initialState(), { action: "pull", count: 1 }, () => { rolls++; return .8; }, session);
  assert.ok(rolls > 0, "recruitment still uses server randomness");
});

test("locally resolved moves replay exactly on the server, including all current character kits", () => {
  for (const character of characters.filter(c => !c.retired)) {
    const seed = initialState();
    seed.roster = [{ id: character.id, level: 20, potential: 2, duplicates: 0 }]; seed.squad = [character.id];
    const saved = applySavedGameAction(seed, { action: "startBattle", id: "1-1" }, ordinary, session).state;
    saved.energy = 50;
    saved.battle!.allies[0].energy = 100;
    for (const command of ["attack", "skill", "guard", "ultimate"] as const) {
      const journal: BattleJournal = { sessionId: session().id, version: BATTLE_VERSION, moves: [{ command, target: 0 }] };
      const local = simulateBattleMove(saved, journal.moves[0], 0).state;
      assert.deepEqual(replayBattle(saved, journal).battle, local.battle, `${character.id}/${command}`);
      assert.equal(replayBattle(saved, journal).credits, local.credits);
    }
  }
});

test("victory is replayed before exact rewards are paid; retries never grant twice", () => {
  const { saved, current, journal } = win();
  const expected = applyGameAction(current, { action: "finishStage" }, ordinary).state;
  const result = settle(saved, journal).state;
  assert.deepEqual(result.cleared, ["1-1"]);
  assert.equal(result.gems, expected.gems);
  assert.equal(result.credits, expected.credits);
  assert.equal(result.battle, null);
  assert.equal(saved.cleared.length, 0, "checkpoint is not mutated");
  const retry = settle(result, journal).state;
  assert.deepEqual(retry, result);
  assert.throws(() => settle(result, journal, "retreat"), /already been settled/);
});

test("a client victory flag, forged stats, arbitrary reward values and incomplete transcripts do not pay", () => {
  const saved = start();
  const journal = { sessionId: session().id, version: BATTLE_VERSION, moves: [] };
  assert.throws(() => settle(saved, journal, "finishStage", { state: { battle: { status: "victory" }, gems: 999999 }, credits: 999999 }), /Win the battle/);
  assert.equal(saved.gems, initialState().gems);
  assert.throws(() => settle(saved, { ...journal, sessionId: "different" }), /changed in another tab/);
  assert.throws(() => settle(saved, { ...journal, version: 999 }), /does not match/);
  assert.throws(() => settle(saved, { ...journal, moves: Array(MAX_BATTLE_MOVES + 1).fill({ command: "attack", target: 0 }) }), /does not match/);
  assert.throws(() => settle(saved, { ...journal, moves: [{ command: "ultimate", target: 0 }] }), /100 energy/);
  assert.throws(() => settle(saved, { ...journal, moves: [{ command: "attack", target: 20 }] }), /living enemy/);
});

test("an active session cannot be bypassed through legacy act, finish, spending or leveling endpoints", () => {
  const saved = start();
  for (const action of ["act", "finishStage", "pull", "buy", "upgrade", "claim", "daily", "equip", "starterUr"]) {
    assert.throws(() => applySavedGameAction(saved, { action, id: "ynna", command: "attack", target: 0 }, ordinary, session), /Finish or retreat|Reload this page/);
  }
});

test("retreat settles once, does not refund energy and does not pay first-clear rewards", () => {
  const saved = start();
  const journal: BattleJournal = { sessionId: session().id, version: BATTLE_VERSION, moves: [{ command: "guard", target: 0 }] };
  const result = settle(saved, journal, "retreat").state;
  assert.equal(result.energy, saved.energy);
  assert.equal(result.gems, saved.gems);
  assert.equal(result.credits, saved.credits);
  assert.equal(result.battle, null);
  assert.deepEqual(settle(result, journal, "retreat").state, result);
});

test("legacy active fights gain a checkpoint on their next action without resetting the battle", () => {
  const old = applyGameAction(initialState(), { action: "startBattle", id: "1-1" }, ordinary).state;
  const expected = applyGameAction(old, { action: "act", command: "attack", target: 0 }, ordinary).state;
  const updated = applySavedGameAction(old, { action: "act", command: "attack", target: 0 }, ordinary, session).state;
  assert.deepEqual(updated.battle, { ...expected.battle, session: session() });
  assert.equal(updated.energy, old.energy);
});

test("device journals restore commands from the server checkpoint, not local HP or currency", () => {
  const { saved, current, journal } = win();
  const restored = parseJournal(JSON.stringify({ ...journal, hp: 999999, gems: 999999 }), saved);
  assert.deepEqual(replayBattle(saved, restored).battle, current.battle);
  assert.deepEqual(restored, journal);
  assert.notEqual(battleJournalKey("alice", session().id), battleJournalKey("bob", session().id));
  for (const invalid of ["{}", "[]", "null", "bad JSON", JSON.stringify({ ...journal, sessionId: "old" }), JSON.stringify({ ...journal, moves: [{ command: ["attack"], target: 0 }] })]) {
    assert.throws(() => parseJournal(invalid, saved));
  }
  for (const invalid of [null, {}, { command: ["attack"], target: 0 }, { command: "attack", target: -1 }, { command: "attack", target: 0.5 }]) assert.throws(() => parseBattleMove(invalid));
});

test("a completed battle cannot be paid again after starting another operation", () => {
  const { saved, journal } = win();
  const paid = settle(saved, journal).state;
  const next = applySavedGameAction(paid, { action: "startBattle", id: "1-1" }, ordinary, () => ({ ...session(), id: "second-operation" })).state;
  const duplicate = settle(next, journal).state;
  assert.equal(duplicate.gems, next.gems);
  assert.equal(duplicate.credits, next.credits);
  assert.equal(duplicate.battle!.session!.id, "second-operation");
  assert.equal(duplicate.energy, next.energy);
});

test("incompatible combat versions may retreat but may not claim victory", () => {
  const saved = start(); saved.battle!.session!.version = -1;
  const journal = { sessionId: session().id, version: -1, moves: [] };
  assert.throws(() => settle(saved, journal), /version/);
  assert.equal(settle(saved, journal, "retreat").state.battle, null);
});

test("after-story decisions survive replay and do not discard a locally won battle", () => {
  const { saved, journal } = win();
  // Use a real decision without coupling this test to campaign copy.
  const point = choicePoints[0];
  const decided = applySavedGameAction(saved, { action: "choose", id: point.id, option: point.options[0].id }, ordinary, session).state;
  assert.equal(decided.battle!.status, "active", "the database still holds its initial checkpoint");
  const restored = replayBattle(decided, journal);
  assert.equal(restored.battle!.status, "victory");
  assert.equal(restored.choices[point.id], point.options[0].id);
  const paid = settle(decided, journal).state;
  assert.equal(paid.choices[point.id], point.options[0].id);
  assert.equal(paid.gems, saved.gems + 200);
});
