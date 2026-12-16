import { test, expect } from "@playwright/test";
import { returningPlayerState } from "./fixtures/returning-player";
import { applySavedGameAction, BATTLE_VERSION } from "../src/lib/battle-session";
import { WINDUP_MS, CONTACT_MS } from "../src/lib/combat-pacing";
import { battleJournalKey } from "../src/lib/battle-journal";
const base = process.env.TEST_BASE_URL || "http://localhost:3000";

for (const width of [1366, 390]) {
  test(`local hit feedback, refresh recovery, and retry-safe end save at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 768 });
    const seed = returningPlayerState(); seed.roster.forEach(c => c.level = 40);
    const newSession = () => ({ id: "local-battle-test", version: BATTLE_VERSION, seed: 987654321 });
    let saved = applySavedGameAction(seed, { action: "startBattle", id: "1-1" }, () => .8, newSession).state;
    const originalHp = saved.battle!.enemies[0].hp;
    const player = { id: "local-player", name: "President", guest: true, email: null };
    const key = battleJournalKey(player.id, newSession().id);
    let actRequests = 0, settlements = 0;
    await page.addInitScript(() => localStorage.setItem("gd-motion", "true"));
    await page.route("**/api/**", async route => {
      if (!route.request().url().includes("/api/game")) return route.fulfill({ json: { active: false, googleEnabled: false } });
      const input = route.request().postDataJSON();
      if (input?.action === "act") {
        actRequests++;
        return route.fulfill({ status: 503, json: { error: "Attack RPCs are deliberately unavailable in this test." } });
      }
      if (input?.action) {
        try {
          const result = applySavedGameAction(saved, input, () => .8, newSession);
          saved = result.state;
          if (input.action === "settleBattle" && ++settlements === 1) {
            // The database committed, but the acknowledgement was lost.
            return route.fulfill({ status: 503, json: { error: "Response interrupted. Retry to confirm your battle save." } });
          }
          return route.fulfill({ json: { ...result, player } });
        } catch (error) { return route.fulfill({ status: 400, json: { error: (error as Error).message } }); }
      }
      return route.fulfill({ json: { state: saved, player } });
    });
    await page.goto(`${base}/?signedIn=1`);
    await expect(page.locator(".combat-overlay-toolbar")).toContainText("LOCAL TURNS");
    await page.locator(".inspect-command.attack").click();
    const before = Date.now();
    await page.getByRole("button", { name: "Activate attack", exact: true }).click();
    const contactBudget = WINDUP_MS + CONTACT_MS + 350;
    await expect(page.locator(".floating-damage")).toBeVisible({ timeout: contactBudget });
    expect(Date.now() - before).toBeLessThan(contactBudget);
    await expect(page.locator(".command-detail")).toBeHidden();
    expect(actRequests).toBe(0);
    expect(saved.battle!.enemies[0].hp, "no turn writes reached the database").toBe(originalHp);
    expect(saved.cleared).toEqual([]);
    expect(JSON.parse((await page.evaluate(key => localStorage.getItem(key), key))!).moves).toHaveLength(1);
    const hpAfter = await page.locator(".enemy-unit .combat-unit-label > small").allTextContents();
    await page.goto(`${base}/?signedIn=1`);
    await expect(page.locator(".combat-overlay-toolbar")).toContainText("LOCAL TURNS");
    await expect(page.locator(".enemy-unit .combat-unit-label > small")).toHaveText(hpAfter);
    await page.getByRole("button", { name: "Auto OFF", exact: true }).click();
    await expect(page.locator(".battle-result.victory")).toBeVisible({ timeout: 40000 });
    expect(actRequests).toBe(0);
    expect(saved.battle!.status).toBe("active");
    await page.getByRole("button", { name: "Continue the story" }).click();
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(page.locator(".toast")).toContainText("Response interrupted");
    expect(saved.battle).toBeNull();
    expect(saved.gems).toBe(seed.gems + 200);
    expect(await page.evaluate(key => localStorage.getItem(key), key)).not.toBeNull();
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(page.locator(".campaign-workspace")).toBeVisible();
    expect(settlements).toBe(2);
    expect(saved.gems).toBe(seed.gems + 200);
    expect(saved.credits).toBe(seed.credits + 2900);
    expect(await page.evaluate(key => localStorage.getItem(key), key)).toBeNull();
  });
}
