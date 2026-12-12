import { test, expect, type Page } from "@playwright/test";
import { initialState, starterUrPool } from "../src/lib/game-data";
import { applySavedGameAction, BATTLE_VERSION } from "../src/lib/battle-session";
const base = process.env.TEST_BASE_URL || "http://localhost:3000";

async function mockSave(page: Page, legacy = false) {
  let state = initialState();
  if (legacy) delete state.tutorial;
  let starts = 0, acts = 0, failStart = true, failCompletion = true;
  const player = { id: "orientation-player", name: "President", guest: true, email: null };
  await page.addInitScript(() => localStorage.setItem("gd-motion", "true"));
  await page.route("**/api/**", async route => {
    if (!route.request().url().includes("/api/game")) return route.fulfill({ json: { active: false, ok: true, googleEnabled: false } });
    const input = route.request().postDataJSON();
    if (input?.action) {
      if (input.action === "startBattle" && failStart) {
        failStart = false;
        return route.fulfill({ status: 503, json: { error: "The auditors are reconnecting. Please try again." } });
      }
      if (input.action === "completeTutorial" && failCompletion) {
        failCompletion = false;
        return route.fulfill({ status: 503, json: { error: "Orientation could not be saved. Please try again." } });
      }
      try {
        const result = applySavedGameAction(state, input, () => .8, () => ({ id: `first-operation-${++starts}`, version: BATTLE_VERSION, seed: 123456789 }));
        state = result.state;
        if (input.action === "act") acts++;
        return route.fulfill({ json: { ...result, player } });
      } catch (error) { return route.fulfill({ status: 400, json: { error: (error as Error).message } }); }
    }
    return route.fulfill({ json: { player, state } });
  });
  return { state: () => state, starts: () => starts, acts: () => acts };
}

