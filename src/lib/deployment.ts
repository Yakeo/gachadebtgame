import { characters, type GameState } from "./game-data";

export const MAX_SQUAD_SIZE = 4;
/** Validate before the energy charge, using server-owned roster membership. */
export function deploymentSquad(value: unknown, roster: GameState["roster"]): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_SQUAD_SIZE ||
    value.some(id => typeof id !== "string") || new Set(value).size !== value.length) {
    throw new Error("Choose one to four different recruits for your squad.");
  }
  if (value.some(id => !roster.some(owned => owned.id === id) || !characters.some(c => c.id === id))) {
    throw new Error("You can only deploy recruits you own.");
  }
  return [...value];
}

/** Pure local draft edit: replace the selected slot, or swap two owned slots. */
export function assignSquadMember(squad: readonly string[], id: string, slot: number): string[] {
  const next = [...squad], target = Math.min(Math.max(0, Math.floor(slot)), next.length, MAX_SQUAD_SIZE - 1);
  const existing = next.indexOf(id);
  if (existing === target) return next;
  if (existing >= 0) {
    if (target < next.length) [next[existing], next[target]] = [next[target], next[existing]];
    else { next.splice(existing, 1); next.push(id); }
  } else next[target] = id;
  return next;
}
