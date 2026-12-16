/** Presentation-only beats. Never used by the battle engine or save replay. */
export const WINDUP_MS = 350;
/** Contact relative to the start of the unchanged 1.05s dash/volley (42%). */
export const CONTACT_MS = 440;
export const POSE_HOLD_MS = 1200;
/** Read the damage, flinch, and character punchline before the answer. */
export const IMPACT_BEAT_MS = 1450;
/** The 1.2s enemy pounce plus a short landing/settle. */
export const COUNTER_HOLD_MS = 1550;
/** Distinct breathing space between successive enemies, never overlapping. */
export const COUNTER_GAP_MS = 500;
/** Both manual and auto wait for the exchange to settle before new input. */
export const RECOVERY_MS = 450;
/** Auto takes a longer look at the next turn instead of instantly chaining. */
export const AUTO_BREATHER_MS = 1000;
export type ExchangePhase = "idle" | "windup" | "action" | "impact" | "counter" | "counter-gap" | "recovery";
