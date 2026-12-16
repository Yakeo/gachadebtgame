import { test, expect, type Page } from "@playwright/test";
import { returningPlayerState } from "./fixtures/returning-player";
import { initialState, type GameState } from "../src/lib/game-data";
import { stages } from "../src/lib/campaign";
import { applySavedGameAction, BATTLE_VERSION } from "../src/lib/battle-session";
const base = process.env.TEST_BASE_URL || "http://localhost:3000";
async function boot(page: Page, options: { poor?: boolean; chapterTwo?: boolean; fail?: boolean } = {}) {
  await page.clock.install();
  await page.addInitScript(() => localStorage.setItem("gd-motion", "true"));
  let state: GameState = returningPlayerState(), starts = 0, requests = 0;
  state.roster.push({ id: "penelope", level: 17, potential: 0, duplicates: 0 });
  if (options.poor) { state.energy = 0; state.energyAt = Date.now(); }
  if (options.chapterTwo) state.cleared = stages.slice(0, 5).map(s => s.id);
  let fail = options.fail;
  const player = { id: "deployment-player", name: "President", guest: true, email: null };
  await page.route("**/api/**", async route => {
    if (!route.request().url().includes("/api/game")) return route.fulfill({ json: { active: false, googleEnabled: false } });
    const input = route.request().postDataJSON();
    if (input?.action && input.action !== "init") {
      requests++;
      if (input.action === "startBattle" && fail) { fail = false; return route.fulfill({ status: 503, json: { error: "Deployment interrupted. Retry to confirm your squad." } }); }
      try {
        const result = applySavedGameAction(state, input, () => .8, () => ({ id: `deployment-${++starts}`, version: BATTLE_VERSION, seed: 123456789 }));
        state = result.state;
        return route.fulfill({ json: { ...result, player } });
      } catch (error) { return route.fulfill({ status: 400, json: { error: (error as Error).message } }); }
    }
    return route.fulfill({ json: { state, player } });
  });
  await page.goto(`${base}/?signedIn=1`);
  await expect(page.getByText("SERVER · READY", { exact: true })).toBeVisible();
  await page.clock.runFor(12000);
  await page.locator(".campaign-tile").click();
  await expect(page.locator(".operation-button")).toBeVisible();
  return { state: () => state, starts: () => starts, requests: () => requests };
}
async function assertFooter(page: Page) {
  await expect(page.locator(".deployment-confirm")).toBeInViewport();
  expect(await page.locator(".deployment-confirm").evaluate(el => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  })).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(await page.evaluate(() => innerWidth));
}
for (const [width, height] of [[1366,768], [390,844], [844,390], [320,568], [1920,1080]]) test(`review, edit, cancel, deploy and recover the exact campaign squad at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  const errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
  const save = await boot(page, { fail: width === 1366 });
  await page.locator(".operation-button").click();
  await expect(page.getByRole("heading", { name: "Who’s coming with you?" })).toBeVisible();
  await expect(page.locator(".deployment-slot.is-filled")).toHaveCount(3);
  await page.getByRole("button", { name: "Assign Penelope", exact: true }).click();
  await expect(page.getByRole("button", { name: "Select slot 1: Penelope", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Select slot 4: empty", exact: true }).click();
  await page.getByRole("button", { name: "Assign Ynna", exact: true }).click();
  await expect(page.locator(".deployment-slot.is-filled")).toHaveCount(4);
  await page.getByRole("button", { name: "Assign Ninette", exact: true }).click();
  await expect(page.getByRole("button", { name: "Select slot 4: Ninette", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Remove Edgelord69 from squad", exact: true }).click();
  await page.getByRole("textbox", { name: "Find a recruit", exact: true }).fill("not a recruit");
  await expect(page.locator(".deployment-no-results")).toBeVisible();
  await page.getByRole("textbox", { name: "Find a recruit", exact: true }).fill("");
  expect(save.state().squad).toEqual(initialState().squad);
  expect(save.state().energy).toBe(120);
  expect(save.requests()).toBe(0);
  await assertFooter(page);
  await page.getByRole("button", { name: "Back to map", exact: true }).click();
  await page.locator(".operation-button").click();
  await expect(page.getByRole("button", { name: "Select slot 1: Ynna", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Assign Penelope", exact: true }).click();
  await page.locator(".deployment-scroll").evaluate(el => { el.scrollTop = 0; });
  await page.screenshot({ path: `.cache/deployment-${width}.png`, animations: "disabled" });
  await page.getByRole("button", { name: /Confirm squad & read story/ }).click();
  await expect(page.locator(".story-topbar")).toBeVisible();
  expect(save.starts()).toBe(0);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("button", { name: "Select slot 1: Penelope", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Confirm squad & read story/ }).click();
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  if (width === 1366) {
    await expect(page.locator(".toast.error")).toContainText("Deployment interrupted");
    expect(save.starts()).toBe(0);
    expect(save.state().energy).toBe(120);
    expect(save.state().squad).toEqual(initialState().squad);
    await page.getByRole("button", { name: "Skip", exact: true }).click();
  }
  await expect(page.locator(".battle-screen")).toBeVisible();
  await page.clock.runFor(14000);
  expect(save.starts()).toBe(1);
  expect(save.state().squad).toEqual(["penelope", "ninette", "edgelord"]);
  expect(save.state().battle!.allies.map(c => c.id)).toEqual(save.state().squad);
  expect(save.state().energy).toBe(112);
  await expect(page.locator(".ally-unit")).toHaveCount(3);
  await expect(page.locator(".deployment-screen")).toHaveCount(0);
  await page.goto(`${base}/?signedIn=1`);
  await expect(page.getByText("SERVER · READY", { exact: true })).toBeVisible();
  await page.clock.runFor(14000);
  await expect(page.locator(".battle-screen")).toBeVisible();
  await expect(page.locator(".deployment-screen")).toHaveCount(0);
  expect(save.starts()).toBe(1);
  expect(save.state().energy).toBe(112);
  expect(errors).toEqual([]);
});

test("empty squads and insufficient energy cannot advance", async ({ page }) => {
  const save = await boot(page, { poor: true });
  await page.locator(".operation-button").click();
  await expect(page.locator(".deployment-confirm")).toBeDisabled();
  await expect(page.locator(".deployment-footer")).toContainText("Not enough energy");
  for (const name of ["Ynna", "Ninette", "Edgelord69"]) await page.getByRole("button", { name: `Remove ${name} from squad`, exact: true }).click();
  await expect(page.locator(".deployment-footer")).toContainText("Choose at least one recruit");
  await expect(page.locator(".deployment-confirm")).toBeDisabled();
  expect(save.requests()).toBe(0);
  expect(save.state().energy).toBe(0);
});

test("a low-level saved squad can enter preparation and select stronger reserves for the next chapter", async ({ page }) => {
  const save = await boot(page, { chapterTwo: true });
  await expect(page.locator(".operation-button")).toBeEnabled();
  await page.locator(".operation-button").click();
  await expect(page.locator(".deployment-confirm")).toBeDisabled();
  await expect(page.locator(".deployment-footer")).toContainText("average LV. 7 required");
  for (const name of ["Ynna", "Ninette", "Edgelord69"]) await page.getByRole("button", { name: `Remove ${name} from squad`, exact: true }).click();
  await page.getByRole("button", { name: "Assign Penelope", exact: true }).click();
  await expect(page.locator(".deployment-confirm")).toBeEnabled();
  await expect(page.locator(".deployment-footer")).toContainText("average LV. 17.0");
  await page.locator(".deployment-confirm").click();
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.locator(".battle-screen")).toBeVisible();
  expect(save.state().battle!.stageId).toBe("2-1");
  expect(save.state().battle!.allies.map(c => c.id)).toEqual(["penelope"]);
  expect(save.state().energy).toBe(112);
});
