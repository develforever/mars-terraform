import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { guardConsole, type ConsoleGuard } from "./support/gameGuards";

/**
 * K5 (definicja 1.0): gra sieciowa przez tunel, warunki z HOSTING.md §8. Uruchamiany ręcznie przeciw działającemu
 * serwerowi gry (`npm run host`) wystawionemu przez tunel; bez `K5_BASE_URL` test jest pomijany (nie biega w CI).
 *
 * Dwa NIEZALEŻNE konteksty przeglądarki (gospodarz i gość: osobne ciasteczka, IndexedDB i localStorage).
 * Serwer gry to build produkcyjny (store gry nie jest wystawiony), więc test działa wyłącznie przez interfejs:
 * lista graczy w panelu pokoju, przydział kolonistów (komenda `assign_colonist_role`), pasek zasobów.
 *
 * Zmienne:
 *   K5_BASE_URL       adres tunelu, np. https://xxxx.ngrok-free.app (wymagane)
 *   K5_PLAY_SECONDS   czas gry przed sprawdzeniem rozjazdu (domyślnie 150)
 *   K5_STOP_SECONDS   jeśli ustawione: po wyjściu gościa test czeka tyle sekund, aż zatrzymasz serwer (Ctrl+C),
 *                     i sprawdza, że gospodarz gra dalej solo z komunikatem (krok „serwer zatrzymany”)
 */
const BASE_URL = process.env.K5_BASE_URL?.replace(/\/+$/, "");
const PLAY_SECONDS = Number(process.env.K5_PLAY_SECONDS ?? 150);
const STOP_SECONDS = process.env.K5_STOP_SECONDS ? Number(process.env.K5_STOP_SECONDS) : null;
/** HOSTING.md §8: zmiana widoczna u drugiego gracza „w ciągu ok. 1 s”; tu z zapasem na tunel. */
const SYNC_MS = 2_000;

test.skip(!BASE_URL, "K5: ustaw K5_BASE_URL na adres tunelu (HOSTING.md §8)");

const newPlayer = async (browser: Browser): Promise<{ context: BrowserContext; page: Page; guard: ConsoleGuard }> => {
  const context = await browser.newContext({
    baseURL: BASE_URL,
    // ngrok (plan darmowy) pokazuje stronę ostrzegawczą przeglądarkom bez tego nagłówka.
    extraHTTPHeaders: { "ngrok-skip-browser-warning": "1" },
  });
  await context.addInitScript(() => window.localStorage.setItem("mars-lang", "en"));
  const page = await context.newPage();
  return { context, page, guard: guardConsole(page) };
};

/** Gdyby strona ostrzegawcza ngrok i tak się pokazała: kliknij „Visit Site”. */
const passTunnelWarning = async (page: Page): Promise<void> => {
  const visit = page.getByRole("button", { name: /visit site/i });
  if (await visit.isVisible({ timeout: 2_000 }).catch(() => false)) await visit.click();
};

const open = async (page: Page, path: string): Promise<void> => {
  await page.goto(path);
  await passTunnelWarning(page);
};

const waitForHud = (page: Page) => expect(page.locator(".hud-dock")).toBeVisible({ timeout: 60_000 });

const roomPanel = (page: Page) => page.getByTestId("network-room-panel");

/** Pseudonimy z panelu pokoju (bez dopisku „· you”), posortowane. */
const playerNames = async (page: Page): Promise<string[]> =>
  (await roomPanel(page).locator("li").allInnerTexts()).map((t) => t.replace(/\s*·\s*you\s*$/i, "").trim()).sort();

const openCrew = async (page: Page): Promise<void> => {
  const dialog = page.getByRole("dialog", { name: /Colony Crew/ });
  if (!(await dialog.isVisible())) await page.locator(".hud-dock").getByRole("button", { name: /Crew/ }).click();
  await expect(dialog).toBeVisible();
};

/** Licznik roli w panelu załogi (liczba między przyciskami − i +). */
const roleCount = async (page: Page, role: string): Promise<number> => {
  const row = page.getByRole("button", { name: `Increase ${role}` }).locator("xpath=..");
  return Number((await row.locator("span").innerText()).trim());
};

/**
 * Wspólny stan widoczny dla gracza: pasek zasobów i populacja (przycisk załogi). Bez dwóch wartości lokalnych:
 * nasłonecznienia (☀️, liczone z zegara renderu każdej przeglądarki) i nazwy kolonii (🏛, gość ma własną, F9-T8).
 */
const visibleState = async (page: Page): Promise<string> => {
  const resources = (await page.locator(".bar").first().innerText())
    .replace(/\s+/g, " ")
    .replace(/☀️\s*[\d.]+/, "☀️ (lokalne)")
    .replace(/🏛.*$/, "🏛 (lokalna nazwa)");
  const crew = await page.locator(".hud-dock").getByRole("button", { name: /Crew/ }).innerText();
  return `${resources} | ${crew.replace(/\s+/g, " ")}`;
};

