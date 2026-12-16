import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { characterById, initialState, type Combatant } from "../src/lib/game-data";
import { combatGuideStep, freshGuideProgress, guideLessonAfter, parseGuideProgress } from "../src/lib/combat-guide";
const c = characterById("ynna");
const actor: Combatant = { id: c.id, name: c.name, hp: 100, maxHp: 100, energy: 35, attack: 100, defense: 30 };
const step = (lesson: number, inspected: "attack" | "skill" | "guard" | "ultimate" | null = null, energy = 35) => combatGuideStep({ lesson, targetChosen: true, hidden: false }, inspected, c, { ...actor, energy }, "Yelloom");

test("first interaction points to real targets, then inspection, then the actual confirmation", () => {
  const target = combatGuideStep(freshGuideProgress, null, c, actor, "Yelloom");
  assert.equal(target.id, "target");
  assert.deepEqual(target.selectors, [".enemy-unit:not(.defeated)"]);
  assert.equal(step(0).id, "inspect-attack");
  assert.match(step(0).text, /Blessed Smartphone/);
  const confirm = step(0, "attack");
  assert.equal(confirm.id, "confirm-attack");
  assert.ok(confirm.selectors.includes(".activate-command"));
  assert.ok(confirm.selectors.includes(".command-detail"));
  assert.match(confirm.text, /Yelloom/);
  assert.match(confirm.text, /not spent your turn/);
  // Players can choose another command; never describe Activate attack while
  // the actual button will activate Guard or a different skill.
  assert.equal(step(0, "guard").id, "confirm-guard");
  assert.match(step(0, "guard").text, /Target: Self/);
});

test("energy guidance uses this operator's real balance and cannot demand an unavailable ultimate", () => {
  assert.equal(step(1, null, 0).id, "charge-skill");
  assert.deepEqual(step(1, null, 0).selectors, [".inspect-command.attack", ".ally-unit.current .model-vitals"]);
  assert.equal(step(1, "skill", 20).id, "confirm-skill");
  assert.equal(step(1, "skill", 19).id, "energy-skill");
  assert.match(step(3, null, 35).text, /35\/100/);
  assert.match(step(3, null, 35).text, /don’t need to wait/);
  const unavailable = step(3, "ultimate", 35);
  assert.equal(unavailable.id, "energy-ultimate");
  assert.match(unavailable.title, /65 more energy/);
  assert.equal(unavailable.acknowledge, true, "let players acknowledge and continue rather than wait for 100");
  assert.equal(step(3, "ultimate", 100).id, "confirm-ultimate");
  assert.match(step(3, "ultimate", 100).text, /All-In: Ten Pull!/);
  assert.match(step(2).text, /65%/);
});

test("lessons follow actual commands, without arbitrary next-tip buttons or forced turns", () => {
  assert.equal(guideLessonAfter(0, "attack"), 1);
  assert.equal(guideLessonAfter(1, "attack"), 1);
  assert.equal(guideLessonAfter(1, "skill"), 2);
  assert.equal(guideLessonAfter(2, "guard"), 3);
  assert.equal(guideLessonAfter(3, "ultimate"), 4);
  assert.equal(guideLessonAfter(4, "attack"), 4);
  assert.equal(step(4).id, "initiative");
  assert.equal(step(4).acknowledge, true);
  const state = initialState(), before = structuredClone(state);
  for (let lesson = 0; lesson <= 4; lesson++) step(lesson);
  assert.deepEqual(state, before, "guidance is not a battle action or reward claim");
});

test("only validated per-battle presentation progress is resumed", () => {
  const progress = { lesson: 2, targetChosen: true, hidden: true };
  assert.deepEqual(parseGuideProgress(JSON.stringify(progress)), progress);
  for (const raw of [null, "oops", "{}", "[]", '{"lesson":99,"targetChosen":true,"hidden":false}', '{"lesson":1,"targetChosen":"yes","hidden":false}']) {
    assert.deepEqual(parseGuideProgress(raw), freshGuideProgress);
  }
});

test("new saves enter story without a tutorial landing screen or a premature energy charge", () => {
  const views = readFileSync("src/components/game-views.tsx", "utf8");
  assert.match(views, /state.battle \? "battle" : needsFirstOperation\(state\) \? "pre" : "map"/);
  assert.doesNotMatch(views, /FirstOperationBrief|phase === "orientation"/);
  assert.match(views, /if \(squadConfirmed\) void start\(\)/);
  assert.match(views, /setBriefingRead\(true\); setPhase\("squad"\)/);
  assert.match(views, /onSkipGuidance=\{phase === "pre" && needsFirstOperation\(state\)/);
  const stage = readFileSync("src/components/combat-stage.tsx", "utf8");
  assert.match(stage, /!auto && !busy && !beat && !openingRoll/);
  assert.match(stage, /!Object.values\(poses\).includes\("enter"\)/);
  assert.match(stage, /!paused && !log && !exitMenu && battle.status === "active" && <TutorialSpotlight/);
  assert.match(stage, /battle.session\?\.id \?\? battle.stageId/);
  assert.match(stage, /sessionStorage.setItem\(guideKey/);
  const overlay = readFileSync("src/components/tutorial-spotlight.tsx", "utf8");
  assert.match(overlay, /maskUnits="userSpaceOnUse"/);
  assert.match(overlay, /bounds.width \/ width/);
  assert.match(overlay, /ResizeObserver/);
  assert.match(overlay, /aria-describedby/);
  const css = readFileSync("src/app/tutorial.css", "utf8");
  assert.match(css, /\.tutorial-spotlight\{[^}]*pointer-events:none/);
  assert.match(css, /\.tutorial-field-note\{[^}]*pointer-events:auto/);
});
