import { applyGameAction } from "./game-engine";
import type { GameState } from "./game-data";

// Bump when changing combat rules/RNG consumption. A journal is never silently
// replayed under a different simulation version; retreat remains available.
export const BATTLE_VERSION = 1;
export const MAX_BATTLE_MOVES = 1000;
export type BattleSession = { id: string; seed: number; version: number };
export type BattleMove = { command: "attack" | "skill" | "guard" | "ultimate"; target: number };
export type BattleJournal = { sessionId: string; version: number; moves: BattleMove[] };
export type BattleReceipt = { sessionId: string; outcome: "finishStage" | "retreat" };

export function parseBattleMove(value: unknown): BattleMove {
  if (!value || typeof value !== "object") throw new Error("Invalid battle command.");
  const move = value as Record<string, unknown>;
  if (typeof move.command !== "string" || !["attack", "skill", "guard", "ultimate"].includes(move.command) ||
    !Number.isInteger(move.target) || (move.target as number) < 0 || (move.target as number) > 20) throw new Error("Invalid battle command.");
  return { command: move.command as BattleMove["command"], target: move.target as number };
}

/** Public combat randomness only. Recruitment continues using server crypto. */
export function battleRandom(seed: number, moveIndex: number) {
  let value = (seed ^ Math.imul(moveIndex + 1, 0x9e3779b9)) >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let n = Math.imul(value ^ (value >>> 15), value | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

export function simulateBattleMove(state: GameState, input: unknown, index: number) {
  const session = state.battle?.session;
  if (!session || session.version !== BATTLE_VERSION) throw new Error("This battle needs the current game version. Reload, or retreat and start again.");
  if (!Number.isInteger(index) || index < 0 || index >= MAX_BATTLE_MOVES) throw new Error("Battle command limit reached. Retreat and start another operation.");
  const move = parseBattleMove(input);
  return applyGameAction(state, { action: "act", ...move }, battleRandom(session.seed, index));
}

export function replayBattle(state: GameState, journal: BattleJournal): GameState {
  const session = state.battle?.session;
  if (!session || session.id !== journal.sessionId || journal.version !== session.version || !Array.isArray(journal.moves) || journal.moves.length > MAX_BATTLE_MOVES) throw new Error("This battle log does not match the saved operation. Reload to recover your saved battle.");
  if (session.version !== BATTLE_VERSION) throw new Error("This battle needs the current game version. Retreat and start another operation.");
  let result = state;
  for (let i = 0; i < journal.moves.length; i++) result = simulateBattleMove(result, journal.moves[i], i).state;
  return result;
}

/** Called only inside the save row lock. Never accepts client HP, RNG or money. */
export function applySavedGameAction(state: GameState, input: Record<string, unknown>, random: () => number, createSession: () => BattleSession) {
  if (input.action === "settleBattle") {
    if (typeof input.sessionId !== "string" || typeof input.outcome !== "string" || !["finishStage", "retreat"].includes(input.outcome)) throw new Error("Invalid battle settlement.");
    if (state.lastBattleReceipt?.sessionId === input.sessionId) {
      if (state.lastBattleReceipt.outcome !== input.outcome) throw new Error("This battle has already been settled.");
      return { state, message: "Battle results were already saved." };
    }
    if (!state.battle?.session || state.battle.session.id !== input.sessionId) throw new Error("This operation changed in another tab or device. Reload to load your saved progress.");
    // Retreat can abandon an incompatible checkpoint without replay. Current
    // journals are replayed even on defeat/retreat to preserve earned skill credits.
    const verified = input.outcome === "retreat" && state.battle.session.version !== BATTLE_VERSION ? state : replayBattle(state, {
      sessionId: input.sessionId, version: input.version as number, moves: input.moves as BattleMove[],
    });
    const result = applyGameAction(verified, { action: input.outcome }, random);
    result.state.lastBattleReceipt = { sessionId: input.sessionId, outcome: input.outcome as BattleReceipt["outcome"] };
    return result;
  }
  if (state.battle?.session) {
    // Choices in the after-battle story are still saved normally. All combat
    // stats/economy stay frozen until settlement, even from another tab.
    if (input.action === "act") throw new Error("Reload this page to resume your battle with local, instant-response turns.");
    const resume = input.action === "startBattle" && input.id === state.battle.stageId && state.battle.status === "active";
    if (!["init", "choose", "retreat"].includes(String(input.action)) && !resume) throw new Error("Finish or retreat from your local battle before changing your save.");
    if (input.action === "retreat") return applySavedGameAction(state, { action: "settleBattle", sessionId: state.battle.session.id, version: state.battle.session.version, moves: [], outcome: "retreat" }, random, createSession);
  }
  if (input.action === "act") parseBattleMove(input);
  const result = applyGameAction(state, input, random);
  // Old saves are upgraded at their next normal action/checkpoint, preserving
  // the battle as it stands rather than restarting or charging energy twice.
  if (result.state.battle && !result.state.battle.session && ["startBattle", "act", "init"].includes(String(input.action))) result.state.battle.session = createSession();
  return result;
}
