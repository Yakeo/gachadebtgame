import { test, expect, type Page } from "@playwright/test";
import { initialState } from "../src/lib/game-data";
import { applySavedGameAction, BATTLE_VERSION } from "../src/lib/battle-session";
const base = process.env.TEST_BASE_URL || "http://localhost:3000";

async function assertSpotlightGeometry(page: Page, control?: string) {
  await page.clock.runFor(150);
  await expect.poll(async () => page.locator(".tutorial-spotlight").evaluate((root, selector) => {
    const card = root.querySelector("aside")!.getBoundingClientRect(), bounds = root.getBoundingClientRect();
    const holes = [...root.querySelectorAll("[data-focus-hole]")].map(el => el.getBoundingClientRect());
    const within = card.left >= bounds.left && card.top >= bounds.top && card.right <= bounds.right + 1 && card.bottom <= bounds.bottom + 1;
    const clear = holes.every(hole => Math.max(0, Math.min(hole.right, card.right) - Math.max(hole.left, card.left)) * Math.max(0, Math.min(hole.bottom, card.bottom) - Math.max(hole.top, card.top)) < 2);
    const button = selector ? root.parentElement!.querySelector(selector)?.getBoundingClientRect() : null;
    const aligned = !button || holes.some(hole => hole.left <= Math.max(button.left, bounds.left + 2) + 1 && hole.right >= Math.min(button.right, bounds.right - 2) - 1 && hole.top <= Math.max(button.top, bounds.top + 2) + 1 && hole.bottom >= Math.min(button.bottom, bounds.bottom - 2) - 1);
    return within && clear && aligned && holes.length > 0;
  }, control)).toBe(true);
}

for (const [width, height] of [[390,844], [1440,900], [1920,1080], [844,390]]) {
  test(`spotlight aligns with real controls at ${width}×${height}, remains optional and keyboard usable`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.clock.install();
    await page.addInitScript(() => localStorage.setItem("gd-motion", "true"));
    const state = applySavedGameAction(initialState(), { action: "startBattle", id: "1-1" }, () => .8, () => ({ id: "field-focus", seed: 123456789, version: BATTLE_VERSION })).state;
    let actRequests = 0;
    await page.route("**/api/**", async route => {
      if (!route.request().url().includes("/api/game")) return route.fulfill({ json: { active: false, googleEnabled: false } });
      if (route.request().postDataJSON()?.action === "act") actRequests++;
      return route.fulfill({ json: { state, player: { id: "field-player", name: "President", guest: true, email: null } } });
    });
    await page.goto(`${base}/?signedIn=1`);
    await expect(page.getByText("SERVER · READY", { exact: true })).toBeVisible();
    await page.clock.runFor(12000);
    await expect(page.locator(".battle-command-panel")).toBeVisible();
    await page.clock.runFor(2000);
    await expect(page.locator('[data-guide-step="target"]')).toBeVisible();
    await assertSpotlightGeometry(page);
    await page.locator(".enemy-unit").last().focus();
    await page.keyboard.press("Enter");
    await expect(page.locator('[data-guide-step="inspect-attack"]')).toBeVisible();
    await assertSpotlightGeometry(page, ".inspect-command.attack");
    await page.keyboard.press("1");
    await expect(page.locator('[data-guide-step="confirm-attack"]')).toBeVisible();
    await assertSpotlightGeometry(page, ".activate-command");
    const through = await page.locator(".activate-command").evaluate(button => {
      const rect = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
    });
    expect(through, "the dimmer must not intercept the real confirmation button").toBe(true);
    await page.screenshot({ path: `.cache/field-guide-confirm-${width}.png` });
    // Keyboard inspection can change the selected command; the guide must
    // follow the actual button and never tell a 35-energy operator to spend 100.
    await page.keyboard.press("4");
    await expect(page.locator('[data-guide-step="energy-ultimate"]')).toBeVisible();
    await expect(page.getByRole("button", { name: "Activate ultimate", exact: true })).toBeDisabled();
    await expect(page.locator(".tutorial-field-note")).toContainText("65 more energy");
    await assertSpotlightGeometry(page, ".activate-command");
    expect(actRequests).toBe(0);
    expect(state.energy).toBe(112);
    if (width === 1920) {
      await page.setViewportSize({ width: 1200, height: 800 });
      await assertSpotlightGeometry(page, ".activate-command");
      await page.setViewportSize({ width: 1920, height: 1080 });
      await assertSpotlightGeometry(page, ".activate-command");
    }
    await page.getByRole("button", { name: "Hide guidance", exact: true }).click();
    await expect(page.locator(".tutorial-spotlight")).toHaveCount(0);
    await page.goto(`${base}/?signedIn=1`);
    await expect(page.getByText("SERVER · READY", { exact: true })).toBeVisible();
    await page.clock.runFor(12000);
    await expect(page.locator(".battle-command-panel")).toBeVisible();
    await page.clock.runFor(2000);
    await expect(page.locator(".tutorial-spotlight")).toHaveCount(0);
    await page.getByRole("button", { name: "Pause battle", exact: true }).click();
    await page.getByRole("button", { name: "Show field guidance", exact: true }).click();
    await expect(page.locator('[data-guide-step="inspect-attack"]')).toBeVisible();
    await assertSpotlightGeometry(page, ".inspect-command.attack");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect(actRequests).toBe(0);
  });
}
