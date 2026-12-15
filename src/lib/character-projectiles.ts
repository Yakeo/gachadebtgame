/** Cosmetic only: never imported by the combat simulation or its RNG. */
export type ProjectileKind = "arrow" | "bolt" | "orb" | "card" | "note" | "vial";
export type ShotMotion = "flutter" | "tumble" | "glitch" | "float" | "swim" | "spin" | "pulse" | "flap";
type Signature = { kind: ProjectileKind; label: string; motion: ShotMotion; accent: string; lift: number };

// A distinct silhouette for EVERY current ranged character, including legacy
// owned recruits. Kind remains a harmless fallback for a future unlisted unit.
export const characterProjectiles = {
  ynna:       { kind: "bolt", label: "Rate-up wish ticket",        motion: "flutter", accent: "#72caff", lift: -18 },
  ninette:    { kind: "card", label: "Overdue invoice",            motion: "flutter", accent: "#70e3dd", lift: -10 },
  purp:       { kind: "orb",  label: "Forbidden Wi-Fi packet",     motion: "glitch",  accent: "#c19bff", lift: -8 },
  angelina:   { kind: "orb",  label: "Antigravity crystal",        motion: "float",   accent: "#ffb77c", lift: -20 },
  byte:       { kind: "bolt", label: "Escaped software bug",       motion: "glitch",  accent: "#71ffcf", lift: -6 },
  bluecap:    { kind: "orb",  label: "Chilled mushroom spore",     motion: "float",   accent: "#a2e7ff", lift: -24 },
  reroom:     { kind: "orb",  label: "Furious mushroom spore",     motion: "tumble",  accent: "#ff8b79", lift: -32 },
  vane:       { kind: "card", label: "Hostile takeover contract",  motion: "flutter", accent: "#ffdb78", lift: -12 },
  sorcerer:   { kind: "orb",  label: "Debt-collecting wraith",      motion: "float",   accent: "#a799ff", lift: -20 },
  vesper:     { kind: "bolt", label: "Last-train express",         motion: "pulse",   accent: "#ffd26b", lift: -4 },
  maribel:    { kind: "orb",  label: "Medicinal thorn blossom",     motion: "spin",    accent: "#ffa5c8", lift: -22 },
  cobalt:     { kind: "orb",  label: "Pirate-radio cassette",       motion: "pulse",   accent: "#7bdcff", lift: -6 },
  seraphine:  { kind: "card", label: "Appeal committee seal",       motion: "spin",    accent: "#ffe591", lift: -16 },
  morrow:     { kind: "orb",  label: "Overdue archive lantern",      motion: "float",   accent: "#d0b4ff", lift: -26 },
  pip:        { kind: "arrow",label: "Express-delivery parcel",     motion: "tumble",  accent: "#e9be85", lift: -38 },
  mira:       { kind: "vial", label: "Suspicious first-aid flask",  motion: "tumble",  accent: "#ffbd90", lift: -30 },
  quill:      { kind: "card", label: "Uncensored ink quill",        motion: "spin",    accent: "#b2cfff", lift: -10 },
  lumi:       { kind: "note", label: "Weaponized tea break",        motion: "tumble",  accent: "#9df1de", lift: -34 },
  alice:      { kind: "orb",  label: "Looking-glass rabbit",        motion: "float",   accent: "#f4a3d2", lift: -24 },
  hokusai:    { kind: "orb",  label: "Sumi-e ink octopus",          motion: "swim",    accent: "#8ed7f4", lift: -18 },
  kidjester:  { kind: "card", label: "Spring-loaded bad joke",      motion: "tumble",  accent: "#ffd467", lift: -36 },
  takobuddy:  { kind: "orb",  label: "Borrowed-halo squid",         motion: "swim",    accent: "#d8a7ff", lift: -24 },
  moth:       { kind: "orb",  label: "Stolen lightbulb",            motion: "flap",    accent: "#fff0a9", lift: -28 },
  bell:       { kind: "note", label: "Lunch-bell announcement",     motion: "pulse",   accent: "#ffe69c", lift: -8 },
} as const satisfies Record<string, Signature>;
export type ProjectileIdentity = keyof typeof characterProjectiles;
export function signatureProjectileOf(id: string): Signature | undefined {
  return Object.hasOwn(characterProjectiles, id) ? characterProjectiles[id as ProjectileIdentity] : undefined;
}
