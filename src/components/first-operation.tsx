"use client";
import { ArrowRight, Gift, ShieldCheck, UsersRound } from "lucide-react";
import { useGame } from "./game-context";
import { Credit, Gem, Modal } from "./ui";
import { STARTER_GEMS, WELCOME_MISSION } from "@/lib/game-data";

export function FirstOperationDebrief({ onContinue }: { onContinue: (destination: "starter" | "home") => void }) {
  const { state, busy, player } = useGame();
  return <Modal title="You’re officially the president." eyebrow="COUNCIL REPORT / OPERATION 1-1" onClose={() => { if (!busy) onContinue("home"); }}>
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
