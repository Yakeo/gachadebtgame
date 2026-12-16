import { RARITY_ORDER, type PullResult, type Rarity } from "./game-data";

// Presentation only. Never roll RNG here or infer a reward before the server
// has saved it. The most dramatic delivery belongs to the actual highest pull.
export const RECRUIT_SHOW = { jam: 1100, dispatch: 2300, arrival: 3400, end: 4900 } as const;
export const recruitmentGags: Record<Rarity, { color: string; delivery: string; headline: string; aside: string; stamp: string }> = {
  R: { color: "#99d9ff", delivery: "STANDARD DELIVERY · ON FOOT", headline: "They took the stairs.", aside: "The portal budget went toward snacks. Again.", stamp: "STAIRS SURVIVOR" },
  SR: { color: "#d5a7ff", delivery: "EXPRESS DELIVERY · PAN POWERED", headline: "Percussive recruitment!", aside: "One bonk. Zero onboarding qualifications.", stamp: "BONK APPROVED" },
  SSR: { color: "#b9afff", delivery: "SPECIAL DELIVERY · PRINTER REVOLT", headline: "The printer demands a raise.", aside: "It printed a superstar. It knows its worth.", stamp: "TOO COOL FOR TONER" },
  UR: { color: "#ffdb85", delivery: "ULTRA DELIVERY · CEILING OPTIONAL", headline: "There goes the security deposit.", aside: "Ultra Rare recruit. Extremely common property damage.", stamp: "BUDGET DESTROYER" },
};
export function highestRecruit(pulls: readonly PullResult[]) {
  return pulls.reduce<PullResult | null>((best, pull) => !best || RARITY_ORDER.indexOf(pull.rarity) < RARITY_ORDER.indexOf(best.rarity) ? pull : best, null);
}
export function recruitShowPhase(elapsed: number) {
  return elapsed < RECRUIT_SHOW.jam ? "feeding" : elapsed < RECRUIT_SHOW.dispatch ? "jammed" : elapsed < RECRUIT_SHOW.arrival ? "dispatch" : "arrival";
}
