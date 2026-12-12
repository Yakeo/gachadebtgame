import type { GameState } from "./game-data";

/** Only saves created with this marker opt in. Missing means a legacy player. */
export type TutorialProgress = "first-operation" | "debrief" | "complete";
export function needsFirstOperation(state: GameState) {
  return state.tutorial === "first-operation" && !state.cleared.includes("1-1");
}
export function needsTutorialDebrief(state: GameState) {
  return (state.tutorial === "debrief" || state.tutorial === "first-operation") && state.cleared.includes("1-1") && !state.battle;
}
export const combatLessons = [
  { title: "Pick a target. Make your first move.", text: "Tap an enemy: the white arrow marks your target. Tap Attack below to inspect it, then Activate attack. Inspecting never spends a turn.", command: "attack" },
  { title: "Energy pays for your skills.", text: "Attack adds 35 energy. Skill costs 20; its effect depends on the character. Read the description, then Activate skill when you are ready.", command: "skill" },
  { title: "Guard buys you breathing room.", text: "Guard reduces the next incoming hit, restores a little HP and adds 35 energy. The initiative strip shows who acts next; enemies answer automatically.", command: "guard" },
  { title: "Save up for the big one.", text: "At 100 energy, inspect and activate Ultimate. Energy belongs to each character. Win, then finish the after-battle story to save your rewards. Auto can handle turns for you too.", command: "ultimate" },
] as const;
