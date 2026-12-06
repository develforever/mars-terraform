import { expect, test } from "@playwright/test";
import { guardConsole, readGame, runTicks, useEnglish, waitForGame } from "./support/gameGuards";

/**
 * K1 (definicja 1.0): gra solo. Smoke każdego z 5 scenariuszy (start z menu, 60 ticków symulacji, zero błędów
 * w konsoli) i dojście do ekranu zwycięstwa z fiksturą późnej gry.
 */
const SCENARIOS = [
  "scenario_gale_crater",
  "scenario_olympus_rescue",
  "scenario_alien_infestation",
  "scenario_cydonia_plains",
  "scenario_valles_marineris",
] as const;

test.describe("K1: gra solo", () => {
  test.describe.configure({ timeout: 90_000 });

  SCENARIOS.forEach((scenarioId, index) => {
    test(`scenariusz ${index + 1}/5 (${scenarioId}): start z menu i 60 ticków bez błędów`, async ({ page }) => {
      const guard = guardConsole(page);
      await useEnglish(page);
      await page.goto("/");

      await page.getByRole("button", { name: /Scenarios/ }).click();
      const cards = page.locator(".scenario-card");
      await expect(cards).toHaveCount(SCENARIOS.length);
      await cards.nth(index).click();
      await page.locator("#scenario-colony-name").fill(`E2E ${index + 1}`);
      await page.getByRole("button", { name: /Launch Mission/ }).click();

      await waitForGame(page);
      const start = await readGame(page);
      expect(start.currentScenarioId).toBe(scenarioId);
      expect(start.colonyName).toBe(`E2E ${index + 1}`);
      expect(start.placed).toBeGreaterThan(0);

      await runTicks(page, 60);
      await page.waitForTimeout(1000);
      const after = await readGame(page);
      expect(after.tick).toBeGreaterThanOrEqual(start.tick + 60);
      guard.expectNoErrors();
    });
  });

  test("zwycięstwo: ukończona terraformacja w ticku pokazuje ekran zwycięstwa", async ({ page }) => {
    const guard = guardConsole(page);
    await useEnglish(page);
    await page.goto("/mars?fixture=late-game");
    await waitForGame(page);
    const before = await readGame(page);
    expect(before.won).toBe(false);

    // Fikstura późnej gry + zapasy O₂, biomasy i wody ponad cele trudności. Postęp i zwycięstwo
    // liczy prawdziwy tick symulacji (`TerraformingService.calculateProgress`), nie test.
    await page.evaluate(() => {
      const store = (window as unknown as {
        useGameStore: {
          getState: () => { resources: Record<string, number>; capacity: Record<string, number> };
          setState: (p: Record<string, unknown>) => void;
        };
      }).useGameStore;
      const { resources, capacity } = store.getState();
      store.setState({
        o2Accumulated: 1e9,
        // Magazyny jak po rozbudowie (inaczej tick przycina zapasy do pojemności).
        capacity: { ...capacity, biomass: 1e7, water: 1e7 },
        resources: { ...resources, biomass: 1e6, water: 1e6 },
        isEndless: false,
        isPaused: false,
      });
    });
    expect((await readGame(page)).won).toBe(false);
    await runTicks(page, 1, 1);
    await expect.poll(async () => (await readGame(page)).won).toBe(true);
    await expect(page.getByTestId("victory-summary-modal")).toBeVisible({ timeout: 10_000 });
    guard.expectNoErrors();
  });
});
