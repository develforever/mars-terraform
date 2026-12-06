import { readFile } from "fs/promises";
import { expect, test } from "@playwright/test";
import { guardConsole, readGame, runTicks, useEnglish, waitForGame } from "./support/gameGuards";

/**
 * K2 (definicja 1.0): zapis kolonii w przeglądarce (IndexedDB) i plik zapisu.
 * 1) Zapis z HUD → przeładowanie → „Wczytaj” z menu: ta sama kolonia i tick.
 * 2) Pobranie pliku zapisu → czysta przeglądarka (nowy kontekst, pusta pamięć) → import pliku: ta sama kolonia.
 */
test.describe("K2: zapis i plik zapisu", () => {
  test.describe.configure({ timeout: 150_000 });

  const startColony = async (page: import("@playwright/test").Page, name: string) => {
    await page.goto("/");
    await page.locator(".start-btn-primary").click();
    await page.locator(".colony-modal__input").fill(name);
    await page.locator(".colony-modal__confirm-btn").click();
    await waitForGame(page);
  };

  const saveFromHud = async (page: import("@playwright/test").Page) => {
    await page.locator(".hud-dock button[title='Save']").click();
    await expect(page.locator(".hud-dock button[title='Save']")).toHaveText(/Saved/);
  };

  const openLoadModal = async (page: import("@playwright/test").Page) => {
    await page.goto("/");
    await page.locator(".start-actions").getByRole("button", { name: "📂 Load" }).click();
    await expect(page.getByText("📂 Load Colony")).toBeVisible();
  };

  test("zapis z HUD, przeładowanie i wczytanie z menu", async ({ page }) => {
    const guard = guardConsole(page);
    await useEnglish(page);
    await startColony(page, "E2E Save");
    await runTicks(page, 20);
    await saveFromHud(page);
    const saved = await readGame(page);

    await page.reload();
    await openLoadModal(page);
    await page.getByRole("button", { name: "▶ Load" }).first().click();
    await waitForGame(page);
    const loaded = await readGame(page);
    expect(loaded.colonyName).toBe("E2E Save");
    expect(loaded.tick).toBeGreaterThanOrEqual(saved.tick);
    expect(loaded.tick).toBeLessThan(saved.tick + 15);
    expect(loaded.placed).toBe(saved.placed);
    guard.expectNoErrors();
  });

  test("pobranie pliku zapisu i import w czystej przeglądarce", async ({ page, browser }) => {
    const guard = guardConsole(page);
    await useEnglish(page);
    await startColony(page, "E2E File");
    await runTicks(page, 20);
    await saveFromHud(page);
    const saved = await readGame(page);

    await openLoadModal(page);
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download save file: E2E File" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("mars-terraform-E2E_File.json");
    const filePath = await download.path();
    expect(await readFile(filePath, "utf-8")).toContain("E2E File");
    guard.expectNoErrors();

    const fresh = await browser.newContext();
    const freshPage = await fresh.newPage();
    const freshGuard = guardConsole(freshPage);
    await useEnglish(freshPage);
    await openLoadModal(freshPage);
    await expect(freshPage.getByRole("button", { name: "▶ Load" })).toHaveCount(0);
    await freshPage.getByTestId("import-save-input").setInputFiles(filePath);
    await waitForGame(freshPage);
    const imported = await readGame(freshPage);
    expect(imported.colonyName).toBe("E2E File");
    expect(imported.tick).toBeGreaterThanOrEqual(saved.tick);
    expect(imported.placed).toBe(saved.placed);
    freshGuard.expectNoErrors();
    await fresh.close();
  });
});
