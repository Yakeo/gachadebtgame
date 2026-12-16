import type { CSSProperties, ReactNode } from "react";
import { attackEffects, type AttackEffectId, type ImpactCommand, type ImpactParticle } from "@/lib/attack-effects";
import { signatureProjectileOf, type ProjectileIdentity } from "@/lib/character-projectiles";
import { ProjectileArt } from "./projectile-art";

// Melee gets its own weapon gag too, not a mage's projectile stuck on a sword.
const meleeEmblems: Record<Exclude<AttackEffectId, ProjectileIdentity>, ReactNode> = {
  penelope: <><circle cx="28" cy="30" r="20" fill="#435165"/><path d="m42 44 15 15" strokeWidth="9"/><path d="M17 25q5-14 15-5 13-2 9 10 5 13-9 12-15 8-17-5-8-8 2-12" fill="#fff6da"/><circle cx="28" cy="30" r="7" fill="#ffd66a"/></>,
  ruta: <><path d="m11 57 34-39" strokeWidth="6"/><path d="m36 17 20-13-7 24-7-6z"/><path d="m26 26 8 8" stroke="#fff"/></>,
  edgelord: <><path d="m12 55 7-14L54 7 43 30 22 48z"/><path d="m13 36 17 17" strokeWidth="5"/><path d="m5 15 7-9m-1 16-8 3m43 28 8 4" stroke="#bd9bff"/></>,
  solari: <><path d="M32 58V22" strokeWidth="7"/><circle cx="32" cy="16" r="12" fill="#fff2a3"/><path d="M32 7v18M23 16h18" stroke="#e6ba57"/><path d="m9 32 7 4m35-4-7 4"/></>,
  escanooor: <><path d="M10 30V19q0-7 8-4v-4q6-6 11 0 7-6 12 1 9-3 10 5l2 22-12 17-22-5z"/><path d="m20 23 23 2m-23 8 23 1M23 12v12m11-12v13M19 39l6 9 14 1" fill="none" stroke="#fff"/></>,
  shroom: <><path d="M24 31h17v23H24z" fill="#fff1c1"/><path d="M5 34Q8 0 33 7 58 5 59 34z"/><circle cx="22" cy="22" r="5" fill="#fff"/><circle cx="43" cy="23" r="5" fill="#fff"/><path d="m27 43 5 4 5-4" fill="none"/></>,
  cat: <><path d="m14 25 2-19 15 11L46 7l5 20q11 27-19 29-31-1-18-31"/><circle cx="31" cy="34" r="13" fill="#fff4c6"/><path d="M31 24v11l8 4M9 37H2m54 0h6" fill="none"/></>,
  sentry: <><rect x="14" y="12" width="36" height="41" rx="8"/><path d="M32 12V4m-5 0h10"/><path d="M20 24h24v12H20z" fill="#182d47"/><path d="M25 30h14" stroke="#fff"/><path d="m24 44 8 4 9-4" fill="none"/></>,
  aster: <><path d="m5 54 46-9 8-35-44 7z" fill="#fff3d3"/><path d="m18 21 6 25 13-4-5-25m10-1 5 28" fill="none"/><path d="M32 51 49 8l7-5 1 9-18 42"/><path d="m25 49 18 7"/></>,
  octavia: <><path d="m10 12 22-7 22 7-3 30-19 17L13 42z"/><path d="M22 34V25q10-17 20 0v9l5 6H17z" fill="#fff1bd"/><circle cx="32" cy="44" r="4"/></>,
  flint: <><path d="m14 58 23-36" strokeWidth="8"/><path d="m21 8 17-5 20 13-8 13-16-10-8 4-10-9z"/><path d="m5 26 8 4M49 46l8 3M44 38l3 7" stroke="#ffe59c"/></>,
  rook: <><path d="M9 58V9h46v49M10 20h44M21 10v47m12-47v47m11-47v47M10 34h44M10 47h44" fill="none"/><circle cx="33" cy="32" r="14" fill="#fff"/><path d="m29 22 10 3 2 10-9 6-8-8z" fill="#30455b"/></>,
  tala: <><path d="m9 59 30-32" strokeWidth="6"/><path d="m25 25 18-14 12 11-17 17z"/><path d="m42 11 15-9-2 20" fill="#fff2b7"/><path d="m16 12-2-7m8 9 5-7m25 35 8-1M6 31l9 2" stroke="#ffe58a"/></>,
  brass: <><path d="m14 57 25-26Q18 8 43 4L37 17l11 7 12-10Q63 39 43 37L24 62z"/><path d="m12 13 9 4m32 36 7 3" stroke="#fff"/></>,
  altria: <><path d="m27 46-2-25 8-18 8 18-3 25z" fill="#fff7c8"/><path d="M13 44h39l-8 8-11-5-12 5zM30 49h7v13h-7z"/><path d="M33 15v24" stroke="#edc477"/></>,
  grimm: <><path d="m10 52 12-16L52 5l-3 18-26 26z" fill="#9b9cae"/><path d="m14 31 21 22M10 55l-5 6" strokeWidth="5"/><path d="m29 38 4-12 8 1-2-9M6 15l7 5" fill="none" stroke="#fff"/></>,
  redhood: <><path d="m13 60 31-45" strokeWidth="7"/><path d="M28 7q22 16 30 2 4 30-17 30L23 25z"/><path d="M30 13q10 13 23 9" fill="none" stroke="#fff"/></>,
  chen: <><path d="M9 53Q30 32 54 7L44 33 22 52z" fill="#c3f4ff"/><path d="m15 35 17 18" strokeWidth="5"/><path d="m31 5-9 16 11-3-5 16 16-20-12 3 8-12" fill="#88dfff"/></>,
  mrblack: <><path d="m12 24 3-18 15 13L49 7l2 18q11 30-20 31Q2 52 12 24" fill="#293044"/><path d="m18 33 29-1q-14 22-29 1" fill="#ffe386"/><path d="m23 34 2 8m7-9v12m8-12-1 8"/></>,
  mreats: <><path d="M8 25Q7 1 32 9q25-7 24 16L51 54H13z" fill="#ffe3a5"/><path d="M11 32h43v9H11z" fill="#82cda1"/><path d="m12 42 12 6 11-5 17 5" fill="none" stroke="#ee8c8b"/><circle cx="23" cy="24" r="2"/><circle cx="41" cy="24" r="2"/></>,
  mrhide: <><path d="M23 37V18q0-14 9-11 10-2 9 11v19" fill="#80cb91"/><path d="M23 28H12V18m28 13h12V19" fill="none" stroke="#80cb91" strokeWidth="7"/><path d="M12 34h41l-7 24H19z" fill="#d7977d"/><path d="M10 33h45v8H10z" fill="#e8af8b"/></>,
  teacup: <><path d="M11 23h36l-5 28H17z" fill="#fffae6"/><path d="M47 26q19-2 10 15H44" fill="none"/><path d="M7 56h47M22 8l-3 11m11-12-2 12m11-11-3 11" fill="none"/><circle cx="30" cy="35" r="8" fill="#e8c18f"/></>,
  stapler: <><path d="m8 29 35-18 13 19-37 17z"/><path d="m11 35 9 18 37-15-2-8" fill="#d4e2ef"/><path d="m22 38 3 7 5-9 4 6 4-10" fill="#fff"/><circle cx="39" cy="23" r="3" fill="#fff"/></>,
  turnip: <><path d="M18 22q-8 30 14 36 23-7 15-36" fill="#fff0e1"/><path d="m22 23-9-14 15 6L33 3l6 13 17-6-12 16" fill="#87d39c"/><path d="m21 34 6 12 5-9 6 10 5-14" fill="#fff"/></>,
};
const particleArt: Record<ImpactParticle, ReactNode> = {
  receipt: <><path d="M7 2h18v27l-4-3-3 3-4-3-7 3z" fill="#fff6dc"/><path d="M11 9h10M11 15h8M11 20h10"/></>,
  wifi: <><path d="M3 9q13-12 26 0M7 16q9-8 18 0M12 22q4-4 8 0" fill="none" strokeWidth="3"/><path d="M14 27h4v3h-4z"/></>,
  star: <path d="m16 1 4 10 11 1-8 7 2 12-9-6-10 6 3-12-8-7 11-1z"/>,
  heart: <path d="M16 29Q-5 17 4 6q8-6 12 3 5-9 12-3 9 10-12 23"/>,
  petal: <><path d="M16 28Q-3 15 7 7q9-8 11 7Q28-1 30 12q0 13-14 16"/><path d="M16 28 23 16" fill="none"/></>,
  spore: <><path d="M2 18Q4-4 17 3q13-2 14 15z"/><path d="M12 18h8v12h-8z" fill="#fff6df"/><circle cx="10" cy="11" r="3" fill="#fff"/><circle cx="22" cy="10" r="3" fill="#fff"/></>,
  paw: <><ellipse cx="16" cy="23" rx="10" ry="7"/><ellipse cx="5" cy="12" rx="4" ry="5"/><ellipse cx="14" cy="6" rx="4" ry="5"/><ellipse cx="24" cy="10" rx="4" ry="5"/></>,
  drop: <path d="M16 2Q-8 28 16 30 40 29 16 2z"/>,
  bolt: <path d="M18 1 4 19h10l-1 12L29 12H18z"/>,
  gear: <><path d="m12 2 8 0 1 5 6 1 4 8-4 6-6 2-2 6h-8l-2-6-6-3-2-7 6-6 5-1z"/><circle cx="16" cy="16" r="6" fill="#fff"/></>,
  shard: <path d="m4 8 21-7 4 17-17 13zM4 8l13 9 8-16M17 17l-5 14"/>,
  ink: <><path d="m10 11 3-10 7 10 10-4-4 13 5 7-14-2-12 5 3-13-7-8z"/><circle cx="29" cy="2" r="2"/></>,
  feather: <><path d="M5 27Q-2 0 30 3q0 23-25 24"/><path d="M3 31 25 8M14 20v-9m3 6h9" fill="none"/></>,
  spark: <path d="m16 0 4 11 11 5-11 4-4 12-5-12-11-4 11-5z" fill="#ffe4a3"/>,
  biscuit: <><path d="M3 7q5-8 12-4 10-6 15 5-6 3-1 8-2 15-15 13Q0 27 3 7" fill="#edc18a"/><path d="M8 10h4m6 12h5M9 21h2m7-9h3" strokeWidth="3"/></>,
  staple: <path d="M4 26V5h24v21h-6V11H10v15z" fill="#e7f1ff"/>,
  fang: <path d="M6 4h21L16 31z" fill="#fff8e8"/>,
  halo: <><ellipse cx="16" cy="10" rx="14" ry="6" fill="none" stroke="#ffe29b" strokeWidth="4"/><path d="m8 21 3 6m11-6-3 6"/></>,
  note: <><path d="M13 25V5l15-4v19M13 10l15-4" fill="none" strokeWidth="4"/><ellipse cx="8" cy="25" rx="6" ry="4"/><ellipse cx="23" cy="20" rx="6" ry="4"/></>,
  confetti: <><path d="m1 3 8-2 4 10-8 3z" fill="#ff94b4"/><path d="m21 2 9 5-8 9-6-5z" fill="#9ee7ff"/><path d="m6 23 9-7 5 12-10 3z" fill="#ffe181"/></>,
};
const offsets = [[-48,-30, -42], [45,-35, 35], [-57,10,-70], [58,13,60], [-28,42,-28], [28,44,42], [0,-58,15]];
export function AttackImpact({ id, command, showCaption = true }: { id: AttackEffectId; command: ImpactCommand; showCaption?: boolean }) {
  const effect = attackEffects[id];
  const signature = signatureProjectileOf(id);
  const particles = command === "ultimate" ? [0,1,2,3,4,5,6] : command === "skill" ? [0,1,2,3,6] : [0,1,4];
  return <span className="character-impact" data-attack-effect={id} data-impact-motion={effect.motion} data-impact-tier={command} aria-hidden="true"
    style={{ "--shot-accent": signature?.accent ?? "var(--impact-color,#ffe4a3)" } as CSSProperties}>
    <span className="impact-rings"><i/><i/></span>
    <span className="impact-emblem">{signature ? <ProjectileArt id={id as ProjectileIdentity}/> : <svg viewBox="0 0 64 64" focusable="false"><g fill="var(--shot-accent)" stroke="#21314a" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">{meleeEmblems[id as keyof typeof meleeEmblems]}</g></svg>}</span>
    {particles.map(index => <span className="impact-particle" key={index} data-particle={effect.particle} style={{ "--fx-x": `${offsets[index][0]}px`, "--fx-y": `${offsets[index][1]}px`, "--fx-turn": `${offsets[index][2]}deg` } as CSSProperties}>
      <svg viewBox="0 0 32 32" focusable="false"><g fill="var(--shot-accent)" stroke="#26354b" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">{particleArt[effect.particle]}</g></svg>
    </span>)}
    {showCaption && <span className="impact-caption">{effect.caption}</span>}
  </span>;
}
