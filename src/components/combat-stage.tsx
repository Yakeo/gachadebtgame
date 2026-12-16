"use client";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, BookOpen, ChevronRight, Crown, FastForward, Flag, History, Pause, Radio, Shield, Sparkles, Star, Swords, WandSparkles, Zap } from "lucide-react";
import { characterById, characters, type Battle } from "@/lib/game-data";
import { combatLessons, needsFirstOperation } from "@/lib/tutorial";
import { campaignCredits } from "@/lib/campaign-balance";
import { attackRangeOf, isRanged, projectileKindOf, type ProjectileKind } from "@/lib/attack-range";
import { signatureProjectileOf, type ProjectileIdentity } from "@/lib/character-projectiles";
import { attackImpactCue, type AttackImpactCue } from "@/lib/attack-effects";
import { AttackImpact } from "./attack-impact";
import { ProjectileArt } from "./projectile-art";
import { stages, type Stage } from "@/lib/campaign";
import { sceneForStage } from "@/lib/battle-scenes";
import { SpriteFooting } from "./sprite-footing";
import { InitiativeStrip } from "./initiative-strip";
import { BattleCommandPanel } from "./battle-command-panel";
import { useGame } from "./game-context";
import { Avatar, Battlefield, Chibi, Credit, Gem, Modal, ProgressBar, Spinner } from "./ui";

type Pose = "idle" | "enter" | "attack" | "skill" | "guard" | "ultimate" | "hit" | "counter" | "down" | "victory";
const oneShots = new Set(["attack", "skill", "guard", "ultimate", "hit", "counter", "enter"]);
/**
 * How long a one-shot pose is held before the rig returns to idle.
 *
 * Every choreography animation in combat.css has to finish inside this window
 * or it gets cut off mid-swing, so the number lives here as the single source
 * of truth and tests/ssr-attacks.test.ts reads it back.
 *
 * The longest one-shot in the stylesheet is the slime pounce at 1.2s, which is
 * what sets the ceiling. Raising it bought the whole move set 40% more time:
 * a 0.7s attack is now a full second, and the enemies' answer is a leap you can
 * follow from the wind-up to the landing.
 */
export const POSE_HOLD_MS = 1200;

/**
 * The pause between a blow landing and the enemies answering it.
 *
 * Long enough for the struck creature's own flinch to finish - the beat exists
 * to separate the two moments, so cutting short the reaction it is separating
 * defeats the point. The slime squash is the shortest reaction at 0.75s.
 *
 * The engine resolves the whole exchange in one response - the struck enemy
 * reacts and the surviving enemies retaliate in the same payload. Drawn in the
 * same frame, that reads as one blurry event, which is why the animations were
 * easy to miss. Holding the hit for a beat and then letting the enemies pounce
 * gives the two moments their own space.
 */
export const IMPACT_BEAT_MS = 800;

/**
 * How long the enemies' answer stays on screen before the player can act again.
 *
 * Input used to come back the instant the counter pose was set, so the next
 * command - or auto-battle's next tick - replaced the pose mid-leap and the
 * answer was gone before it landed. Holding the beat for the length of the
 * pounce lets it finish. Matches `slime-pounce` in combat.css.
 */
export const COUNTER_HOLD_MS = 1200;

/**
 * When the fighter reaches the enemy, measured from the command.
 *
 * Every attack now carries the fighter across the arena: they close in, land
 * the blow on contact and double back home. The blow is revealed on contact -
 * the hit pose, the impact flash and the damage number all wait for the dash's
 * contact frame (42% of every advance animation in combat.css, ~440ms in), so
 * the enemy visibly reacts the moment the attacker arrives. A reply that comes
 * back slower than the dash shows as it arrives; the fighter just holds at the
 * enemy a beat longer.
 */
export const CONTACT_MS = 440;

/** Enemies drawn as pixel art, which deform as one piece when they move. */
const SLIME_IDS = new Set(["slime-blue", "slime-red", "slime-gold", "slime-cactus", "kingslime"]);

/**
 * Whether a command's animation should carry the fighter to the enemy.
 *
 * The basic attack always does. Skills and ultimates do when the move lands on
 * a foe - restorative kits (Solari's reconciliation, the healers' "Restore the
 * living squad") stay with their squad instead of charging across the field to
 * pat the enemy on the head.
 */
