import { test, expect } from "@playwright/test";
import { returningPlayerState } from "./fixtures/returning-player";
import { applySavedGameAction, simulateBattleMove, BATTLE_VERSION } from "../src/lib/battle-session";
import { battleJournalKey } from "../src/lib/battle-journal";
import { WINDUP_MS, CONTACT_MS, IMPACT_BEAT_MS, COUNTER_HOLD_MS, COUNTER_GAP_MS, RECOVERY_MS, AUTO_BREATHER_MS } from "../src/lib/combat-pacing";
const base = process.env.TEST_BASE_URL || "http://localhost:3000";

for (const width of [1440, 390]) for (const reduced of [false, true]) {
  test(`separate readable exchange beats and auto breathing room at ${width}px, reduced=${reduced}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.install();
    await page.addInitScript(value => localStorage.setItem("gd-motion", String(value)), reduced);
    const seed = returningPlayerState();
    const saved = applySavedGameAction(seed, { action: "startBattle", id: "1-1" }, () => .8, () => ({ id: "pacing-test", seed: 123456, version: BATTLE_VERSION })).state;
    const b = saved.battle!;
    // An acknowledged checkpoint with two enemies between the first two allies.
    b.initiative = [
      { side: "ally", id: b.allies[0].id, score: 150 },
      ...b.enemies.map(e => ({ side: "enemy" as const, id: e.id, score: 130 })),
      ...b.allies.slice(1).map(a => ({ side: "ally" as const, id: a.id, score: 100 })),
    ];
    b.initiativeIndex = 0; b.active = 0; b.enemyActions = [];
    const checkpointHp = b.enemies[0].hp;
    const expected = simulateBattleMove(saved, { command: "attack", target: 0 }, 0).state.battle!;
    const enemyMoves = expected.enemyActions!.filter(m => !m.skipped);
    expect(enemyMoves).toHaveLength(2);
    const player = { id: "pacing-player", name: "President", guest: true, email: null };
    const journalKey = battleJournalKey(player.id, "pacing-test");
    let actRequests = 0;
    await page.route("**/api/**", async route => {
      if (!route.request().url().includes("/api/game")) return route.fulfill({ json: { active: false, googleEnabled: false } });
      if (route.request().postDataJSON()?.action === "act") actRequests++;
      return route.fulfill({ json: { state: saved, player } });
    });
    await page.goto(`${base}/?signedIn=1`);
    await expect(page.getByText("SERVER · READY", { exact: true })).toBeVisible();
    await page.clock.runFor(12000);
    await expect(page.locator(".battle-command-panel")).toBeVisible();
    await page.clock.runFor(2000);
    await page.locator(".inspect-command.attack").click();
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 10));
    await page.getByRole("button", { name: "Activate attack", exact: true }).click();
    const screen = page.locator(".battle-screen");
    const phase = (name: string) => expect(screen).toHaveAttribute("data-exchange-phase", name);
    const journalLength = () => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{"moves":[]}').moves.length, journalKey);
    await phase("windup");
    await expect(page.locator(".is-winding")).toHaveCount(1);
    await expect(page.locator(".is-firing, .is-dashing, .character-impact")).toHaveCount(0);
    if (reduced) await expect(page.locator(".is-winding .sprite-rig")).toHaveCSS("animation-name", "none");
    await page.clock.runFor(WINDUP_MS - 1);
    await phase("windup");
    expect(await journalLength()).toBe(0);
    await page.clock.runFor(1);
    await phase("action");
    expect(await journalLength()).toBe(1);
    await expect(page.locator(".is-firing")).toHaveCount(1);
    await page.clock.runFor(CONTACT_MS - 1);
    await expect(page.locator(".character-impact")).toHaveCount(0);
    await page.clock.runFor(1);
    await phase("impact");
    await expect(page.locator(".character-impact")).toHaveCount(1);
    await expect(page.locator(".enemy-unit .pose-counter")).toHaveCount(0);
    await expect(page.locator(".enemy-unit .combat-unit-label > small")).toHaveText(expected.enemies.map(e => `${e.hp.toLocaleString()} / ${e.maxHp.toLocaleString()}`));
    await expect(page.locator(".inspect-command.attack")).toBeDisabled();
    await page.clock.runFor(IMPACT_BEAT_MS - 1);
    await phase("impact");
    await page.clock.runFor(1);
    await phase("counter");
    await expect(page.locator(`[data-unit="${enemyMoves[0].actor}"] .pose-counter`)).toHaveCount(1);
    await expect(page.locator(".enemy-unit .pose-counter")).toHaveCount(1);
    await expect(page.locator(".character-impact")).toHaveCount(0);
    await page.clock.runFor(COUNTER_HOLD_MS);
    await phase("counter-gap");
    await expect(page.locator(".enemy-unit .pose-counter")).toHaveCount(0);
    await page.clock.runFor(COUNTER_GAP_MS - 1);
    await phase("counter-gap");
    await page.clock.runFor(1);
    await phase("counter");
    await expect(page.locator(`[data-unit="${enemyMoves[1].actor}"] .pose-counter`)).toHaveCount(1);
    await expect(page.locator(".enemy-unit .pose-counter")).toHaveCount(1);
    await page.clock.runFor(COUNTER_HOLD_MS);
    await phase("recovery");
    await page.clock.runFor(RECOVERY_MS - 1);
    await expect(page.locator(".inspect-command.attack")).toBeDisabled();
    await page.clock.runFor(1);
    await phase("idle");
    await expect(page.locator(".inspect-command.attack")).toBeEnabled();
    expect(actRequests).toBe(0);
    expect(await journalLength()).toBe(1);
    expect(saved.battle!.enemies[0].hp).toBe(checkpointHp);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.getByRole("button", { name: "Auto OFF", exact: true }).click();
    await page.clock.runFor(AUTO_BREATHER_MS - 1);
    await phase("idle");
    expect(await journalLength()).toBe(1);
    await page.clock.runFor(1);
    await phase("windup");
    // Pausing stops subsequent auto commands, not just a visual button toggle.
    await page.getByRole("button", { name: "Pause battle", exact: true }).click();
    await page.clock.runFor(15000);
    expect(await journalLength()).toBe(2);
    expect(actRequests).toBe(0);
  });
}
