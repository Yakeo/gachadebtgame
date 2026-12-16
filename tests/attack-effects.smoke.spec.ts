import { test, expect } from "@playwright/test";
import { returningPlayerState } from "./fixtures/returning-player";
import { applyGameAction } from "../src/lib/game-engine";
import { WINDUP_MS } from "../src/lib/combat-pacing";
import { attackEffects, type AttackEffectId, type ImpactCommand } from "../src/lib/attack-effects";
const base = process.env.TEST_BASE_URL || "http://localhost:3000";

for (const width of [1440, 390]) {
  test(`character impacts wait for damage, handle AoE/finishers, and never repeat on counters at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.install();
    let state = returningPlayerState(), actions = 0;
    await page.route("**/api/**", async route => {
      if (!route.request().url().includes("/api/game")) return route.fulfill({ json: { active: false, googleEnabled: false } });
      const input = route.request().postDataJSON();
      if (input?.action === "act") { actions++; state = applyGameAction(state, input, () => .8).state; }
      return route.fulfill({ json: { state, player: { id: "impact-test", name: "President", guest: true, email: null } } });
    });
    const cases: [AttackEffectId, ImpactCommand][] = [["penelope","attack"], ["ninette","attack"], ["purp","skill"], ["kidjester","ultimate"], ["hokusai","ultimate"], ["lumi","attack"], ["stapler","skill"], ["turnip","attack"]];
    for (const [id, command] of cases) {
      state = returningPlayerState();
      state.roster = [{ id, level: command === "ultimate" ? 40 : 5, potential: 0, duplicates: 0 }];
      state.squad = [id];
      state = applyGameAction(state, { action: "startBattle", id: "1-1" }, () => .8).state;
      state.battle!.allies[0].energy = 100;
      const before = structuredClone(state.battle!.enemies);
      await page.goto(`${base}/?signedIn=1`);
      await expect(page.getByText("SERVER · READY", { exact: true })).toBeVisible();
      await page.clock.runFor(12000);
      await expect(page.locator(".battle-command-panel")).toBeVisible();
      await page.clock.runFor(2000);
      await page.locator(`.inspect-command.${command}`).click();
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 10));
      const count = actions;
      await page.getByRole("button", { name: `Activate ${command}`, exact: true }).click();
      await page.clock.runFor(WINDUP_MS);
      await expect.poll(() => actions).toBe(count + 1);
      await page.clock.runFor(300);
      await expect(page.locator(".character-impact")).toHaveCount(0);
      await page.clock.runFor(200);
      const targets = state.battle!.enemies.filter(e => e.hp < before.find(old => old.id === e.id)!.hp);
      const effects = page.locator(".character-impact");
      await expect(effects).toHaveCount(targets.length);
      expect(targets.length).toBeGreaterThan(0);
      for (const enemy of targets) {
        const effect = page.locator(`[data-unit="${enemy.id}"] .character-impact`);
        await expect(effect).toHaveAttribute("data-attack-effect", id);
        await expect(effect).toHaveAttribute("data-impact-tier", command);
        if (enemy.id === targets[0].id) await expect(effect.locator(".impact-caption")).toHaveText(attackEffects[id].caption);
        else await expect(effect.locator(".impact-caption")).toHaveCount(0);
        await expect(effect).toHaveCSS("pointer-events", "none");
        if (enemy.hp === 0) await expect(page.locator(`[data-unit="${enemy.id}"]`)).toHaveCSS("opacity", "1");
      }
      await expect(page.locator(".ally-unit .character-impact")).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await effects.evaluateAll(nodes => nodes.forEach(el => el.getAnimations({ subtree: true }).forEach(animation => { animation.pause(); animation.currentTime = 220; })));
      await page.screenshot({ path: `.cache/impact-${id}-${width}.png` });
      await page.clock.runFor(1500);
      await expect(effects).toHaveCount(0);
    }
  });
}

test("heals and guard have no hostile punchline; reduced motion keeps only a static stamp", async ({ page }) => {
  await page.clock.install();
  let state = returningPlayerState();
  state.roster = [{ id: "lumi", level: 5, potential: 0, duplicates: 0 }]; state.squad = ["lumi"];
  state = applyGameAction(state, { action: "startBattle", id: "1-1" }, () => .8).state;
  await page.route("**/api/**", async route => {
    if (!route.request().url().includes("/api/game")) return route.fulfill({ json: { active: false, googleEnabled: false } });
    const input = route.request().postDataJSON();
    if (input?.action === "act") state = applyGameAction(state, input, () => .8).state;
    return route.fulfill({ json: { state, player: { id: "impact-heal", name: "President", guest: true, email: null } } });
  });
  await page.goto(`${base}/?signedIn=1`);
  await expect(page.getByText("SERVER · READY", { exact: true })).toBeVisible();
  await page.clock.runFor(12000);
  for (const command of ["skill", "guard"]) {
    await page.locator(`.inspect-command.${command}`).click();
    await page.getByRole("button", { name: `Activate ${command}`, exact: true }).click();
    await page.clock.runFor(WINDUP_MS + 500);
    await expect(page.locator(".character-impact")).toHaveCount(0);
    await page.clock.runFor(5000);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator(".inspect-command.attack").click();
  await page.getByRole("button", { name: "Activate attack", exact: true }).click();
  await page.clock.runFor(WINDUP_MS + 500);
  const effect = page.locator(".character-impact");
  await expect(effect).toHaveCount(1);
  await expect(effect).toHaveCSS("animation-name", "none");
  await expect(effect.locator(".impact-caption")).toHaveCSS("animation-name", "none");
  await expect(effect.locator(".impact-emblem")).toHaveCSS("display", "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => document.documentElement.classList.add("reduce-motion"));
  await expect(effect).toHaveCSS("animation-name", "none");
  await expect(effect.locator(".impact-emblem")).toHaveCSS("display", "none");
});