const SUPPORT_NOTE = /restore|revive|sanctif/i;
const hitsFoes = (note: string) => !SUPPORT_NOTE.test(note);

const bodyPoint = (stage: Element) => {
  const footing = stage.querySelector<HTMLElement>(".sprite-footing");
  const rect = (footing?.querySelector(".sprite-art") ?? footing ?? stage).getBoundingClientRect();
  return {
    x: rect.left + (parseFloat(footing?.style.getPropertyValue("--body-center-x") ?? "") * rect.width / (footing?.offsetWidth || rect.width) || rect.width / 2),
    y: rect.top + (parseFloat(footing?.style.getPropertyValue("--body-center-y") ?? "") * rect.height / (footing?.offsetHeight || rect.height) || rect.height * .46),
  };
};
function CombatSprite({ id, label, pose, side }: { id: string; label?: string; pose: Pose; side: "ally" | "enemy" }) {
  // The character's own colour drives their attack effects, so Penelope's
  // impact reads pink and Escanooor's reads ember orange. Enemies keep the
  // stylesheet default: their ids are sprite names, not members of the cast.
  const known = side === "ally" && characters.some(character => character.id === id);
  // Range is part of the sprite, not just the command: a ranged fighter stands
  // their ground and throws something, so the stage carries the class that
  // swaps their rig's lunge for a cast, and the element that carries the shot.
  const range = known ? attackRangeOf(id) : "melee";
  const projectile: ProjectileKind | undefined = known && range === "ranged" ? projectileKindOf(id) : undefined;
  const signature = projectile ? signatureProjectileOf(id) : undefined;
  return <div className={`sprite-stage pose-${pose} side-${side} is-${range}`} data-character={id}
    data-enemy={SLIME_IDS.has(id) ? "slime" : undefined} data-anim={pose}
    data-projectile={projectile} data-range={range}
    style={known ? { "--character-color": characterById(id).color, "--shot-accent": signature?.accent, "--shot-lift": `${signature?.lift ?? 0}px` } as CSSProperties : undefined}>
    <div className="sprite-fx" aria-hidden="true"><i /><i /><i /><i /><i /></div>
    {projectile && <span className="sprite-projectile" data-kind={projectile} data-signature={signature ? id : undefined} data-motion={signature?.motion} aria-hidden="true">
      {signature && <span className="signature-shot-direction"><span className="signature-shot-body"><ProjectileArt id={id as ProjectileIdentity} /></span></span>}
    </span>}
    <div className="sprite-rig"><SpriteFooting id={id} label={label} /></div>
  </div>;
}

