import { test, expect, type Page } from "@playwright/test";
import { returningPlayerState } from "./fixtures/returning-player";
import { applySavedGameAction } from "../src/lib/battle-session";
const base = process.env.TEST_BASE_URL || "http://localhost:3000";
async function openBanner(page: Page) {
  await page.clock.install();
  await page.addInitScript(() => localStorage.setItem("gd-motion", "true"));
  let state = returningPlayerState();
  const player = { id: "banner-player", name: "President", guest: true, email: null };
  await page.route("**/api/**", async route => {
    if (!route.request().url().includes("/api/game")) return route.fulfill({ json: { active: false, googleEnabled: false } });
    const input = route.request().postDataJSON();
    if (input?.action === "pull") {
      const result = applySavedGameAction(state, input, () => .0001, () => { throw new Error("Unexpected battle"); });
      state = result.state;
      return route.fulfill({ json: { ...result, player } });
    }
    return route.fulfill({ json: { state, player } });
  });
  await page.goto(`${base}/?signedIn=1`);
  await expect(page.getByText("SERVER · READY", { exact: true })).toBeVisible();
  await page.clock.runFor(12000);
  await page.locator(".recruit-tile").click();
  await expect(page.locator(".recruit-copy")).toBeVisible();
}
async function checkFooterClearance(page: Page) {
  await expect.poll(async () => {
    await page.clock.runFor(150);
    await page.locator(".view-recruit").evaluate(el => { el.scrollTop = el.scrollHeight; });
    return page.evaluate(() => {
    const main = document.querySelector(".view-recruit")!.getBoundingClientRect(), footer = document.querySelector(".bottom-bar")!.getBoundingClientRect();
    const note = document.querySelector(".recruit-bottom-note")!.getBoundingClientRect();
    const controls = [...document.querySelectorAll(".pull-button")].map(button => {
      const rect = button.getBoundingClientRect();
      return { inMain: rect.top >= main.top && rect.bottom <= main.bottom + 1, hittable: button.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)) };
    });
    return { mainBeforeFooter: main.bottom <= footer.top + 1, noteBeforeFooter: note.bottom <= footer.top + 1, controls, horizontalOverflow: document.documentElement.scrollWidth > innerWidth };
    });
  }).toEqual({ mainBeforeFooter: true, noteBeforeFooter: true, controls: [{ inMain: true, hittable: true }, { inMain: true, hittable: true }], horizontalOverflow: false });
}

for (const [width, height] of [[1366,768], [1920,1080], [2732,1536], [2560,1080], [1024,576], [844,390], [390,844], [320,568]]) {
  test(`Penelope banner keeps pulls clear of footer at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openBanner(page);
    await expect(page.locator(".recruit-featured-name")).toContainText("Penelope");
    const accent = await page.locator(".recruit-copy>h1>span").evaluate(el => getComputedStyle(el).color);
    expect(accent).toBe("rgb(255, 173, 208)");
    if (width > 900) {
      expect(await page.locator(".recruit-bottom").evaluate(el => el.getBoundingClientRect().bottom <= document.querySelector(".bottom-bar")!.getBoundingClientRect().top)).toBe(true);
      await expect(page.locator(".pull-button.ten")).toBeInViewport({ ratio: .999 });
    }
    await page.screenshot({ path: `.cache/banner-${width}.png`, animations: "disabled" });
    await checkFooterClearance(page);
    await page.screenshot({ path: `.cache/banner-pulls-${width}.png`, animations: "disabled" });
    await page.getByRole("button", { name: "Rates & details", exact: true }).click();
    await expect(page.getByRole("heading", { name: "No fine print. Just the odds." })).toBeVisible();
    await page.getByRole("button", { name: "Close dialog" }).click();
    await checkFooterClearance(page);
    await page.locator(".pull-button.ten").click();
    const overlay = page.getByRole("dialog", { name: "Recruitment results", exact: true });
    await expect(page.locator(".pull-result")).toHaveCount(10);
    await expect(overlay).toBeVisible();
    expect(await overlay.evaluate(el => el.parentElement?.className)).toBe("game-frame");
    const coversFooter = await overlay.evaluate(el => {
      const footer = document.querySelector(".bottom-bar")!.getBoundingClientRect();
      return el.contains(document.elementFromPoint(footer.left + footer.width / 2, footer.top + footer.height / 2));
    });
    expect(coversFooter).toBe(true);
    // Art is contained above the readable name, never across the whole card.
    const artClear = await page.locator(".pull-result").evaluateAll(cards => cards.every(card => {
      const art = card.querySelector(".result-art")!.getBoundingClientRect(), name = card.querySelector("h3")!.getBoundingClientRect();
      const image = card.querySelector(".pull-keyart")?.getBoundingClientRect();
      return art.bottom <= name.top && (!image || image.bottom <= art.bottom + 1);
    }));
    expect(artClear).toBe(true);
    await page.screenshot({ path: `.cache/banner-results-${width}.png`, animations: "disabled" });
    await page.getByRole("button", { name: "Back to banner", exact: true }).click();
    await checkFooterClearance(page);
  });
}

test("zoom-out-equivalent resize preserves the banner layout without a reload", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openBanner(page);
  for (const zoom of [1, .8, .67, .5, 1.25, 1]) {
    // Browser zoom changes the CSS viewport, not the device-pixel ratio.
    await page.setViewportSize({ width: Math.round(1366 / zoom), height: Math.round(768 / zoom) });
    await checkFooterClearance(page);
  }
});
