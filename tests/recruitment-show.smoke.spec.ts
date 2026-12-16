import { test, expect, type Page } from "@playwright/test";
import { returningPlayerState } from "./fixtures/returning-player";
import { applySavedGameAction } from "../src/lib/battle-session";
import { recruitmentGags, RECRUIT_SHOW } from "../src/lib/recruit-show";
import { type Rarity, type PullResult } from "../src/lib/game-data";
const base = process.env.TEST_BASE_URL || "http://localhost:3000";
const rolls: Record<Rarity, number> = { R: .9, SR: .12, SSR: .02, UR: .0001 };

async function boot(page: Page, tier: Rarity, opts: { delay?: boolean; fail?: boolean; reduced?: boolean } = {}) {
  await page.clock.install({ time: new Date("2026-10-13T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-10-13T00:00:01Z"));
  if (opts.reduced) await page.addInitScript(() => localStorage.setItem("gd-motion", "true"));
  let state = returningPlayerState(), requests = 0;
  let results: PullResult[] = [];
  let release: (() => void) | undefined;
  const gate = opts.delay ? new Promise<void>(resolve => { release = resolve; }) : Promise.resolve();
  const player = { id: "printer-player", name: "President", guest: true, email: null };
  await page.route("**/api/**", async route => {
    if (!route.request().url().includes("/api/game")) return route.fulfill({ json: { active: false, googleEnabled: false } });
    const input = route.request().postDataJSON();
    if (input?.action === "pull") {
      requests++;
      await gate;
      if (opts.fail) return route.fulfill({ status: 503, json: { error: "The council is offline. Retry your recruitment." } });
      const result = applySavedGameAction(state, input, () => rolls[tier], () => { throw new Error("Recruitment must not start a battle"); });
      state = result.state; results = "pulls" in result ? result.pulls! : [];
      return route.fulfill({ json: { ...result, player } });
    }
    return route.fulfill({ json: { state, player } });
  });
  await page.goto(`${base}/?signedIn=1`);
  await expect(page.getByText("SERVER · READY", { exact: true })).toBeVisible();
  await page.clock.runFor(12000);
  await expect(page.locator(".home-menu")).toBeVisible();
  await page.locator(".recruit-tile").click();
  await expect(page.locator(".pull-button.single")).toBeVisible();
  return { state: () => state, requests: () => requests, results: () => results, release: () => release?.() };
}

for (const width of [1366, 390]) for (const tier of ["R", "SR", "SSR", "UR"] as const) {
  test(`${tier} has an honest goofy delivery and saved results at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 768 });
    const errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
    const save = await boot(page, tier);
    const ten = tier === "UR";
    await page.locator(ten ? ".pull-button.ten" : ".pull-button.single").click();
    await expect(page.locator('.recruitment-show[data-phase="feeding"]')).toBeVisible();
    await expect(page.locator(".recruitment-show")).not.toHaveAttribute("data-tier");
    await page.clock.runFor(RECRUIT_SHOW.jam);
    await expect(page.locator('.recruitment-show[data-phase="jammed"]')).toBeVisible();
    await expect(page.locator(".dispatch-caption")).toContainText("hitting it with a pan");
    await page.screenshot({ animations: "disabled", path: `.cache/printer-jam-${width}-${tier}.png` });
    await page.clock.runFor(RECRUIT_SHOW.dispatch - RECRUIT_SHOW.jam + 400);
    await expect(page.locator(".recruitment-show")).toHaveAttribute("data-tier", tier);
    await expect(page.locator(".dispatch-caption")).toContainText(recruitmentGags[tier].headline);
    await page.screenshot({ animations: "disabled", path: `.cache/printer-dispatch-${width}-${tier}.png` });
    await page.clock.runFor(RECRUIT_SHOW.arrival - RECRUIT_SHOW.dispatch);
    await expect(page.locator('.recruitment-show[data-phase="arrival"]')).toBeVisible();
    await expect(page.locator(".dispatch-passenger .chibi")).toBeVisible();
    await page.screenshot({ animations: "disabled", path: `.cache/printer-arrival-${width}-${tier}.png` });
    await page.clock.runFor(RECRUIT_SHOW.end - RECRUIT_SHOW.arrival);
    await expect(page.locator(".recruit-results")).toBeVisible();
    await expect(page.locator(".pull-result")).toHaveCount(ten ? 10 : 1);
    await expect(page.locator(".recruit-receipt")).toContainText(recruitmentGags[tier].stamp);
    expect(save.results().every(p => p.rarity === tier)).toBe(true);
    expect(save.state().gems).toBe(12800 - (ten ? 1600 : 160));
    expect(save.requests()).toBe(1);
    for (const result of save.results()) expect(save.state().roster.some(c => c.id === result.id)).toBe(true);
    if (ten) {
      await expect(page.locator(".result-new.duplicate")).toHaveCount(9);
      expect(save.state().roster.find(c => c.id === save.results()[0].id)?.duplicates).toBe(9);
    }
    await page.clock.runFor(1800);
    await page.screenshot({ animations: "disabled", path: `.cache/printer-results-${width}-${tier}.png` });
    await page.getByRole("button", { name: "Back to banner" }).click();
    await expect(page.getByRole("dialog", { name: "Recruitment results" })).toHaveCount(0);
    await expect(page.locator(ten ? ".pull-button.ten" : ".pull-button.single")).toBeFocused();
    await page.goto(`${base}/?signedIn=1`);
    await expect(page.getByText("SERVER · READY", { exact: true })).toBeVisible();
    await page.clock.runFor(12000);
    await expect(page.locator(".home-menu")).toBeVisible();
    expect(save.requests()).toBe(1);
    expect(errors).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test("slow network waits for real saved results, skip never repulls, keyboard stays in the dialog", async ({ page }) => {
  const save = await boot(page, "SSR", { delay: true });
  await page.locator(".pull-button.single").click();
  await expect(page.locator('.recruitment-show[data-phase="waiting"]')).toBeVisible();
  const skip = page.getByRole("button", { name: "Skip animation" });
  await expect(skip).toBeDisabled();
  await page.clock.runFor(10000);
  await expect(page.locator('.recruitment-show[data-phase="waiting"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Recruitment results" })).toBeVisible();
  expect(save.requests()).toBe(1);
  expect(save.state().gems).toBe(12800);
  save.release();
  await expect(skip).toBeEnabled();
  await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".recruit-results")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Back to banner" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: /Recruit again/ })).toBeFocused();
  await page.getByRole("button", { name: /Recruit again/ }).click();
  await expect(page.locator('.recruitment-show[data-phase="feeding"]')).toBeVisible();
  await page.getByRole("button", { name: "Skip animation" }).click();
  await expect(page.locator(".pull-result")).toHaveCount(1);
  await expect(page.locator(".result-chaos-stamp")).toContainText("YOU AGAIN?!");
  expect(save.requests()).toBe(2);
  expect(save.state().gems).toBe(12480);
  await page.clock.runFor(10000);
  await expect(page.locator(".recruit-results")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".pull-button.single")).toBeFocused();
});

for (const preference of ["game", "system"]) test(`${preference} reduced motion shows results without the slapstick delay`, async ({ page }) => {
  if (preference === "system") await page.emulateMedia({ reducedMotion: "reduce" });
  const save = await boot(page, "UR", { reduced: preference === "game" });
  await page.locator(".pull-button.ten").click();
  await expect(page.locator(".recruit-results")).toBeVisible();
  await expect(page.locator(".recruitment-show")).toHaveCount(0);
  const animations = await page.locator(".pull-result").evaluateAll(cards => cards.map(card => getComputedStyle(card).animationName));
  expect(animations.every(a => a === "none")).toBe(true);
  expect(save.requests()).toBe(1);
});

test("failed recruitment closes the machine without inventing results or spending gems", async ({ page }) => {
  const save = await boot(page, "R", { fail: true });
  await page.locator(".pull-button.single").click();
  await expect(page.locator(".toast.error")).toContainText("council is offline");
  await expect(page.getByRole("dialog", { name: "Recruitment results" })).toHaveCount(0);
  await expect(page.locator(".pull-result")).toHaveCount(0);
  expect(save.state().gems).toBe(12800);
  expect(save.requests()).toBe(1);
});

test("short landscape keeps skip, captions, and results reachable", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await boot(page, "UR");
  await page.locator(".pull-button.ten").click();
  await expect(page.locator('.recruitment-show[data-phase="feeding"]')).toBeVisible();
  await page.clock.runFor(3750);
  await expect(page.getByRole("button", { name: "Skip animation" })).toBeInViewport();
  await expect(page.locator(".dispatch-caption")).toBeInViewport();
  await page.screenshot({ animations: "disabled", path: ".cache/printer-landscape.png" });
  await page.getByRole("button", { name: "Skip animation" }).click();
  await expect(page.locator(".pull-result")).toHaveCount(10);
  await page.getByRole("button", { name: "Back to banner" }).click();
  await expect(page.locator(".pull-button.ten")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(844);
});
