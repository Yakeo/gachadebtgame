import { commandDetails, type BattleCommand } from "./battle-commands";
import type { Character, Combatant } from "./game-data";

export type GuideProgress = { lesson: number; targetChosen: boolean; hidden: boolean };
export const freshGuideProgress: GuideProgress = { lesson: 0, targetChosen: false, hidden: false };
export function parseGuideProgress(raw: string | null): GuideProgress {
  try {
    const value = JSON.parse(raw ?? "null");
    if (value && Number.isInteger(value.lesson) && value.lesson >= 0 && value.lesson <= 4 && typeof value.targetChosen === "boolean" && typeof value.hidden === "boolean") return { lesson: value.lesson, targetChosen: value.targetChosen, hidden: value.hidden };
  } catch { /* Private browsing or an old presentation record can start fresh. */ }
  return { ...freshGuideProgress };
}
export function guideLessonAfter(lesson: number, command: string) {
  if (lesson === 0 && command === "attack") return 1;
  if (lesson === 1 && command === "skill") return 2;
  if (lesson === 2 && command === "guard") return 3;
  if (lesson === 3 && command === "ultimate") return 4;
  return lesson;
}
export type GuideStep = { id: string; title: string; text: string; selectors: string[]; acknowledge?: boolean };

/** React to the actual operator, selection, and energy. Never invent energy,
 * require an unavailable Ultimate, spend turns, or force a command. */
export function combatGuideStep(progress: GuideProgress, inspected: BattleCommand | null, character: Character, actor: Combatant, targetName: string): GuideStep {
  if (!progress.targetChosen && progress.lesson === 0) return {
    id: "target", title: "President, those slimes have our ledger.",
    text: "Tap one of the lit-up enemies. The white arrow marks who your next attack will hit.",
    selectors: [".enemy-unit:not(.defeated)"],
  };
  if (inspected) {
    const details = commandDetails(character, inspected);
    if (actor.energy < details.cost) return {
      id: `energy-${inspected}`, title: `${actor.name} needs ${details.cost - actor.energy} more energy.`,
      text: `${details.name} costs ${details.cost}; this character has ${actor.energy}/100. Attack or Guard adds 35. Close the description to choose another move.`,
      selectors: [".command-detail", ".activate-command", ".ally-unit.current .model-vitals"], acknowledge: inspected === "ultimate",
    };
    return {
      id: `confirm-${inspected}`, title: `Ready? Activate ${inspected}.`,
      text: `${actor.name}: ${details.name}. Target: ${details.target}${details.target.includes("Selected enemy") ? ` · ${targetName}` : ""}. Reading this description has not spent your turn—press the lit-up Activate button when ready.`,
      selectors: [".command-detail", ".activate-command"],
    };
  }
  const command = (["attack", "skill", "guard", "ultimate"] as const)[progress.lesson];
  if (!command) return {
    id: "initiative", title: "You have the floor, President.",
    text: "The white slot in the turn order acts next; enemies respond automatically. Keep fighting, then finish the after-battle scene to save your rewards. I’ll leave the calls to you.",
    selectors: [".combat-initiative-overlay", ".inspect-command.attack"], acknowledge: true,
  };
  if (command === "skill" && actor.energy < 20) return {
    id: "charge-skill", title: `${actor.name} has ${actor.energy}/100 energy.`,
    text: `Skill needs 20. Inspect Attack for now: it adds 35 energy to the character taking this turn, not the whole squad.`,
    selectors: [".inspect-command.attack", ".ally-unit.current .model-vitals"],
  };
  const text = command === "attack" ? `Now tap Attack. ${actor.name} will use ${character.weapon}; first we’ll read the move, then confirm it.`
    : command === "skill" ? `${actor.name} has ${actor.energy}/100 energy. Tap Skill to read ${character.skill}; activating it costs 20. Each character has a different skill.`
    : command === "guard" ? `Tap Guard. It restores 8% HP, reduces incoming damage by 65% until this character’s next turn, and adds 35 energy.`
    : `${actor.name} has ${actor.energy}/100 energy. Tap Ultimate to read ${character.ultimate}. It needs 100 energy on THIS character; Attack and Guard help charge it. You don’t need to wait for it to win this fight.`;
  return { id: `inspect-${command}`, title: command === "ultimate" ? "One last trick up your sleeve." : command === "guard" ? "Sometimes, hold your ground." : command === "skill" ? "Let’s use this operator’s specialty." : "Give your first order.", text,
    selectors: command === "ultimate" ? [".inspect-command.ultimate", ".ally-unit.current .model-vitals"] : [`.inspect-command.${command}`] };
}
