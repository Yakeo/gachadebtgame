import type { GameState } from "./game-data";
import { BATTLE_VERSION, MAX_BATTLE_MOVES, parseBattleMove, type BattleJournal } from "./battle-session";

// Only commands are persisted. HP, damage, balances and rewards are never read
// from device storage. The server's saved battle remains the trusted baseline.
export const battleJournalKey = (playerId: string, sessionId: string) => `gd-battle-v1:${playerId}:${sessionId}`;
export function emptyJournal(state: GameState): BattleJournal | null {
  const session = state.battle?.session;
  return session ? { sessionId: session.id, version: session.version, moves: [] } : null;
}
export function parseJournal(text: string, state: GameState): BattleJournal {
  const value = JSON.parse(text);
  const session = state.battle?.session;
  if (!session || value.sessionId !== session.id || value.version !== BATTLE_VERSION || value.version !== session.version || !Array.isArray(value.moves) || value.moves.length > MAX_BATTLE_MOVES) throw new Error("Invalid local battle log.");
  return { sessionId: value.sessionId, version: value.version, moves: value.moves.map(parseBattleMove) };
}
