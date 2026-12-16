import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { characters } from "../src/lib/game-data";
import { attackEffects, attackEffectOf, attackImpactCue, type AttackEffectId } from "../src/lib/attack-effects";
import { AttackImpact } from "../src/components/attack-impact";
import { CONTACT_MS, IMPACT_BEAT_MS } from "../src/components/combat-stage";
const css = readFileSync("src/app/combat.css", "utf8");
const stage = readFileSync("src/components/combat-stage.tsx", "utf8");

test("every recruit has a different kit-specific punchline and real impact art", () => {
  assert.deepEqual(Object.keys(attackEffects).sort(), characters.map(c => c.id).sort());
  assert.equal(new Set(Object.values(attackEffects).map(e => e.caption)).size, characters.length);
  const emblems = new Set<string>();
  for (const c of characters) {
    const effect = attackEffectOf(c.id)!;
    assert.ok(effect.caption.length < 24, `${c.id}'s joke must fit on a phone`);
    const html = renderToStaticMarkup(createElement(AttackImpact, { id: c.id as AttackEffectId, command: "attack" }));
    assert.match(html, /aria-hidden="true"/);
    assert.match(html, /<svg /);
    assert.match(html, /<path /);
    assert.ok(html.includes(`data-attack-effect="${c.id}"`));
    assert.ok(html.includes(`data-particle="${effect.particle}"`));
    assert.doesNotMatch(html, /<image|<script|Math.random/);
    emblems.add(html.slice(html.indexOf('class="impact-emblem"'), html.indexOf('class="impact-particle"')));
    assert.ok(css.includes(`[data-impact-motion=${effect.motion}]`) || effect.motion === "ripple");
  }
  assert.equal(emblems.size, characters.length, "not just different words over the same orb");
  assert.equal(attackEffectOf("future-recruit"), undefined);
  assert.equal(attackEffectOf("toString"), undefined);
});

test("basic, skill, and ultimate effects scale in detail without changing duration", () => {
  for (const [command, count] of [["attack", 3], ["skill", 5], ["ultimate", 7]] as const) {
    const html = renderToStaticMarkup(createElement(AttackImpact, { id: "penelope", command }));
    assert.equal((html.match(/class="impact-particle"/g) ?? []).length, count);
    assert.ok(html.includes(`data-impact-tier="${command}"`));
  }
  assert.doesNotMatch(renderToStaticMarkup(createElement(AttackImpact, { id: "hokusai", command: "ultimate", showCaption: false })), /impact-caption/, "AoE secondary victims need debris, not a wall of repeated captions");
  const duration = Number(css.match(/\.character-impact\{[^}]*animation:impact-envelope ([\d.]+)s/)![1]);
  assert.ok(duration * 1000 <= IMPACT_BEAT_MS, "finish before the enemies answer");
  assert.equal(CONTACT_MS, 440, "do not shorten choreography to fit the new effects");
  assert.match(css, /pointer-events:none;--impact-size/);
});

test("cue snapshots original actor and every actually damaged enemy, including lethal AoE hits", () => {
  const before = [{ id: "one", hp: 100 }, { id: "two", hp: 100 }, { id: "dead", hp: 0 }];
  const after = [{ id: "one", hp: 0 }, { id: "two", hp: 20 }, { id: "dead", hp: 0 }];
  assert.deepEqual(attackImpactCue("hokusai", "ultimate", before, after), { actor: "hokusai", command: "ultimate", targets: ["one", "two"] });
  assert.equal(attackImpactCue("lumi", "skill", before, before), null, "heals cannot decorate enemies");
  assert.equal(attackImpactCue("penelope", "guard", before, after), null);
  assert.equal(attackImpactCue("unknown", "attack", before, after), null);
  assert.equal(attackImpactCue("purp", "attack", before, [{ id: "new", hp: 10 }]), null);
  assert.equal(before[0].hp, 100, "presentation must not mutate battle data");
});

test("stage mounts effects on contact, only on enemy victims, with safe motion fallbacks", () => {
  assert.match(stage, /setAttackFx\(strike \? attackImpactCue\(active.id, cmd, battle.enemies, nextBattle.enemies\) : null\)/);
  assert.ok(stage.indexOf("setAttackFx(strike ?") > stage.indexOf("if (elapsed < CONTACT_MS)"));
  assert.match(stage, /impact && attackFx\?\.targets.includes\(enemy.id\) && <AttackImpact id=\{attackFx.actor\} command=\{attackFx.command\}/);
  assert.match(stage, /setAttackFx\(null\)/, "clear an old shot before a failed request or Guard");
  assert.match(stage, /"--hit-origin-y"/);
  assert.match(css, /\.reduce-motion \.character-impact,\.reduce-motion \.impact-caption\{animation:none!important\}/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{\.character-impact,\.impact-caption\{animation:none!important\}/);
  assert.match(css, /\.reduce-motion \.impact-particle,\.reduce-motion \.impact-rings,\.reduce-motion \.impact-emblem\{display:none\}/);
});
