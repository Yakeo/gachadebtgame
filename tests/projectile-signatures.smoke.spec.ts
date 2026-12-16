import { test, expect } from "@playwright/test";
import { characters } from "../src/lib/game-data";
import { characterProjectiles } from "../src/lib/character-projectiles";
import { returningPlayerState } from "./fixtures/returning-player";
import { applyGameAction } from "../src/lib/game-engine";
const base = process.env.TEST_BASE_URL || "http://localhost:3000";

for (const width of [1440, 390]) {
  test(`all signature shots render, fire, and contact the measured target at ${width}px`, async ({ page }) => {
    test.setTimeout(180000);
    await page.setViewportSize({ width, height: 900 });
    await page.clock.install();
    let state = returningPlayerState();
    await page.route("**/api/**", async route => {
      if (!route.request().url().includes("/api/game")) return route.fulfill({ json: { active: false, googleEnabled: false } });
      const input = route.request().postDataJSON();
      if (input?.action === "act") state = applyGameAction(state, input, () => .8).state;
      return route.fulfill({ json: { state, player: { id: "projectile-test", name: "President", guest: true, email: null } } });
    });
    for (const id of Object.keys(characterProjectiles)) {
      state = returningPlayerState();
      state.roster = [{ id, level: 5, potential: 0, duplicates: 0 }];
      state.squad = [id];
      state = applyGameAction(state, { action: "startBattle", id: "1-1" }, () => .8).state;
      state.battle!.allies[0].energy = 100;
      await page.goto(`${base}/?signedIn=1`);
      await expect(page.getByText("SERVER · READY", { exact: true })).toBeVisible();
      await page.clock.runFor(10000);
      const caster = page.locator(`.ally-unit[data-unit="${id}"]`);
      await expect(caster).toBeVisible();
      await expect(caster.locator(".pose-enter")).toHaveCount(0);
      const shot = caster.locator(".sprite-projectile");
      await expect(shot).toHaveAttribute("data-signature", id);
      await expect(shot.locator("svg")).toHaveAttribute("data-art", id);
      await expect(page.locator(".enemy-unit .sprite-projectile")).toHaveCount(0);
      // Also exercise hostile skills and ultimates, not only basic attacks.
      const command = id === "purp" ? "skill" : id === "hokusai" ? "ultimate" : "attack";
      await page.locator(`.inspect-command.${command}`).click();
      // Capture the target when the shot launches, AFTER anticipation.
      // Idle slime squash can change the art bounds during the wind-up.
      await shot.evaluate(el => {
        const unit = el.closest(".combat-unit")!;
        const observer = new MutationObserver(() => {
          if (!unit.classList.contains("is-firing")) return;
          const footing = document.querySelector<HTMLElement>(".enemy-unit.targeted .sprite-footing")!;
          const rect = footing.querySelector(".sprite-art")!.getBoundingClientRect(), style = footing.style;
          (el as HTMLElement).dataset.expectedX = String(rect.left + parseFloat(style.getPropertyValue("--body-center-x")) * rect.width / footing.offsetWidth);
          (el as HTMLElement).dataset.expectedY = String(rect.top + parseFloat(style.getPropertyValue("--body-center-y")) * rect.height / footing.offsetHeight);
          observer.disconnect();
        });
        observer.observe(unit, { attributes: true, attributeFilter: ["class"] });
      });
      await page.getByRole("button", { name: `Activate ${command}`, exact: true }).click();
      await expect(caster).toHaveClass(/is-firing/);
      await expect(caster).not.toHaveClass(/is-dashing/);
      const expectedPoint = await shot.evaluate(el => ({ x: Number((el as HTMLElement).dataset.expectedX), y: Number((el as HTMLElement).dataset.expectedY) }));
      const contact = await shot.evaluate(el => {
        const animation = el.getAnimations().find(a => (a as CSSAnimation).animationName === "shot-volley");
        if (!animation) throw new Error("The firing class did not start the actual CSS animation");
        animation.pause();
        animation.currentTime = 441; // 42% of the deliberately slow 1.05s volley
        el.querySelectorAll("*").forEach(child => child.getAnimations().forEach(a => { a.pause(); a.currentTime = 441; }));
        const style = getComputedStyle(el);
        const matrix = new DOMMatrixReadOnly(style.transform);
        const body = el.querySelector(".signature-shot-body")!.getBoundingClientRect();
        const unit = el.closest(".combat-unit") as HTMLElement;
        const world = el.getBoundingClientRect();
        return { worldX: world.x, worldY: world.y, x: matrix.e, y: matrix.f, expectedX: parseFloat(unit.style.getPropertyValue("--shot-x")), expectedY: parseFloat(unit.style.getPropertyValue("--shot-y")), opacity: +style.opacity, display: style.display, bodyWidth: body.width, genericArt: getComputedStyle(el, "::before").content };
      });
      expect(contact.x, id).toBeCloseTo(contact.expectedX, 1);
      expect(contact.y, id).toBeCloseTo(contact.expectedY, 1);
      expect(Math.abs(contact.worldX - expectedPoint.x), `${id} reaches the visible body, not its canvas`).toBeLessThan(2);
      expect(Math.abs(contact.worldY - expectedPoint.y), `${id} does not fly above short enemies`).toBeLessThan(2);
      expect(contact.opacity, id).toBe(1);
      expect(contact.display).not.toBe("none");
      expect(contact.bodyWidth).toBeGreaterThan(35);
      expect(contact.genericArt).toBe("none");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (["purp", "lumi", "pip", "kidjester", "hokusai"].includes(id)) {
        await page.screenshot({ path: `.cache/projectile-${id}-${width}.png` });
      }
    }
  });
}

test("healing and guard do not launch hostile props; both motion preferences hide shots", async ({ page }) => {
  let state = returningPlayerState();
  state.roster = [{ id: "lumi", level: 5, potential: 0, duplicates: 0 }]; state.squad = ["lumi"];
  state = applyGameAction(state, { action: "startBattle", id: "1-1" }, () => .8).state;
  await page.route("**/api/**", async route => {
    if (!route.request().url().includes("/api/game")) return route.fulfill({ json: { active: false, googleEnabled: false } });
    const input = route.request().postDataJSON();
    if (input?.action === "act") state = applyGameAction(state, input, () => .8).state;
    await route.fulfill({ json: { state, player: { id: "healer-test", name: "President", guest: true, email: null } } });
  });
  await page.goto(`${base}/?signedIn=1`);
  await expect(page.locator(".pose-enter")).toHaveCount(0);
  for (const command of ["skill", "guard"]) {
    await page.locator(`.inspect-command.${command}`).click();
    await page.getByRole("button", { name: `Activate ${command}`, exact: true }).click();
    await expect(page.locator(".is-firing")).toHaveCount(0);
    await expect(page.locator(".is-dashing")).toHaveCount(0);
    await expect(page.locator(".activate-command")).toBeEnabled({ timeout: 10000 });
  }
  const shot = page.locator(".ally-unit .sprite-projectile");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(shot).toHaveCSS("display", "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => document.documentElement.classList.add("reduce-motion"));
  await expect(shot).toHaveCSS("display", "none");
  expect(characters.find(c => c.id === "lumi")!.skillNote).toMatch(/restore/i);
});
