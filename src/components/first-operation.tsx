"use client";
import { ArrowRight, BookOpen, Gift, ShieldCheck, Swords, UsersRound } from "lucide-react";
import { useGame } from "./game-context";
import { Avatar, Credit, Gem, Modal } from "./ui";
import { stages } from "@/lib/campaign";
import { STARTER_GEMS, WELCOME_MISSION } from "@/lib/game-data";

export function FirstOperationBrief({ onBegin, onSkip }: { onBegin: () => void; onSkip: () => void }) {
  const { busy } = useGame();
  return <section className="first-operation" aria-labelledby="first-operation-title">
    <div className="first-operation-copy">
      <span className="eyebrow">WELCOME TO THE COUNCIL / FIRST-TIME ORIENTATION</span>
      <div className="tutorial-speaker"><Avatar id="ninette" /><span>NINETTE · YOUR FIELD GUIDE</span></div>
      <h1 id="first-operation-title">President?<br /><em>We need you in 1-1.</em></h1>
      <p>The treasury is empty. Slimes are eating the ledger. Excellent first day, really. Let’s learn the ropes together in <strong>Operation 1-1: {stages[0].title}</strong>.</p>
      <ol className="tutorial-itinerary">
        <li><BookOpen size={22} /><div><strong>Meet your council</strong><span>Read the opening scene. Tap the dialogue to advance; choices shape later conversations.</span></div></li>
        <li><Swords size={22} /><div><strong>Lead your first battle</strong><span>Your starter squad is ready. We’ll explain targeting, attacks, skills, guard and ultimates as you play.</span></div></li>
        <li><Gift size={22} /><div><strong>Bring home your first rewards</strong><span>Clear 1-1 and finish its story to save 200 gems and 2,900 credits. Then choose your free UR.</span></div></li>
      </ol>
      <button className="primary-button" disabled={busy} onClick={onBegin}>Start tutorial · 1-1 <ArrowRight size={19} /></button>
      <button className="tutorial-skip" disabled={busy} onClick={onSkip}>I know the basics — explore instead</button>
      <small className="tutorial-save-note"><ShieldCheck size={15} />Real campaign progress. No practice rewards to lose, no pulls spent.</small>
    </div>
    <div className="first-operation-art" aria-hidden="true"><img src="/images/keyart-ninette.jpg" alt="" /><span>YOUR FIRST ORDER<br /><b>SAVE THE COUNCIL.</b></span></div>
  </section>;
}

export function FirstOperationDebrief({ onContinue }: { onContinue: (destination: "starter" | "home") => void }) {
  const { state, busy, player } = useGame();
  return <Modal title="You’re officially the president." eyebrow="ORIENTATION / FIRST OPERATION SAVED" onClose={() => { if (!busy) onContinue("home"); }}>
    <div className="tutorial-debrief">
      <p>1-1 is cleared, your rewards are saved, and <strong>1-2 is unlocked</strong>. The council is yours from here.</p>
      <div className="tutorial-payout"><span><Gem size={20} />200 gems</span><span><Credit size={20} />2,900 credits</span><small>Already included in your balance · not a second claim</small></div>
      <ol className="tutorial-itinerary">
        <li><Gift size={22} /><div><strong>Choose your free UR</strong><span>Pick a guaranteed character. No gems, pity or randomness involved.</span></div></li>
        <li><UsersRound size={22} /><div><strong>Recruit, then equip your squad</strong><span>You started with {STARTER_GEMS.toLocaleString()} gems ({STARTER_GEMS / 160} pulls). Recruit finds allies; Characters lets you upgrade and equip them.</span></div></li>
        <li><ShieldCheck size={22} /><div><strong>Collect missions and keep going</strong><span>Missions has your first-clear reward and a free {WELCOME_MISSION.gems.toLocaleString()}-gem welcome gift. Return to Campaign for 1-2.{player?.guest ? " Open your profile and create an account to keep this guest progress across devices." : " Your account keeps your progress across devices."}</span></div></li>
      </ol>
      <p className="tutorial-save-note">Battle turns stay on this device until results are saved. Finish each after-battle story before switching devices.</p>
      {!state.starterUrClaimed && <button className="primary-button full-width" disabled={busy} onClick={() => onContinue("starter")}>Choose my free UR <Gift size={18} /></button>}
      <button className="secondary-button full-width" disabled={busy} onClick={() => onContinue("home")}>Explore the council <ArrowRight size={18} /></button>
    </div>
  </Modal>;
}
