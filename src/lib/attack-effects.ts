/** Presentation only. No RNG, damage calculation, or persisted state. */
export type ImpactCommand = "attack" | "skill" | "ultimate";
export type ImpactMotion = "stamp" | "glitch" | "splash" | "ripple" | "slash" | "bloom";
export type ImpactParticle = "receipt" | "wifi" | "star" | "heart" | "petal" | "spore" | "paw" | "drop" | "bolt" | "gear" | "shard" | "ink" | "feather" | "spark" | "biscuit" | "staple" | "fang" | "halo" | "note" | "confetti";
type Effect = { caption: string; motion: ImpactMotion; particle: ImpactParticle };

// Both current and retired recruits get a joke from their OWN weapon/kit.
export const attackEffects = {
  penelope: { caption: "BONK APPÉTIT!", motion: "splash", particle: "spark" },
  ruta: { caption: "POINT TAKEN.", motion: "slash", particle: "shard" },
  purp: { caption: "404: DODGE", motion: "glitch", particle: "wifi" },
  edgelord: { caption: "NOT A PHASE!", motion: "slash", particle: "shard" },
  ynna: { caption: "RATE-UP IS REAL?!", motion: "bloom", particle: "star" },
  ninette: { caption: "OVERDUE", motion: "stamp", particle: "receipt" },
  solari: { caption: "HOLY RECEIPT!", motion: "ripple", particle: "halo" },
  escanooor: { caption: "FINAL WARNING!", motion: "stamp", particle: "spark" },
  angelina: { caption: "GRAVITY? NO.", motion: "ripple", particle: "star" },
  byte: { caption: "BUG: SQUASHED", motion: "glitch", particle: "bolt" },
  shroom: { caption: "SPORE LOSER!", motion: "bloom", particle: "spore" },
  bluecap: { caption: "CHILL OUT!", motion: "bloom", particle: "shard" },
  cat: { caption: "TIME TO PAWS!", motion: "slash", particle: "paw" },
  reroom: { caption: "CAPS LOCK!!", motion: "splash", particle: "spore" },
  vane: { caption: "YOU AGREED.", motion: "stamp", particle: "receipt" },
  sorcerer: { caption: "+999% INTEREST", motion: "ripple", particle: "receipt" },
  sentry: { caption: "ACCESS DENIED", motion: "glitch", particle: "gear" },
  aster: { caption: "OFF THE MAP!", motion: "slash", particle: "shard" },
  vesper: { caption: "MISSED YOUR STOP!", motion: "stamp", particle: "receipt" },
  maribel: { caption: "THORN-Y ISSUE!", motion: "bloom", particle: "petal" },
  cobalt: { caption: "BAD RECEPTION!", motion: "ripple", particle: "note" },
  octavia: { caption: "QUIET HOURS!", motion: "ripple", particle: "note" },
  flint: { caption: "PERCUSSIVE FIX!", motion: "splash", particle: "spark" },
  seraphine: { caption: "OVERRULED!", motion: "stamp", particle: "feather" },
  rook: { caption: "GOAL DENIED!", motion: "stamp", particle: "star" },
  morrow: { caption: "SHHHH!", motion: "ripple", particle: "receipt" },
  tala: { caption: "KEEP THE RECEIPT!", motion: "bloom", particle: "spark" },
  pip: { caption: "SIGNED. DELIVERED.", motion: "stamp", particle: "feather" },
  mira: { caption: "SIDE EFFECTS!", motion: "splash", particle: "drop" },
  quill: { caption: "BREAKING: BONK!", motion: "splash", particle: "ink" },
  brass: { caption: "WRENCH REPLY!", motion: "stamp", particle: "gear" },
  lumi: { caption: "SPILL THE TEA!", motion: "splash", particle: "drop" },
  altria: { caption: "ROYAL SERVE!", motion: "slash", particle: "star" },
  alice: { caption: "SEVEN YEARS BAD!", motion: "bloom", particle: "shard" },
  grimm: { caption: "GRIMM ENDING.", motion: "slash", particle: "ink" },
  redhood: { caption: "AXE A QUESTION!", motion: "slash", particle: "petal" },
  chen: { caption: "CASE: CLOSED.", motion: "slash", particle: "bolt" },
  hokusai: { caption: "WET PAINT!", motion: "splash", particle: "ink" },
  kidjester: { caption: "TOUGH CROWD!", motion: "bloom", particle: "confetti" },
  mrblack: { caption: "SAW NOTHING.", motion: "glitch", particle: "paw" },
  mreats: { caption: "KNUCKLE SANDWICH!", motion: "splash", particle: "biscuit" },
  mrhide: { caption: "POTENTIAL DAMAGE!", motion: "stamp", particle: "petal" },
  takobuddy: { caption: "EIGHT HIGH-FIVES!", motion: "splash", particle: "halo" },
  teacup: { caption: "CRUMBS OF DOOM!", motion: "splash", particle: "biscuit" },
  moth: { caption: "LAMP PRIVILEGES!", motion: "bloom", particle: "spark" },
  stapler: { caption: "FILE THIS!", motion: "stamp", particle: "staple" },
  bell: { caption: "LUNCH IS SERVED!", motion: "ripple", particle: "note" },
  turnip: { caption: "ROOT CANAL!", motion: "slash", particle: "fang" },
} as const satisfies Record<string, Effect>;
export type AttackEffectId = keyof typeof attackEffects;
export function attackEffectOf(id: string): Effect | undefined {
  return Object.hasOwn(attackEffects, id) ? attackEffects[id as AttackEffectId] : undefined;
}
export type AttackImpactCue = { actor: AttackEffectId; command: ImpactCommand; targets: string[] };
/** Diff enemy HP so AoE hits decorate every victim, not only lastHit's victim.
 * Snapshot the actor: initiative can advance before the contact reveal. */
export function attackImpactCue(actor: string, command: string, before: readonly { id: string; hp: number }[], after: readonly { id: string; hp: number }[]): AttackImpactCue | null {
  if (!attackEffectOf(actor) || !["attack", "skill", "ultimate"].includes(command)) return null;
  const targets = after.filter(enemy => enemy.hp < (before.find(old => old.id === enemy.id)?.hp ?? 0)).map(enemy => enemy.id);
  return targets.length ? { actor: actor as AttackEffectId, command: command as ImpactCommand, targets } : null;
}
