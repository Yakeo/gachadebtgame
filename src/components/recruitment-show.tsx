"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, ChevronRight, CookingPot, FileText, Footprints, Stamp, Wrench } from "lucide-react";
import { characterById, type PullResult } from "@/lib/game-data";
import { highestRecruit, recruitmentGags, recruitShowPhase, RECRUIT_SHOW } from "@/lib/recruit-show";
import { Chibi } from "./ui";

/** Owns only theatrical timing: results already exist on the saved account. */
export function RecruitmentShow({ pulls, reducedMotion, onComplete }: { pulls: PullResult[] | null; reducedMotion: boolean; onComplete: () => void }) {
  const [elapsed, setElapsed] = useState(0);
  const complete = useRef(onComplete);
  useEffect(() => { complete.current = onComplete; }, [onComplete]);
  useEffect(() => {
    if (!pulls) return;
    // Both the game preference and OS preference skip the kinetic sequence.
    if (reducedMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { complete.current(); return; }
    const timers = [RECRUIT_SHOW.jam, RECRUIT_SHOW.dispatch, RECRUIT_SHOW.arrival].map(time => setTimeout(() => setElapsed(time), time));
    timers.push(setTimeout(() => complete.current(), RECRUIT_SHOW.end));
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => { if (media.matches) complete.current(); };
    media.addEventListener("change", change);
    return () => { timers.forEach(clearTimeout); media.removeEventListener("change", change); };
  }, [pulls, reducedMotion]);
  const best = pulls && highestRecruit(pulls);
  const tier = best?.rarity ?? "R", gag = recruitmentGags[tier];
  const phase = pulls ? recruitShowPhase(elapsed) : "waiting";
  const showTier = phase === "dispatch" || phase === "arrival";
  const title = phase === "waiting" ? "Calling Human Resources…"
    : phase === "feeding" ? "Inserting one questionable résumé."
    : phase === "jammed" ? "Have you tried hitting it with a pan?"
    : phase === "dispatch" ? gag.headline : "You’re hired. Please stop screaming.";
  return <div className="recruitment-show" data-phase={phase} data-tier={showTier ? tier : undefined} style={{ "--delivery-color": showTier ? gag.color : "#99d9ff" } as CSSProperties}>
    <header className="dispatch-header"><span>STUDENT COUNCIL / TALENT ACQUISITION(?)</span><strong>THE RECRUIT-O-MATIC</strong><small>OFFICIALLY A PRINTER. LEGALLY A MISTAKE.</small></header>
    <div className="dispatch-theatre" aria-hidden="true">
      <div className="dispatch-speedlines" />
      <div className="dispatch-floor" />
      <div className="dispatch-paper paper-one"><FileText /><span>RÉSUMÉ</span><b>CAN FIGHT?<br />☑ PROBABLY</b></div>
      <div className="dispatch-paper paper-two"><span>EXPENSES</span><b>NO ♥</b></div>
      <div className="dispatch-pan"><CookingPot size={76} strokeWidth={2.5} /><b>BONK!</b></div>
      <div className="recruit-printer">
        <div className="printer-tray"><i /><i /><i /></div>
        <div className="printer-roof"><span>DO NOT SUMMON ON</span></div>
        <div className="printer-body"><div className="printer-label">GD–404 <span>●</span></div><div className="printer-face"><i /><b /><i /></div><div className="printer-screen">{phase === "waiting" ? "DIALING…" : phase === "feeding" ? "READING VIBES" : phase === "jammed" ? "PAPER JAM :c" : phase === "dispatch" ? `${tier} DETECTED!` : "I QUIT."}</div><div className="printer-slot" /><span className="printer-sticker">WARRANTY<br />VOID :D</span></div>
        <div className="printer-feet"><Footprints /><Footprints /></div>
      </div>
      <div className="dispatch-parcel"><div className="parcel-seal"><Stamp /></div><span>{showTier ? tier : "?"}</span><small>THIS SIDE MAYBE UP ↑</small></div>
      {best && <div className="dispatch-passenger"><Chibi id={best.id} /><span>{tier === "R" ? "sorry I’m late" : tier === "SR" ? "ow." : tier === "SSR" ? "where’s my dressing room" : "I WAS TOLD THERE’D BE SNACKS"}</span></div>}
      <div className="dispatch-punchline">{showTier ? gag.stamp : ""}</div>
      {Array.from({ length: 12 }, (_, i) => <i className="dispatch-debris" key={i} style={{ "--i": i } as CSSProperties}>{i % 3 === 0 ? "✦" : i % 3 === 1 ? "▰" : "＋"}</i>)}
    </div>
    <div className="dispatch-caption" role="status" aria-live="polite" aria-atomic="true"><span>{showTier ? gag.delivery : phase === "waiting" ? "CONNECTING TO THE COUNCIL" : "PLEASE DO NOT FEED THE MACHINE"}</span><h2>{title}</h2><p>{phase === "waiting" ? "Saving your recruitment. The printer is not in charge of the odds." : phase === "jammed" ? "Ninette: “That is NOT in the maintenance manual.”" : showTier ? gag.aside : `${pulls?.length === 10 ? "Ten recruits" : "One recruit"}. One deeply underqualified appliance.`}</p></div>
    <footer className="dispatch-footer"><span><Wrench size={14} />{pulls ? "Results saved. Chaos is cosmetic." : "Waiting for saved results…"}</span><button className="dispatch-skip" disabled={!pulls} onClick={onComplete}>Skip animation <ChevronRight size={16} /></button></footer>
  </div>;
}

export function RecruitmentDialog({ children, revealing, onEscape, returnFocus }: { children: ReactNode; revealing: boolean; onEscape: () => void; returnFocus: RefObject<HTMLElement | null> }) {
  const root = useRef<HTMLDivElement>(null);
  const [portal] = useState(() => document.querySelector(".game-frame") ?? document.body);
  useEffect(() => {
    const previous = returnFocus.current ?? document.activeElement as HTMLElement | null;
    root.current?.focus();
    return () => { if (previous?.isConnected) previous.focus(); };
  }, [returnFocus]);
  useEffect(() => {
    if (!root.current?.contains(document.activeElement)) root.current?.focus();
  }, [revealing]);
  return createPortal(<div ref={root} tabIndex={-1} className={`reveal-overlay ${revealing ? "summoning" : "revealed"}`} role="dialog" aria-modal="true" aria-label="Recruitment results" onKeyDown={event => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onEscape(); }
    if (event.key !== "Tab") return;
    const controls = [...(root.current?.querySelectorAll<HTMLElement>('button:not(:disabled), [href], [tabindex="0"]') ?? [])].filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden");
    const first = controls[0], last = controls.at(-1);
    if (!first) { event.preventDefault(); return; }
    if (event.shiftKey && (document.activeElement === first || document.activeElement === root.current)) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && (document.activeElement === last || document.activeElement === root.current)) { event.preventDefault(); first.focus(); }
  }}>{children}</div>, portal);
}

export function RecruitmentReceipt({ pulls }: { pulls: PullResult[] }) {
  const best = highestRecruit(pulls);
  if (!best) return null;
  const gag = recruitmentGags[best.rarity];
  return <div className="recruit-receipt" style={{ "--delivery-color": gag.color } as CSSProperties}><Stamp size={19} /><span>{gag.stamp}<small>{pulls.length} {pulls.length === 1 ? "recruit" : "recruits"} delivered · {characterById(best.id).name} {best.duplicate ? "came back for the snacks" : "has entered the group chat"}</small></span><ArrowRight size={18} /></div>;
}
