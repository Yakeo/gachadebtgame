import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { characters } from "../src/lib/game-data";
import { isRanged, projectileKindOf } from "../src/lib/attack-range";
import { characterProjectiles, signatureProjectileOf, type ProjectileIdentity } from "../src/lib/character-projectiles";
import { ProjectileArt } from "../src/components/projectile-art";

const css = readFileSync("src/app/combat.css", "utf8");
const stage = readFileSync("src/components/combat-stage.tsx", "utf8");

test("every ranged recruit, including retired recruits, has its own signature", () => {
  const ranged = characters.filter(c => isRanged(c.id));
  assert.deepEqual(Object.keys(characterProjectiles).sort(), ranged.map(c => c.id).sort());
  const labels = new Set<string>();
  const silhouettes = new Set<string>();
  for (const c of ranged) {
    const signature = signatureProjectileOf(c.id)!;
    assert.ok(signature, `${c.id} needs a signature projectile`);
    assert.equal(projectileKindOf(c.id), signature.kind, "the fallback must not maintain a second, drifting character map");
    assert.match(signature.accent, /^#[\da-f]{6}$/i);
    assert.ok(signature.lift <= 0 && signature.lift >= -40);
    const svg = renderToStaticMarkup(createElement(ProjectileArt, { id: c.id as ProjectileIdentity }));
    assert.match(svg, /viewBox="0 0 64 64"/);
    assert.match(svg, /aria-hidden="true"/);
    assert.match(svg, /<path /, `${c.id} needs actual artwork, not an emoji or text placeholder`);
    assert.doesNotMatch(svg, /<image|<text|href=|<script/);
    silhouettes.add(svg.slice(svg.indexOf("<g ")));
    labels.add(signature.label);
    assert.ok(css.includes(`@keyframes shot-prop-${signature.motion}`));
  }
  assert.equal(labels.size, ranged.length, "each character needs a distinct identity");
  assert.equal(silhouettes.size, ranged.length, "recolours of one orb are not unique silhouettes");
  for (const c of characters.filter(c => !isRanged(c.id))) assert.equal(signatureProjectileOf(c.id), undefined);
  assert.equal(signatureProjectileOf("future-unknown-recruit"), undefined);
  assert.equal(signatureProjectileOf("toString"), undefined);
});

test("firing CSS listens on the same unit that receives the firing class", () => {
  assert.match(stage, /const unit = arenaRef\.current\?\.querySelector<HTMLElement>\(`/);
  assert.match(stage, /unit\.classList\.add\("is-firing"\)/);
  assert.match(css, /\.combat-unit\.is-firing \.sprite-projectile\{animation:shot-volley/);
  assert.match(css, /\.combat-unit\.is-firing \.sprite-stage\.is-ranged::before/);
  assert.doesNotMatch(css, /\.sprite-stage[^\s{]*\.is-firing/,
    "is-firing belongs to combat-unit, not its child stage");
  assert.match(stage, /data-signature=\{signature \? id : undefined\}/);
  assert.match(stage, /data-motion=\{signature\?\.motion\}/);
  assert.match(css, /\.sprite-projectile\[data-signature\]::before,\.sprite-projectile\[data-signature\]::after\{content:none\}/,
    "signature art must replace the generic orb, not sit on top of it");
});

test("projectile spin and flutter do not move the measured world-space endpoint", () => {
  assert.match(stage, /"--shot-facing", shotX < 0 \? "-1" : "1"/);
  assert.match(stage, /Math\.atan2\(shotY, Math\.abs\(shotX\)\)/);
  assert.match(css, /\.signature-shot-body\{[^}]*left:-22px;top:-22px/);
  assert.match(css, /30%\{[^}]*var\(--shot-lift,0px\)/);
  for (const motion of new Set(Object.values(characterProjectiles).map(s => s.motion))) {
    const start = css.indexOf(`@keyframes shot-prop-${motion}{`);
    const next = css.indexOf("\n", start);
    const block = css.slice(start, next);
    assert.match(block, /42%,100%\{/, `${motion} must settle at impact`);
    assert.doesNotMatch(block, /translate|--shot-[xy]/, `${motion} cannot offset the contact point`);
  }
});