test("K5: gospodarz i gość grają przez tunel (HOSTING.md §8)", async ({ browser }) => {
  test.setTimeout((PLAY_SECONDS + (STOP_SECONDS ?? 0) + 300) * 1000);
  const host = await newPlayer(browser);
  const guest = await newPlayer(browser);

  await test.step("gospodarz zaczyna grę pod adresem tunelu i tworzy pokój", async () => {
    await open(host.page, "/");
    await host.page.locator(".start-btn-primary").click();
    await host.page.locator(".colony-modal__input").fill("K5 Kolonia");
    await host.page.locator(".colony-modal__confirm-btn").click();
    await host.page.waitForURL("**/mars**", { timeout: 60_000 });
    await waitForHud(host.page);

    // Przycisk „Invite” jest tylko wtedy, gdy strona pochodzi z serwera gry (sprawdzenie /api/health przez tunel).
    await host.page.locator(".hud-dock").getByRole("button", { name: /Invite/ }).click();
    await host.page.getByLabel(/Nickname/).fill("Gospodarz");
    await host.page.getByRole("button", { name: /Create a room/ }).click();
    await expect(roomPanel(host.page)).toBeVisible({ timeout: 20_000 });
  });

  // Panel pokazuje „…”, dopóki serwer nie nada kodu pokoju.
  const codeLocator = roomPanel(host.page).locator(".font-mono");
  await expect(codeLocator).toHaveText(/^MARS-[A-Z0-9]{4}$/, { timeout: 20_000 });
  const code = (await codeLocator.innerText()).trim();

  await test.step("gość dołącza linkiem zaproszenia", async () => {
    await open(guest.page, `/?join=${code}`);
    await guest.page.getByLabel(/Nickname/).fill("Gosc");
    await guest.page.getByRole("button", { name: "Join", exact: true }).click();
    await guest.page.waitForURL("**/mars**", { timeout: 60_000 });
    await waitForHud(guest.page);
    await expect(roomPanel(guest.page)).toBeVisible({ timeout: 20_000 });
  });

  await test.step("obaj widzą tę samą listę graczy", async () => {
    await expect.poll(() => playerNames(host.page), { timeout: 10_000 }).toEqual(["Gosc", "Gospodarz"]);
    await expect.poll(() => playerNames(guest.page), { timeout: 10_000 }).toEqual(["Gosc", "Gospodarz"]);
  });

  await test.step(`zmiana u jednego gracza widoczna u drugiego w ≤ ${SYNC_MS / 1000} s, w obie strony`, async () => {
    await openCrew(host.page);
    await openCrew(guest.page);
    const role = (await host.page.getByRole("button", { name: /^Increase / }).first().getAttribute("aria-label"))!.replace(/^Increase /, "");
    const start = await roleCount(host.page, role);
    await expect.poll(() => roleCount(guest.page, role)).toBe(start);

    // Gospodarz +1 (albo −1, gdy nie ma wolnych kolonistów), gość cofa zmianę.
    const hostAdds = await host.page.getByRole("button", { name: `Increase ${role}` }).isEnabled();
    await host.page.getByRole("button", { name: `${hostAdds ? "Increase" : "Decrease"} ${role}` }).click();
    const changed = start + (hostAdds ? 1 : -1);
    await expect.poll(() => roleCount(guest.page, role), { timeout: SYNC_MS, intervals: [100] }).toBe(changed);

    await guest.page.getByRole("button", { name: `${hostAdds ? "Decrease" : "Increase"} ${role}` }).click();
    await expect.poll(() => roleCount(host.page, role), { timeout: SYNC_MS, intervals: [100] }).toBe(start);

    await host.page.keyboard.press("Escape");
    await guest.page.keyboard.press("Escape");
  });

  await test.step(`po ${PLAY_SECONDS} s gry brak rozjazdu (zasoby i populacja przy tym samym snapshocie)`, async () => {
    await host.page.waitForTimeout(PLAY_SECONDS * 1000);
    // Odczyty u obu graczy nie są atomowe; zgodność w którymkolwiek momencie = ten sam stan przy tym samym ticku.
    await expect
      .poll(async () => {
        const [a, b] = await Promise.all([visibleState(host.page), visibleState(guest.page)]);
        return a === b ? "zgodne" : `gospodarz: ${a}\ngość: ${b}`;
      }, { timeout: 10_000, intervals: [200] })
      .toBe("zgodne");
    await expect(roomPanel(host.page)).toBeVisible();
    await expect(roomPanel(guest.page)).toBeVisible();
  });

  await test.step("gość „Leave”: gra dalej solo, bez białego ekranu", async () => {
    await roomPanel(guest.page).getByRole("button", { name: "Leave" }).click();
    await expect(roomPanel(guest.page)).toBeHidden({ timeout: 10_000 });
    await waitForHud(guest.page);
    await expect(guest.page.locator("canvas").first()).toBeVisible();
    // Solo: tick lokalny biegnie dalej, więc pasek zasobów się zmienia.
    const before = await visibleState(guest.page);
    await expect.poll(() => visibleState(guest.page), { timeout: 15_000 }).not.toBe(before);
    await expect.poll(() => playerNames(host.page), { timeout: 10_000 }).toEqual(["Gospodarz"]);
  });

  if (STOP_SECONDS !== null) {
    await test.step(`serwer zatrzymany: zatrzymaj „npm run host” (Ctrl+C) w ciągu ${STOP_SECONDS} s`, async () => {
      console.log(`[K5] Zatrzymaj teraz serwer gry (Ctrl+C w oknie „npm run host”). Czekam do ${STOP_SECONDS} s.`);
      await expect(host.page.getByText("The game continues locally as single-player.")).toBeVisible({
        timeout: STOP_SECONDS * 1000,
      });
      await waitForHud(host.page);
      await expect(host.page.locator("canvas").first()).toBeVisible();
    });
  }

  // Jak w K1: zero błędów konsoli. Po zatrzymaniu serwera przeglądarka zgłasza zerwane połączenie WebSocket
  // (oczekiwane), więc w tym kroku pomijamy tylko błędy połączenia z /ws.
  const wsDrop = (e: string) => STOP_SECONDS !== null && /WebSocket connection to .*\/ws.* failed/.test(e);
  expect(host.guard.errors.filter((e) => !wsDrop(e)), host.guard.errors.join("\n")).toEqual([]);
  guest.guard.expectNoErrors();

  await host.context.close();
  await guest.context.close();
});
