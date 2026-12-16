"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft, ArrowRight, Check, Heart, Plus, Search, Shield, ShieldCheck, Swords, UsersRound, X, Zap } from "lucide-react";
import { characterById, stats } from "@/lib/game-data";
import { stages, type Stage } from "@/lib/campaign";
import { chapterMinimumLevel, recommendedLevel, squadAverageLevel } from "@/lib/campaign-balance";
import { assignSquadMember, MAX_SQUAD_SIZE } from "@/lib/deployment";
import { attackRangeOf } from "@/lib/attack-range";
import { useGame } from "./game-context";
import { Avatar, Chibi } from "./ui";

export function DeploymentScreen({ stage, squad, onSquadChange, briefingRead, onBack, onConfirm }: {
  stage: Stage; squad: string[]; onSquadChange: (squad: string[]) => void;
  briefingRead: boolean; onBack: () => void; onConfirm: () => void;
}) {
  const { state, busy } = useGame();
  const [slot, setSlot] = useState(0), [search, setSearch] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const average = squadAverageLevel({ squad, roster: state.roster });
  const minimum = chapterMinimumLevel(stage.chapter), cost = stage.boss ? 12 : 8;
  const tooLow = !state.cleared.includes(stage.id) && average < minimum;
  const enoughEnergy = state.energy >= cost;
  const selected = squad[slot];
  const visible = state.roster.filter(owned => {
    const c = characterById(owned.id);
    return `${c.name} ${c.rarity} ${c.combatClass} ${c.element}`.toLowerCase().includes(search.toLowerCase());
  });
  function assign(id: string) {
    if (busy) return;
    onSquadChange(assignSquadMember(squad, id, slot));
    setSlot(Math.min(slot, squad.length, MAX_SQUAD_SIZE - 1));
  }
  return <section className="deployment-screen" aria-labelledby="deployment-title">
    <header className="deployment-top"><button className="deployment-back" disabled={busy} onClick={onBack}><ArrowLeft size={17} />Back to map</button><span>COUNCIL / FIELD OPERATIONS</span><div><ShieldCheck size={17} />{briefingRead ? "BRIEFING COMPLETE" : "PRE-OPERATION CHECK"}</div></header>
    <div className="deployment-scroll">
      <div className="deployment-heading"><div><p className="eyebrow">OPERATION {stage.id} / SQUAD SELECTION</p><h1 id="deployment-title" ref={heading} tabIndex={-1}>Who’s coming with you?</h1><p>Choose a slot, then a recruit. This is the team entering the operation.</p></div><span><UsersRound size={20} /><b>{squad.length}</b> / {MAX_SQUAD_SIZE} SELECTED</span></div>
      <div className="deployment-workspace">
        <div className="deployment-team"><div className="deployment-section-title"><h2>Deployment squad</h2><span>Turns use Speed + D20, not slot order.</span></div>
          <div className="deployment-slots" role="group" aria-label="Your deployment squad">
            {Array.from({ length: MAX_SQUAD_SIZE }, (_, index) => {
              const owned = state.roster.find(o => o.id === squad[index]), c = owned ? characterById(owned.id) : null;
              return <div key={index} className={`deployment-slot ${slot === index ? "is-selected" : ""} ${c ? "is-filled" : "is-empty"}`} style={{ "--member-color": c?.color ?? "#8caac3" } as CSSProperties}>
                <button className="deployment-slot-select" disabled={busy} onClick={() => setSlot(index)} aria-pressed={slot === index} aria-label={`Select slot ${index + 1}${c ? `: ${c.name}` : ": empty"}`}>
                  <span className="deployment-slot-number">0{index + 1}<small>{c?.rarity ?? "OPEN"}</small></span>
                  <div className="deployment-member-art">{c ? <Chibi id={c.id} /> : <Plus size={33} />}</div>
                  <div className="deployment-member-name"><small>{c ? `${c.combatClass} / ${attackRangeOf(c.id)}` : "RESERVE A SPOT"}</small><strong>{c?.name ?? "Add recruit"}</strong><span>{owned ? `LV. ${owned.level} · ${c!.element}` : "Choose from your roster below"}</span></div>
                  <span className="deployment-slot-action">{slot === index ? <><Check size={12} />SELECTED SLOT</> : c ? "TAP TO REPLACE" : "TAP TO ASSIGN"}</span>
                </button>
                {c && <button className="deployment-remove" aria-label={`Remove ${c.name} from squad`} title={`Remove ${c.name}`} disabled={busy} onClick={() => { onSquadChange(squad.filter((_, i) => i !== index)); setSlot(Math.min(index, Math.max(0, squad.length - 2))); }}><X size={15} /></button>}
              </div>;
            })}
          </div>
          <p className="deployment-slot-hint" role="status">{selected ? `Editing slot ${slot + 1} · ${characterById(selected).name}. Choose another recruit to replace them, or an assigned recruit to swap slots.` : `Adding to slot ${Math.min(slot, squad.length) + 1}. Choose an owned recruit below.`}</p>
        </div>
        <aside className="deployment-intel" aria-label="Operation intelligence"><small>OPERATION {stage.id} · {stage.boss ? "BOSS" : "NORMAL"}</small><h2>{stage.title}</h2><p>{stage.location}</p><div className="deployment-intel-line"><span>Recommended</span><strong>LV. {recommendedLevel(stages.indexOf(stage) + 1)}</strong></div><div className={`deployment-intel-line ${tooLow ? "is-warning" : ""}`}><span>Squad average</span><strong>{average.toFixed(1)} <small>/ {minimum} min.</small></strong></div><div className="deployment-intel-line"><span>Energy on entry</span><strong><Zap size={13} />{cost} <small>/ {state.energy} available</small></strong></div><h3>Enemy intelligence</h3><div className="deployment-enemies">{stage.enemies.map((enemy, index) => <div key={index}><Avatar id={enemy.sprite} label={enemy.name} /><span>{enemy.name}{enemy.boss && <small>BOSS</small>}</span></div>)}</div><p className="deployment-save-note"><ShieldCheck size={14} />Squad changes stay a draft until combat begins. Backing out costs no energy.</p></aside>
      </div>
      <section className="deployment-roster" aria-label="Owned recruits"><div className="deployment-roster-top"><div><h2>Choose your recruits <small>{state.roster.length} OWNED</small></h2><p>All owned recruits are available, including your legacy characters.</p></div><label className="deployment-search"><Search size={16} /><input aria-label="Find a recruit" placeholder="Name, class, rarity…" value={search} onChange={event => setSearch(event.target.value)} /></label></div>
        <div className="deployment-roster-grid">{visible.map(owned => {
          const c = characterById(owned.id), position = squad.indexOf(c.id), values = stats(owned);
          return <button key={c.id} className={`deployment-recruit ${position >= 0 ? "is-assigned" : ""}`} disabled={busy} aria-label={`Assign ${c.name}`} aria-pressed={position >= 0} onClick={() => assign(c.id)} style={{ "--member-color": c.color } as CSSProperties}><div className="deployment-recruit-avatar"><Avatar id={c.id} /><span>{position >= 0 ? `0${position + 1}` : <Plus size={12} />}</span></div><div><span>{c.rarity} · LV. {owned.level}</span><strong>{c.name}</strong><small>{c.combatClass} · {c.element}</small><div className="deployment-recruit-stats"><span title="HP"><Heart size={10} />{values.hp.toLocaleString()}</span><span title="Attack"><Swords size={10} />{values.attack}</span><span title="Defense"><Shield size={10} />{values.defense}</span></div></div></button>;
        })}</div>{!visible.length && <p className="deployment-no-results">No owned recruits match. Try another name or class.</p>}
      </section>
    </div>
    <footer className="deployment-footer"><div><strong>{squad.length === 0 ? "Choose at least one recruit." : tooLow ? `Squad average LV. ${minimum} required.` : !enoughEnergy ? "Not enough energy to deploy." : `${squad.length} recruit${squad.length === 1 ? "" : "s"} ready · average LV. ${average.toFixed(1)}`}</strong>{squad.length > 0 && <p className="deployment-lineup" aria-label="Selected lineup">{squad.map(id => characterById(id).name).join(" · ")}</p>}<span>{briefingRead ? "Your selected team and energy cost are saved together on deployment." : "The opening story plays next. Energy is spent only when combat begins."}</span></div><button className="primary-button deployment-confirm" disabled={busy || squad.length === 0 || tooLow || !enoughEnergy} onClick={onConfirm}>{busy ? "Deploying…" : briefingRead ? "Deploy squad" : "Confirm squad & read story"}<span><Zap size={14} />{cost}</span><ArrowRight size={18} /></button></footer>
  </section>;
}