for (const [width, height] of [[1366, 768], [390, 844]]) {
  test(`first-run briefing → 1-1 → local lessons → paid debrief → free UR at ${width}px`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height });
    const errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
    const save = await mockSave(page);
    await page.goto(`${base}/?signedIn=1`);
    await expect(page.getByRole("heading", { name: /We need you in 1-1/ })).toBeVisible();
    await expect(page.locator(".home-menu")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Start tutorial · 1-1" })).toBeInViewport();
    await page.screenshot({ path: `.cache/tutorial-brief-${width}.png` });
    expect(save.starts()).toBe(0);
    await page.getByRole("button", { name: "Start tutorial · 1-1" }).click();
    await expect(page.locator(".story-nameplate")).toBeVisible();
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(page.locator(".toast")).toContainText("auditors are reconnecting");
    expect(save.state().energy).toBe(120);
    await expect(page.locator(".story-topbar")).toBeVisible();
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(page.getByRole("complementary", { name: "Battle tutorial" })).toContainText("Pick a target");
    expect(save.starts()).toBe(1);
    expect(save.state().energy).toBe(112);
    await page.screenshot({ path: `.cache/tutorial-battle-${width}.png` });
    await page.locator(".inspect-command.attack").click();
    await expect(page.locator(".command-detail")).toBeVisible();
    await expect(page.locator(".tutorial-coach")).toBeHidden();
    await page.getByRole("button", { name: "Activate attack", exact: true }).click();
    await expect(page.locator(".tutorial-coach")).toBeHidden();
    await expect(page.locator(".tutorial-coach")).toContainText("Energy pays for your skills", { timeout: 15000 });
    expect(save.acts()).toBe(0);
    await page.goto(`${base}/?signedIn=1`);
    await expect(page.locator(".combat-overlay-toolbar")).toContainText("LOCAL TURNS");
    await expect(page.locator(".first-operation")).toHaveCount(0);
    expect(save.starts()).toBe(1);
    await page.getByRole("button", { name: "Next tip", exact: true }).click();
    await page.getByRole("button", { name: "Next tip", exact: true }).click();
    await expect(page.locator(".tutorial-coach")).toContainText("Guard buys");
    await page.getByRole("button", { name: "Hide tips", exact: true }).click();
    await expect(page.locator(".tutorial-coach")).toHaveCount(0);
    await page.getByRole("button", { name: "Pause battle" }).click();
    await page.getByRole("button", { name: "Show tutorial tips" }).click();
    await expect(page.locator(".tutorial-coach")).toBeVisible();
    await page.getByRole("button", { name: "Auto OFF", exact: true }).click();
    await expect(page.locator(".battle-result.victory")).toBeVisible({ timeout: 60000 });
    expect(save.acts()).toBe(0);
    expect(save.state().tutorial).toBe("first-operation");
    await page.getByRole("button", { name: "Continue the story" }).click();
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(page.getByRole("heading", { name: "You’re officially the president." })).toBeVisible();
    expect(save.state().tutorial).toBe("debrief");
    expect(save.state().cleared).toEqual(["1-1"]);
    expect(save.state().gems).toBe(13000);
    expect(save.state().credits).toBe(27900);
    await page.goto(`${base}/?signedIn=1`);
    await expect(page.locator(".tutorial-debrief")).toBeVisible();
    await page.screenshot({ path: `.cache/tutorial-debrief-${width}.png` });
    await page.getByRole("button", { name: "Choose my free UR", exact: true }).click();
    await expect(page.locator(".toast")).toContainText("Orientation could not be saved");
    await expect(page.locator(".tutorial-debrief")).toBeVisible();
    await page.getByRole("button", { name: "Choose my free UR", exact: true }).click();
    await expect(page.locator(".starter-ur-modal")).toBeVisible();
    expect(save.state().tutorial).toBe("complete");
    const pick = starterUrPool()[0];
    await page.getByRole("radio", { name: new RegExp(pick.name) }).check();
    await page.getByRole("button", { name: `Confirm free UR · ${pick.name}` }).click();
    await expect(page.locator(".starter-ur-success")).toBeVisible();
    expect(save.state().gems).toBe(13000);
    await page.goto(`${base}/?signedIn=1`);
    await expect(page.locator(".home-menu")).toBeVisible();
    await expect(page.locator(".first-operation, .tutorial-debrief")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    expect(errors).toEqual([]);
  });
}

test("legacy save lands at home without orientation", async ({ page }) => {
  const save = await mockSave(page, true);
  await page.goto(`${base}/?signedIn=1`);
  await expect(page.locator(".home-menu")).toBeVisible();
  expect(save.state().tutorial).toBeUndefined();
});

test("skip is persisted across reload and does not auto-start or charge 1-1", async ({ page }) => {
  const save = await mockSave(page);
  await page.goto(`${base}/?signedIn=1`);
  await page.getByRole("button", { name: "I know the basics — explore instead" }).click();
  await expect(page.locator(".home-menu")).toBeVisible();
  expect(save.state().tutorial).toBe("complete");
  expect(save.state().energy).toBe(120);
  expect(save.state().gems).toBe(12800);
  expect(save.starts()).toBe(0);
  await page.goto(`${base}/?signedIn=1`);
  await expect(page.locator(".home-menu")).toBeVisible();
});

test("tutorial remains usable on a short landscape phone", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await mockSave(page);
  await page.goto(`${base}/?signedIn=1`);
  const begin = page.getByRole("button", { name: "Start tutorial · 1-1" });
  await begin.scrollIntoViewIfNeeded();
  await expect(begin).toBeInViewport();
  await begin.click();
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.locator(".toast")).toContainText("auditors are reconnecting");
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.locator(".tutorial-coach")).toBeVisible();
  await page.screenshot({ path: ".cache/tutorial-battle-landscape.png" });
  await page.locator(".inspect-command.attack").click();
  await expect(page.locator(".tutorial-coach")).toBeHidden();
  await expect(page.getByRole("button", { name: "Activate attack", exact: true })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});