export function BattleScreen({ battle, stage, onStory, onRetreat, onMainMenu }: { battle: Battle; stage: Stage; onStory: () => void; onRetreat: () => void; onMainMenu: () => void }) {
  const { state, action, busy, reducedMotion } = useGame();
  const [openingRoll, setOpeningRoll] = useState(() => battle.turn === 1 && battle.status === "active" && !!battle.initiative?.some(entry => entry.roll !== undefined));
  useEffect(() => {
    if (!openingRoll) return;
    const timer = setTimeout(() => setOpeningRoll(false), reducedMotion ? 100 : 650);
    return () => clearTimeout(timer);
  }, [openingRoll, reducedMotion]);
  const tutorial = needsFirstOperation(state) && battle.stageId === "1-1";
  const [lesson, setLesson] = useState(0);
  const [tipsHidden, setTipsHidden] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const hint = combatLessons[lesson];
  const [target, setTarget] = useState(() => Math.max(0, battle.enemies.findIndex(enemy => enemy.hp > 0)));
  const [auto, setAuto] = useState(false);
  const [paused, setPaused] = useState(false);
  const [exitMenu, setExitMenu] = useState(false);
  const [impact, setImpact] = useState(false);
  const [attackFx, setAttackFx] = useState<AttackImpactCue | null>(null);
  const [log, setLog] = useState(false);
  const [poses, setPoses] = useState<Record<string, Pose>>({});
  // The colour of whoever just swung. The engine reports what a blow landed
  // on, not who threw it, so the client tracks the attacker itself and hands
  // their colour down to the target's impact effect.
  const [impactColor, setImpactColor] = useState<string | null>(null);
  // True while the enemies are answering, so a second command cannot be issued
  // over the top of the retaliation.
  const [beat, setBeat] = useState(false);
  const active = battle.allies[Math.max(0, battle.active)];
  const c = characterById(active.id);
  const poseFor = (id: string, hp: number): Pose => hp <= 0 ? "down" : poses[id] || "idle";

  const acting = useRef(false);
  const arenaRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    acting.current = false;
    const opening: Record<string, Pose> = {};
    battle.allies.forEach(ally => { opening[ally.id] = ally.hp > 0 ? "enter" : "down"; });
    battle.enemies.forEach(enemy => { opening[enemy.id] = enemy.hp > 0 ? "enter" : "down"; });
    battle.enemyActions?.forEach(move => {
      if (!move.skipped) opening[move.actor] = "counter";
      if (move.target && battle.allies.find(a => a.id === move.target)?.hp) opening[move.target] = "hit";
    });
    setPoses(opening);
    const timer = setTimeout(() => { if (!acting.current) setPoses(current => Object.fromEntries(Object.entries(current).map(([id, pose]) => [id, pose === "enter" ? "idle" : pose])) as Record<string, Pose>); }, 1000);
    return () => clearTimeout(timer);
    // Entrance plays once per operation, not after every resolved action.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [battle.stageId]);

  useEffect(() => { if (battle.enemies[target]?.hp <= 0) { const living = battle.enemies.findIndex(enemy => enemy.hp > 0); if (living >= 0) setTarget(living); } }, [battle.enemies, target]);
  useEffect(() => { if (!impact) return; const timer = setTimeout(() => setImpact(false), 1500); return () => clearTimeout(timer); }, [impact]);
  useEffect(() => {
    if (!Object.values(poses).some(pose => oneShots.has(pose))) return;
    const timer = setTimeout(() => setPoses(current => {
      if (!Object.values(current).some(pose => oneShots.has(pose))) return current;
      return Object.fromEntries(Object.entries(current).map(([id, pose]) => [id, oneShots.has(pose) ? "idle" : pose])) as Record<string, Pose>;
    }), POSE_HOLD_MS);
    return () => clearTimeout(timer);
  }, [poses]);

  const command = useCallback(async (cmd: string) => {
    if (openingRoll || busy || beat || battle.status !== "active") return;
    setInspecting(false);
    setBeat(true); // Lock before even local resolution; never overlap two commands.
    acting.current = true;
    setAttackFx(null);
    setImpact(false);
    const pose = (cmd === "attack" || cmd === "skill" || cmd === "guard" || cmd === "ultimate" ? cmd : "attack") as Pose;
    // Every blow aimed at the enemy carries the fighter there first: measure
    // the distance to the chosen foe and let the advance animation cross it.
    const note = cmd === "skill" ? c.skillNote : c.ultimateNote;
    const strike = cmd === "attack" || ((cmd === "skill" || cmd === "ultimate") && hitsFoes(note));
    // Melee closes the distance; ranged stays put and sends the blow across.
    // Both reach the enemy at CONTACT_MS, so the hit reaction, flash and damage
    // number are revealed at the same moment either way.
    const ranged = strike && isRanged(active.id);
    if (strike) {
      // Position each potential AoE victim's effect on the visible model.
      arenaRef.current?.querySelectorAll<HTMLElement>(".enemy-unit").forEach(enemy => {
        const stage = enemy.querySelector(".sprite-stage");
        const host = enemy.querySelector(".combat-unit-art");
        if (!stage || !host) return;
        const point = bodyPoint(stage), rect = host.getBoundingClientRect();
        enemy.style.setProperty("--hit-origin-x", `${point.x - rect.left}px`);
        enemy.style.setProperty("--hit-origin-y", `${point.y - rect.top}px`);
      });
      const unit = arenaRef.current?.querySelector<HTMLElement>(`[data-unit="${active.id}"]`);
      const art = unit?.querySelector(".sprite-stage");
      const prey = arenaRef.current?.querySelector<HTMLElement>(`[data-unit="${battle.enemies[target].id}"]`)?.querySelector(".sprite-stage");
      if (unit && art && prey) {
        const a = art.getBoundingClientRect();
        const t = prey.getBoundingClientRect();
        // Land on the enemy's near side, so the two sprites overlap at contact
        // with the attacker in front, feet on the same line.
        const fromRight = a.left >= t.left + t.width / 2;
        const landX = t.left + t.width * (fromRight ? 0.72 : 0.28);
        const travel = `${Math.round(landX - (a.left + a.width / 2))}px`;
        if (ranged) {
          // Aim at the visible art, not transparent image padding or the
          // letterbox above a short creature. Footing already measures alpha.
          const source = bodyPoint(art), destination = bodyPoint(prey);
          const shotX = Math.round(destination.x - source.x);
          const shotY = Math.round(destination.y - source.y);
          unit.style.setProperty("--shot-origin-x", `${source.x - a.left}px`);
          unit.style.setProperty("--shot-origin-y", `${source.y - a.top}px`);
          unit.style.setProperty("--shot-x", `${shotX}px`);
          unit.style.setProperty("--shot-y", `${shotY}px`);
          unit.style.setProperty("--shot-facing", shotX < 0 ? "-1" : "1");
          unit.style.setProperty("--shot-angle", `${Math.atan2(shotY, Math.abs(shotX)) * 180 / Math.PI}deg`);
          unit.classList.add("is-firing");
          setTimeout(() => unit.classList.remove("is-firing"), POSE_HOLD_MS);
        } else {
          unit.style.setProperty("--dash-x", travel);
          unit.style.setProperty("--dash-y", `${Math.round(t.bottom - a.bottom)}px`);
          unit.classList.add("is-dashing");
          setTimeout(() => unit.classList.remove("is-dashing"), POSE_HOLD_MS);
        }
      }
    }
    setImpactColor(c.color);
    setPoses(current => ({ ...current, [active.id]: pose }));
    const startedAt = performance.now();
    const result = await action("act", { command: cmd, target }, true, strike ? CONTACT_MS : 0);
    const nextBattle = result?.state.battle;
    if (!nextBattle) { acting.current = false; setBeat(false); setPoses({}); return; }

    if (cmd === "attack") setLesson(current => current === 0 ? 1 : current);
    if (cmd === "skill") setLesson(current => current < 2 ? 2 : current);
    if (cmd === "guard") setLesson(current => current < 3 ? 3 : current);

    // Beat one: the blow. Only the enemy that was actually struck reacts, and
    // any ally whose HP dropped was hit by the retaliation. Marking everyone
    // else as "counter" is what made a whole row of enemies flinch at once.
    const hurt = (id: string) => {
      const before = battle.allies.find(ally => ally.id === id)?.hp ?? 0;
      return (nextBattle.allies.find(ally => ally.id === id)?.hp ?? 0) < before;
    };
    const next: Record<string, Pose> = {};
    nextBattle.allies.forEach(ally => {
      next[ally.id] = ally.hp <= 0 ? "down" : ally.id === active.id ? pose : hurt(ally.id) ? "hit" : "idle";
    });
    nextBattle.enemies.forEach(enemy => {
      next[enemy.id] = enemy.hp <= 0 ? "down" : nextBattle.lastHit?.target === enemy.id ? "hit" : "idle";
    });
    if (nextBattle.status === "victory") nextBattle.allies.forEach(ally => { if (ally.hp > 0) next[ally.id] = "victory"; });
    // Reveal the blow on contact rather than on reply: the hit pose, impact
    // flash and damage number land exactly when the fighter reaches the enemy.
    if (strike) {
      const elapsed = performance.now() - startedAt;
      if (elapsed < CONTACT_MS) await new Promise(resolve => setTimeout(resolve, CONTACT_MS - elapsed));
    }
    setPoses(next);
    setAttackFx(strike ? attackImpactCue(active.id, cmd, battle.enemies, nextBattle.enemies) : null);
    setImpact(true);

    // Enemy slots can occur between any two allies, not only at a round boundary.
    const enemyMoves = (nextBattle.enemyActions ?? []).filter(move => !move.skipped);
    setBeat(true);
    if (!enemyMoves.length) {
      await new Promise(resolve => setTimeout(resolve, POSE_HOLD_MS));
      setImpact(false);
      setBeat(false);
      return;
    }
    await new Promise(resolve => setTimeout(resolve, IMPACT_BEAT_MS));
    setImpact(false);
    for (const move of enemyMoves) {
      setPoses(current => {
        const answering: Record<string, Pose> = Object.fromEntries(Object.entries(current).map(([id, pose]) => [id, pose === "down" ? "down" : "idle"]));
        answering[move.actor] = "counter";
        if (move.target) answering[move.target] = nextBattle.allies.find(a => a.id === move.target)!.hp > 0 ? "hit" : "down";
        return answering;
      });
      await new Promise(resolve => setTimeout(resolve, COUNTER_HOLD_MS));
    }
    setBeat(false);
  }, [action, active.id, battle.allies, battle.enemies, battle.status, battle.turn, beat, busy, target, c.color, openingRoll]);

  useEffect(() => {
    if (!auto || openingRoll || busy || beat || battle.status !== "active" || paused || log) return;
    const timer = setTimeout(() => {
      const healing = ["Support", "Healer"].includes(c.role) && battle.allies.some(ally => ally.hp > 0 && ally.hp < ally.maxHp * .65);
      void command(active.energy >= 100 ? "ultimate" : active.energy >= 20 && healing ? "skill" : "attack");
      // Short on purpose: the beat already holds input for the length of the
      // animation, so this is only the breath between actions. A long timer
      // here would stack on top of that hold and crawl.
    }, 400);
    return () => clearTimeout(timer);
  }, [active.energy, auto, battle, beat, busy, c.role, command, log, paused, openingRoll]);


  const scene = sceneForStage(stage);
  const firstClear = !state.cleared.includes(stage.id);
  return <section className={`battle-screen ${impact ? "has-impact" : ""}`} data-tutorial-command={tutorial && !tipsHidden && !beat ? hint.command : undefined} style={{ "--impact-color": impactColor } as CSSProperties}>
    <div className="combat-overlay-toolbar"><div><small>OPERATION {stage.id} · ROUND {battle.turn}{battle.session ? " · LOCAL TURNS" : ""}</small><strong>{stage.title}</strong></div><div><button onClick={() => setAuto(!auto)} disabled={paused || busy || beat || battle.status !== "active"}>{auto ? "Auto ON" : "Auto OFF"}</button><button onClick={() => { setAuto(false); setPaused(true); }} aria-label="Pause battle"><Pause size={20} />Pause</button></div></div>
    {openingRoll && <div className="initiative-roll-intro" data-reduced-motion={reducedMotion} role="status" aria-label="Rolling D20 initiative"><svg className="initiative-die" viewBox="0 0 100 112" aria-hidden="true"><path d="M50 3 94 28v56l-44 25L6 84V28Z" fill="#338fdb" stroke="#b0f4ff" strokeWidth="3"/><path d="m50 3-30 75h60L50 3M6 28l14 50-14 6m88-56L80 78l14 6M20 78l30 31 30-31" fill="none" stroke="#b0f4ff" strokeWidth="2"/><text x="50" y="64" textAnchor="middle" fill="white" fontSize="22" fontWeight="bold">D20</text></svg><strong>ROLL FOR INITIATIVE!</strong><span>Speed + D20 · highest total goes first</span></div>}
    <div className="combat-initiative-overlay"><InitiativeStrip battle={battle} /></div>
    <div className={`battle-arena chapter-${stage.chapter}`} data-scene={scene.id} data-surface={scene.surface} data-weather={scene.weather} data-extended-floor={scene.extendedFloor || undefined} style={{ "--scene-ambient": scene.ambient, "--scene-floor": scene.floor } as CSSProperties}><Battlefield key={scene.id} src={scene.src} alt={`The battlefield at ${stage.location.toLowerCase()}`} /><div className="arena-shade" />{scene.extendedFloor && <div className="arena-floor" aria-hidden="true" />}<div className="arena-atmosphere" aria-hidden="true" /><div className="arena-topline"><span><Radio size={12} /> TACTICAL LINK ESTABLISHED</span><span>{battle.enemies.filter(enemy => enemy.hp > 0).length} HOSTILES REMAINING</span></div><div className="battle-versus" aria-hidden="true">VS<span>COUNCIL / CORPORATE</span></div>
      <div className="combat-teams" ref={arenaRef}>
        <div className="combat-units enemy-team">{battle.enemies.map((enemy, index) => <button key={enemy.id} data-unit={enemy.id} data-hit={impact && battle.lastHit?.target === enemy.id ? "on" : undefined} className={`combat-unit enemy-unit ${target === index ? "targeted" : ""} ${enemy.hp <= 0 ? "defeated" : ""}`} disabled={enemy.hp <= 0 || busy || beat || battle.status !== "active"} onClick={() => setTarget(index)} aria-pressed={target === index} aria-label={`Target ${enemy.name}, ${enemy.hp.toLocaleString()} HP`}><div className={`combat-unit-art ${enemy.boss ? "is-boss" : ""}`}><div className="combat-unit-label">{enemy.boss && <Crown size={12} />}<span>{enemy.name}{enemy.level ? <b className="enemy-level">LV {enemy.level}</b> : null}</span><ProgressBar value={enemy.hp} max={enemy.maxHp} className="enemy-health" /><small>{enemy.hp.toLocaleString()} / {enemy.maxHp.toLocaleString()}</small>{target === index && enemy.hp > 0 && <span className="target-label">TARGET</span>}</div><div className="unit-ground" /><CombatSprite id={enemy.sprite ?? stage.enemies[index].sprite} label={enemy.name} pose={poseFor(enemy.id, enemy.hp)} side="enemy" />{impact && attackFx?.targets.includes(enemy.id) && <AttackImpact id={attackFx.actor} command={attackFx.command} showCaption={attackFx.targets[0] === enemy.id} />}{target === index && enemy.hp > 0 && <span className="target-pointer" aria-hidden="true"><ArrowDown size={32} strokeWidth={3} /></span>}{impact && battle.lastHit?.target === enemy.id && <span className={`floating-damage ${battle.lastHit.critical ? "critical" : ""}`}>{battle.lastHit.critical && <small>CRITICAL!</small>}{battle.lastHit.amount.toLocaleString()}</span>}</div></button>)}</div>
        <div className="combat-units ally-team">{battle.allies.map((ally, index) => <div key={ally.id} data-unit={ally.id} className={`combat-unit ally-unit ${battle.active === index ? "current" : ""} ${ally.hp <= 0 ? "defeated" : ""}`}><div className="ally-ready-label">{ally.hp <= 0 ? "DOWN" : poseFor(ally.id, ally.hp) !== "idle" ? "ACTING" : battle.active === index ? "YOUR TURN" : "READY"}</div><div className="combat-unit-art">{battle.active === index && ally.hp > 0 && battle.status === "active" && <span className="turn-pointer" aria-hidden="true"><ArrowDown size={32} strokeWidth={3} /></span>}<div className="unit-ground" /><CombatSprite id={ally.id} pose={poseFor(ally.id, ally.hp)} side="ally" /><div className="model-vitals" aria-label={`${ally.name} vitals`} title={`${ally.name}: ${ally.hp.toLocaleString()} / ${ally.maxHp.toLocaleString()} HP · ${ally.energy}/100 energy`}><strong className="ally-name">{ally.name}</strong><span>HP {ally.hp.toLocaleString()} / {ally.maxHp.toLocaleString()}</span><ProgressBar value={ally.hp} max={ally.maxHp} /><div><Zap size={11} /><ProgressBar value={ally.energy} max={100} /><span>{ally.energy}/100</span></div></div></div>{ally.guard && <span className="guard-indicator"><Shield size={13} />GUARD</span>}</div>)}</div>
      </div>
      <div className="arena-bottom-line"><span>{stage.location}</span><span>SELECT AN ENEMY. MAKE YOUR MOVE.</span></div>
    </div>
    {tutorial && !tipsHidden && !busy && !beat && !openingRoll && !paused && !log && !inspecting && battle.status === "active" && <aside className="tutorial-coach" aria-label="Battle tutorial" aria-live="polite">
      <div><small>NINETTE’S FIELD NOTES · {lesson + 1} / {combatLessons.length}</small><strong>{hint.title}</strong><p>{hint.text}</p></div>
      <nav aria-label="Tutorial tips"><button disabled={lesson === 0} onClick={() => setLesson(n => n - 1)}>Previous tip</button><button onClick={() => lesson < combatLessons.length - 1 ? setLesson(n => n + 1) : setTipsHidden(true)}>{lesson < combatLessons.length - 1 ? "Next tip" : "Got it"}</button><button onClick={() => setTipsHidden(true)}>Hide tips</button></nav>
    </aside>}
    <div className="battle-dashboard">
      <BattleCommandPanel compact initialCommand={tutorial ? "attack" : undefined} key={`${battle.stageId}-${battle.turn}-${active.id}`} character={c} actor={active} targetName={battle.enemies[target]?.name ?? "Choose a target"} locked={busy || beat || openingRoll || battle.status !== "active" || paused || log} onInspect={() => { setAuto(false); setInspecting(true); }} onInspectionChange={setInspecting} onActivate={cmd => { setAuto(false); void command(cmd); }} />
      <div className="battle-log-line"><span>{busy ? <Spinner /> : <ChevronRight size={15} />}</span><p aria-live="polite">{battle.log[0]}</p><button onClick={() => setLog(true)}>Full combat log <History size={13} /></button></div>
    </div>
    {battle.status !== "active" && !beat && <div className="battle-result-overlay"><div className={`battle-result ${battle.status}`}><span className="eyebrow">{battle.status === "victory" ? "COUNCIL OPERATIONS / SUCCESS" : "COUNCIL OPERATIONS / REGROUP"}</span><div className="victory-stars">{battle.status === "victory" ? [0, 1, 2].map(i => <Star key={i} size={35} fill="currentColor" style={{ animationDelay: `${i * 180}ms` }} />) : <Shield size={55} />}</div><h2>{battle.status === "victory" ? <>Operation<br /><span>complete.</span></> : <>Not the<br /><span>last chapter.</span></>}</h2><p>{battle.status === "victory" ? "A little teamwork. A very big difference." : "A tactical retreat isn't the end. Upgrade your squad, then try again."}</p>{battle.status === "victory" && <div className="victory-rewards">{firstClear && <span><Gem size={22} /><strong>200</strong><small>GEMS</small></span>}<span><Credit size={23} /><strong>{campaignCredits(stages.findIndex(s => s.id === battle.stageId) + 1, firstClear).toLocaleString()}</strong><small>CREDITS</small></span><span><Flag size={22} /><strong>{battle.turn}</strong><small>TURNS</small></span></div>}<button className="primary-button full-width" onClick={battle.status === "victory" ? onStory : onRetreat}>{battle.status === "victory" ? <><BookOpen size={18} />Continue the story <ArrowRight size={18} /></> : <><ArrowLeft size={17} />Return to the campaign</>}</button><small className="battle-result-note">{battle.status === "victory" ? (battle.session ? "Turns are stored on this device. Complete the after-battle story to validate and save your rewards." : "Complete the after-battle story to collect your rewards.") : "Your characters recover fully between operations."}</small></div></div>}
    {paused && !exitMenu && <Modal title="Battle paused" eyebrow="TACTICAL PAUSE" onClose={() => setPaused(false)}><p className="modal-description">Take your time. Auto-battle is stopped; no new turns will run while this menu is open.</p><div className="combat-pause-actions">{tutorial && <button className="secondary-button" onClick={() => { setTipsHidden(false); setInspecting(false); setPaused(false); }}>Show tutorial tips</button>}<button className="primary-button" onClick={() => setPaused(false)}>Resume battle</button><button className="secondary-button" onClick={() => { setPaused(false); setLog(true); }}>Combat log</button><button className="secondary-button" onClick={() => setExitMenu(true)}>Main menu</button></div></Modal>}
    {exitMenu && <Modal title="Leave this operation?" eyebrow="CONFIRM EXIT TO MAIN MENU" onClose={() => setExitMenu(false)}><p className="modal-description">This will retreat from the battle and return to the main menu. Spent energy will not be refunded, and uncollected battle rewards will be lost.</p><div className="dialog-actions"><button className="secondary-button" onClick={() => setExitMenu(false)}>Cancel</button><button className="primary-button" disabled={busy || beat} onClick={onMainMenu}>Leave battle</button></div></Modal>}
    {log && <Modal title="Every move matters." eyebrow="COMBAT LOG / LAST 25 ACTIONS" onClose={() => setLog(false)}><div className="combat-log">{battle.log.map((entry, index) => <p key={index}><span>{String(battle.log.length - index).padStart(2, "0")}</span>{entry}</p>)}</div></Modal>}
  </section>;
}
