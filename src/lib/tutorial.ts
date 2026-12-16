import type { GameState } from "./game-data";

/** Only saves created with this marker opt in. Missing means a legacy player. */
export type TutorialProgress = "first-operation" | "debrief" | "complete";
export function needsFirstOperation(state: GameState) {
  return state.tutorial === "first-operation" && !state.cleared.includes("1-1");
}
export function needsTutorialDebrief(state: GameState) {
  return (state.tutorial === "debrief" || state.tutorial === "first-operation") && state.cleared.includes("1-1") && !state.battle;
}
