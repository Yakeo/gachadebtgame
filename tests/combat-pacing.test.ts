import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WINDUP_MS, CONTACT_MS, POSE_HOLD_MS, IMPACT_BEAT_MS, COUNTER_HOLD_MS, COUNTER_GAP_MS, RECOVERY_MS, AUTO_BREATHER_MS } from "../src/lib/combat-pacing";
const stage = readFileSync("src/components/combat-stage.tsx", "utf8");
const css = readFileSync("src/app/combat.css", "utf8");

test("immersion comes from separate readable beats, not desynchronised or shorter attacks", () => {
  assert.equal(CONTACT_MS, 440, "42% of the existing dash/volley still means contact");
  assert.ok(POSE_HOLD_MS >= 1200);
  assert.ok(WINDUP_MS >= 300 && WINDUP_MS <= 500);
  assert.ok(IMPACT_BEAT_MS >= 1400 && IMPACT_BEAT_MS <= 2000);
  assert.ok(COUNTER_HOLD_MS >= 1500, "a 1.2s pounce needs a landing/settle");
  assert.ok(COUNTER_GAP_MS >= 400);
  assert.ok(RECOVERY_MS >= 400);
  assert.ok(AUTO_BREATHER_MS >= 1000);
  const exchange = (enemies: number) => WINDUP_MS + CONTACT_MS + IMPACT_BEAT_MS + enemies * COUNTER_HOLD_MS + Math.max(0, enemies - 1) * COUNTER_GAP_MS + RECOVERY_MS;
  assert.ok(exchange(0) >= 2500, "unopposed/finishing blows should not instantly jump ahead");
  assert.ok(exchange(1) >= 4000 && exchange(1) <= 5000);
  assert.ok(exchange(2) >= 6000 && exchange(2) <= 7500);
});

test("wind-up completes before travel and local resolution start, with commands locked throughout", () => {
  const windup = stage.indexOf("setTimeout(resolve, WINDUP_MS)");
  assert.ok(windup > stage.indexOf("acting.current = true;"));
  assert.ok(windup > stage.indexOf("setBeat(true); // Lock"));
  assert.ok(windup < stage.indexOf('unit.classList.add("is-firing")'));
  assert.ok(windup < stage.indexOf('unit.classList.add("is-dashing")'));
  assert.ok(windup < stage.indexOf('await action("act"'));
  assert.match(stage, /if \(acting.current \|\| openingRoll \|\| busy \|\| beat \|\| paused \|\| log/);
  assert.match(stage, /await action\("act", \{ command: cmd, target \}, true, strike \? CONTACT_MS : 0\)/);
  const windupSeconds = Number(css.match(/animation:exchange-windup ([\d.]+)s/)![1]);
  assert.equal(windupSeconds * 1000, WINDUP_MS);
});

test("successive counters have a real idle gap and recovery cannot unlock early", () => {
  const start = stage.indexOf("for (let index = 0; index < enemyMoves.length;");
  const loop = stage.slice(start, stage.indexOf("  useEffect(() => {\n    if (!auto", start));
  assert.match(loop, /setTimeout\(resolve, COUNTER_HOLD_MS\)[\s\S]*if \(index < enemyMoves.length - 1\)/);
  assert.match(loop, /setExchangePhase\("counter-gap"\)[\s\S]*pose === "down" \? "down" : "idle"[\s\S]*setTimeout\(resolve, COUNTER_GAP_MS\)/);
  assert.match(loop, /setTimeout\(resolve, RECOVERY_MS\)[\s\S]*setExchangePhase\("idle"\);\s*acting.current = false;\s*setBeat\(false\)/);
  assert.match(stage, /\}, AUTO_BREATHER_MS\);/);
});

test("damage numbers and comic captions get reading time, with reduced motion intact", () => {
  const caption = Number(css.match(/animation:impact-stamp ([\d.]+)s/)![1]) * 1000;
  const envelope = Number(css.match(/animation:impact-envelope ([\d.]+)s/)![1]) * 1000;
  assert.ok(caption >= 1200 && caption <= IMPACT_BEAT_MS);
  assert.ok(envelope >= caption && envelope <= IMPACT_BEAT_MS);
  assert.match(css, /\.battle-screen \.floating-damage\{animation-duration:1.4s\}/);
  assert.match(css, /\.reduce-motion \.combat-unit.is-winding \.sprite-stage \.sprite-rig\{animation:none!important\}/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{\.combat-unit.is-winding \.sprite-stage \.sprite-rig\{animation:none!important\}/);
});
