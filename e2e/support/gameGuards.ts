import { expect, type Page } from "@playwright/test";

/**
 * K1/K2 (definicja 1.0): wspólne narzędzia e2e. `guardConsole` zbiera błędy konsoli i nieobsłużone wyjątki strony;
 * `expectNoErrors` zawodzi przy pierwszym z nich (z treścią w komunikacie). Działanie strażnika sprawdza
 * `console-guard.spec.ts` na stronie, która celowo zgłasza błąd.
 */
export interface ConsoleGuard {
  readonly errors: string[];
  expectNoErrors(): void;
}

export const guardConsole = (page: Page): ConsoleGuard => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console.error: ${message.text()}`);
  });
  page.on("pageerror", (error) => {
    errors.push(`pageerror: ${error.message}`);
  });
  return {
    errors,
    expectNoErrors: () => expect(errors, `Błędy w przeglądarce:\n${errors.join("\n")}`).toEqual([]),
  };
};

/** Gra po angielsku (stałe etykiety w testach), bez przypomnienia o kopii zapasowej. */
export const useEnglish = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    window.localStorage.setItem("mars-lang", "en");
  });
};

export interface GameStateView {
  colonyName: string;
  tick: number;
  alive: boolean;
  won: boolean;
  placed: number;
  terraforming: number;
  currentScenarioId: string | null;
}

interface StoreWindow {
  useGameStore?: {
    getState: () => {
      colonyName: string;
      tick: number;
      alive: boolean;
      won: boolean;
      placed: unknown[];
      terraforming: number;
      currentScenarioId: string | null;
      applyEconomyTick: () => void;
    };
    setState: (partial: Record<string, unknown>) => void;
  };
}

export const waitForGame = async (page: Page): Promise<void> => {
  // Pierwsze wejście w nowym kontekście (pusta pamięć podręczna, SwiftShader w CI) bywa wolne.
  await page.waitForURL("**/mars**", { timeout: 45_000 });
  await expect(page.locator(".hud-dock")).toBeVisible({ timeout: 45_000 });
  await page.waitForFunction(() => typeof (window as unknown as StoreWindow).useGameStore !== "undefined");
};

export const readGame = (page: Page): Promise<GameStateView> =>
  page.evaluate(() => {
    const state = (window as unknown as StoreWindow).useGameStore?.getState();
    if (!state) throw new Error("useGameStore not exposed (dev server required)");
    return {
      colonyName: state.colonyName,
      tick: state.tick,
      alive: state.alive,
      won: state.won,
      placed: state.placed.length,
      terraforming: state.terraforming,
      currentScenarioId: state.currentScenarioId,
    };
  });

/** Liczy `count` ticków symulacji przez akcję store'u, z przerwami na render (React i scena 3D dostają klatki). */
export const runTicks = async (page: Page, count: number, batch = 10): Promise<void> => {
  for (let done = 0; done < count; done += batch) {
    const n = Math.min(batch, count - done);
    await page.evaluate((ticks) => {
      const store = (window as unknown as StoreWindow).useGameStore;
      for (let i = 0; i < ticks; i++) store?.getState().applyEconomyTick();
    }, n);
    await page.waitForTimeout(100);
  }
};

export const setGameState = (page: Page, partial: Record<string, unknown>): Promise<void> =>
  page.evaluate((p) => (window as unknown as StoreWindow).useGameStore?.setState(p), partial);
