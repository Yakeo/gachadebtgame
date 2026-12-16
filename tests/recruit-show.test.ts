import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { highestRecruit, recruitmentGags, recruitShowPhase, RECRUIT_SHOW } from "../src/lib/recruit-show";
import { characters, RARITY_ORDER, type PullResult } from "../src/lib/game-data";

const results: PullResult[] = [...RARITY_ORDER].reverse().map(rarity => ({ id: characters.find(c => c.rarity === rarity)!.id, rarity, duplicate: false, guaranteed: false }));
test("delivery reads the saved highest rarity, independent of ordering, duplicates or guarantee", () => {
  assert.equal(highestRecruit([]), null);
  const before = structuredClone(results);
  for (let i = 1; i <= results.length; i++) {
    assert.equal(highestRecruit(results.slice(0, i)), results[i - 1]);
    assert.equal(highestRecruit(results.slice(0, i).reverse()), results[i - 1]);
  }
  assert.equal(highestRecruit([{ ...results[2], guaranteed: true }, { ...results[3], duplicate: true }])?.rarity, "UR");
  assert.deepEqual(results, before, "presentation never sorts/mutates saved rewards");
});
test("each rarity has its own delivery gag and UR remains the loudest tier", () => {
  for (const field of ["headline", "stamp", "delivery"] as const) {
    assert.equal(new Set(RARITY_ORDER.map(r => recruitmentGags[r][field])).size, 4);
  }
  assert.match(recruitmentGags.R.delivery, /ON FOOT/);
  assert.match(recruitmentGags.SR.delivery, /PAN/);
  assert.match(recruitmentGags.SSR.delivery, /PRINTER/);
  assert.match(recruitmentGags.UR.delivery, /CEILING/);
});
test("paperwork, jam, dispatch and arrival have distinct readable beats", () => {
  assert.equal(recruitShowPhase(0), "feeding");
  assert.equal(recruitShowPhase(RECRUIT_SHOW.jam - 1), "feeding");
  assert.equal(recruitShowPhase(RECRUIT_SHOW.jam), "jammed");
  assert.equal(recruitShowPhase(RECRUIT_SHOW.dispatch), "dispatch");
  assert.equal(recruitShowPhase(RECRUIT_SHOW.arrival), "arrival");
  assert.ok(RECRUIT_SHOW.end - RECRUIT_SHOW.arrival >= 1200);
  assert.ok(RECRUIT_SHOW.end < 6000, "the animation is a short skippable flourish, not a cutscene tax");
});
test("the show gates on saved results and honors both motion preferences", () => {
  const show = readFileSync("src/components/recruitment-show.tsx", "utf8");
  assert.match(show, /if \(!pulls\) return/);
  assert.match(show, /reducedMotion \|\| window.matchMedia/);
  assert.match(show, /timers.forEach\(clearTimeout\)/);
  assert.match(show, /disabled=\{!pulls\}/);
  assert.match(show, /Results saved. Chaos is cosmetic/);
  assert.doesNotMatch(show, /Math.random|action\("pull"/);
  const css = readFileSync("src/app/recruitment.css", "utf8");
  for (const rarity of RARITY_ORDER) assert.ok(css.includes(`[data-tier=${rarity}]`));
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(css, /\.reduce-motion/);
});
