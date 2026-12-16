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
  test(`story-first opening → focused field guidance → saved rewards → free UR at ${width}px`, async ({ page }) => {
    test.setTimeout(180000);
    await page.setViewportSize({ width, height });
    const errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
    const save = await mockSave(page);
    await page.goto(`${base}/?signedIn=1`);
    await expect(page.locator(".story-nameplate")).toBeVisible();
    await expect(page.locator(".home-menu, .first-operation")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Start tutorial · 1-1" })).toHaveCount(0);
    await page.screenshot({ path: `.cache/tutorial-story-${width}.png` });
    expect(save.starts()).toBe(0);
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(page.locator(".deployment-screen")).toBeVisible();
    expect(save.starts()).toBe(0);
    await page.getByRole("button", { name: /Deploy squad/ }).click();
    await expect(page.locator(".toast")).toContainText("auditors are reconnecting");
    expect(save.state().energy).toBe(120);
    await expect(page.locator(".deployment-screen")).toBeVisible();
    await page.getByRole("button", { name: /Deploy squad/ }).click();
    const guidance = page.getByRole("complementary", { name: "Ninette’s field guidance" });
    await expect(page.locator('[data-guide-step="target"]')).toBeVisible();
    await page.getByRole("button", { name: "Dismiss notification" }).click();
    await expect(guidance).toContainText("those slimes have our ledger");
    expect(save.starts()).toBe(1);
    expect(save.state().energy).toBe(112);
    await expect(page.locator(".tutorial-scrim mask rect[fill=black]")).toHaveCount(2);
    await page.screenshot({ path: `.cache/tutorial-target-${width}.png` });
    await page.locator(".enemy-unit").last().click();
    await expect(page.locator('[data-guide-step="inspect-attack"]')).toBeVisible();
    await expect(page.locator(".inspect-command.attack")).toHaveAttribute("aria-describedby", /field-note/);
    await page.screenshot({ path: `.cache/tutorial-attack-${width}.png` });
    await page.locator(".inspect-command.attack").click();
    await expect(page.locator(".command-detail")).toBeVisible();
    await expect(page.locator('[data-guide-step="confirm-attack"]')).toBeVisible();
    await expect(guidance).toContainText("Reading this description has not spent your turn");
    expect(save.acts()).toBe(0);
    await page.screenshot({ path: `.cache/tutorial-confirm-${width}.png` });
    await page.getByRole("button", { name: "Activate attack", exact: true }).click();
    await expect(page.locator(".tutorial-spotlight")).toHaveCount(0);
    await expect(page.locator('[data-guide-step="inspect-skill"]')).toBeVisible({ timeout: 15000 });
    expect(save.acts()).toBe(0);
    await page.goto(`${base}/?signedIn=1`);
    await expect(page.locator(".combat-overlay-toolbar")).toContainText("LOCAL TURNS");
    await expect(page.locator(".first-operation")).toHaveCount(0);
    await expect(page.locator('[data-guide-step="inspect-skill"]')).toBeVisible();
    expect(save.starts()).toBe(1);
    await page.locator(".inspect-command.skill").click();
    await expect(page.locator('[data-guide-step="confirm-skill"]')).toBeVisible();
    await page.getByRole("button", { name: "Activate skill", exact: true }).click();
    await expect(page.locator('[data-guide-step="inspect-guard"]')).toBeVisible({ timeout: 15000 });
    await page.locator(".inspect-command.guard").click();
    await expect(page.locator('[data-guide-step="confirm-guard"]')).toBeVisible();
    await page.getByRole("button", { name: "Activate guard", exact: true }).click();
    await expect(page.locator('[data-guide-step="inspect-ultimate"]')).toBeVisible({ timeout: 15000 });
    await page.locator(".inspect-command.ultimate").click();
    await expect(guidance).toContainText(/energy|Activate ultimate/);
    await page.getByRole("button", { name: "Hide guidance", exact: true }).click();
    await expect(page.locator(".tutorial-spotlight")).toHaveCount(0);
    await page.getByRole("button", { name: "Pause battle" }).click();
    await page.getByRole("button", { name: "Show field guidance" }).click();
    await expect(guidance).toBeVisible();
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
  await page.getByRole("button", { name: "Skip guidance", exact: true }).click();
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
  await expect(page.locator(".story-nameplate")).toBeVisible();
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.locator(".deployment-screen")).toBeVisible();
  await page.getByRole("button", { name: /Deploy squad/ }).click();
  await expect(page.locator(".toast")).toContainText("auditors are reconnecting");
  await page.getByRole("button", { name: /Deploy squad/ }).click();
  await expect(page.locator('[data-guide-step="target"]')).toBeVisible();
  await page.getByRole("button", { name: "Dismiss notification" }).click();
  await page.locator(".enemy-unit").first().click();
  await page.locator(".inspect-command.attack").click();
  await expect(page.locator('[data-guide-step="confirm-attack"]')).toBeVisible();
  await expect(page.getByRole("button", { name: "Activate attack", exact: true })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Hide guidance", exact: true })).toBeInViewport();
  await page.screenshot({ path: ".cache/tutorial-battle-landscape.png" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});
