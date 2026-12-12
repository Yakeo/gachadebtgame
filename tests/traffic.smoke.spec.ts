import { test, expect } from "@playwright/test";
import { returningPlayerState } from "./fixtures/returning-player";
import { applyGameRequest } from "../src/lib/game-request";
import { TrafficError } from "../src/lib/traffic-policy";
import { pendingRequestKey } from "../src/lib/pending-request";
const base = process.env.TEST_BASE_URL || "http://localhost:3000";
const player = { id: "traffic-player", name: "President", guest: true, email: null };

for (const width of [1366, 390]) {
  test(`lost pull response returns same result and spends once at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 768 });
    let saved = returningPlayerState(), posts = 0, reads = 0, health = 0;
    const ids: unknown[] = [];
    await page.addInitScript(() => localStorage.setItem("gd-motion", "true"));
    await page.route("**/api/**", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/health") health++;
      if (path !== "/api/game") return route.fulfill({ json: { active: false, googleEnabled: false } });
      const input = route.request().postDataJSON();
      if (!input) {
        if (++reads === 1) return route.fulfill({ status: 503, json: { error: "A little busy." } });
        return route.fulfill({ json: { player, state: saved } });
      }
      posts++; ids.push(input.requestId);
      try {
        const result = applyGameRequest(saved, input, () => .8, () => ({ id: "unused", version: 1, seed: 1 })); saved = result.state;
        if (posts === 1) return route.fulfill({ status: 503, json: { error: "Save response lost. Retry the same action to confirm it." } });
        return route.fulfill({ json: { ...result, player } });
      } catch (error) { return route.fulfill({ status: error instanceof TrafficError ? error.status : 400, json: { error: (error as Error).message } }); }
    });
    await page.goto(`${base}/?signedIn=1`);
    await expect(page.locator(".home-menu")).toBeVisible();
    expect(reads).toBe(2); expect(health).toBe(0);
    await page.locator(".recruit-tile").click();
    await page.locator(".pull-button.ten").click();
    await expect(page.locator(".toast")).toContainText("Save response lost");
    expect(posts).toBe(1); expect(saved.totalPulls).toBe(10); expect(saved.gems).toBe(11200);
    expect(await page.evaluate(key => localStorage.getItem(key), pendingRequestKey(player.id))).not.toBeNull();
    await page.locator(".pull-button.ten").click();
    await expect(page.locator(".pull-result")).toHaveCount(10, { timeout: 15000 });
    expect(posts).toBe(2); expect(ids[0]).toBe(ids[1]);
    expect(saved.totalPulls).toBe(10); expect(saved.gems).toBe(11200);
    expect(await page.evaluate(key => localStorage.getItem(key), pendingRequestKey(player.id))).toBeNull();
    await page.goto(`${base}/?signedIn=1`);
    await expect(page.locator(".home-menu")).toBeVisible();
    await expect(page.locator(".penelope-scare, .maintenance-screen")).toHaveCount(0);
  });
}

test("rate-limit cooldown blocks repeated clicks; refresh restores an uncommitted pending request", async ({ page }) => {
  let saved = returningPlayerState(), posts = 0; const ids: unknown[] = [];
  await page.addInitScript(() => localStorage.setItem("gd-motion", "true"));
  await page.route("**/api/**", async route => {
    if (!route.request().url().includes("/api/game")) return route.fulfill({ json: { active: false, googleEnabled: false } });
    const input = route.request().postDataJSON();
    if (!input) return route.fulfill({ json: { player, state: saved } });
    posts++; ids.push(input.requestId);
    if (posts === 1) return route.fulfill({ status: 429, headers: { "Retry-After": "1" }, json: { error: "Please wait for your request slot." } });
    const result = applyGameRequest(saved, input, () => .8, () => ({ id: "unused", version: 1, seed: 1 })); saved = result.state;
    return route.fulfill({ json: { ...result, player } });
  });
  await page.goto(`${base}/?signedIn=1`);
  await page.locator(".recruit-tile").click();
  await page.locator(".pull-button.ten").click();
  await expect(page.locator(".toast")).toContainText("request slot");
  await page.locator(".pull-button.ten").click();
  await expect(page.locator(".toast")).toContainText("Try again in");
  expect(posts).toBe(1); expect(saved.totalPulls).toBe(0);
  await page.goto(`${base}/?signedIn=1`);
  await page.locator(".recruit-tile").click();
  await page.locator(".pull-button.ten").click();
  await expect(page.locator(".pull-result")).toHaveCount(10, { timeout: 15000 });
  expect(ids[1]).toBe(ids[0]); expect(saved.gems).toBe(11200); expect(posts).toBe(2);
});

test("a busy database shows connection recovery, not a fake maintenance eviction", async ({ page }) => {
  let busy = true, reads = 0;
  await page.addInitScript(() => localStorage.setItem("gd-motion", "true"));
  await page.route("**/api/**", async route => {
    if (!route.request().url().includes("/api/game")) return route.fulfill({ json: { active: false, googleEnabled: false } });
    reads++;
    return busy ? route.fulfill({ status: 503, headers: { "Retry-After": "10" }, json: { error: "DB busy" } }) : route.fulfill({ json: { player, state: returningPlayerState() } });
  });
  await page.goto(`${base}/?signedIn=1`);
  await expect(page.getByRole("button", { name: "Try the connection again" })).toBeVisible();
  expect(reads).toBe(1);
  await expect(page.locator(".penelope-scare, .maintenance-screen")).toHaveCount(0);
  busy = false;
  await page.getByRole("button", { name: "Try the connection again" }).click();
  await expect(page.locator(".home-menu")).toBeVisible();
});
