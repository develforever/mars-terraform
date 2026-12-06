import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGameStore } from "../useGameStore";
import { LocalSaveService, LOCAL_SAVE_STORAGE_KEY } from "../../service/localSaveService";
import { createSeededRng } from "../../../domain/random/Rng";
import { dayPhase, sunFactorAt } from "../../../domain/simulation/DayCycle";
import legacySave from "../../service/__tests__/fixtures/legacy-save-sun-v1.json";

/** Cykl dnia z ticka a zapisy: faza dnia zależy tylko od ticka, nie od chwili wczytania ani pola `sun` zapisu. */
describe("cykl dnia (☀️) a zapisy gry", () => {
  beforeEach(() => {
    localStorage.clear();
    useGameStore.getState().resetGame();
    const rng = createSeededRng(11);
    vi.spyOn(Math, "random").mockImplementation(() => rng());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const tickN = (n: number): void => {
    for (let i = 0; i < n; i += 1) useGameStore.getState().applyEconomyTick();
  };

  it("wczytanie zapisu w ticku T daje tę samą fazę dnia co gra ciągła w ticku T", () => {
    useGameStore.getState().startNewGame("Ciągła", "normal", "exploration", null, 7);
    useGameStore.setState({ isPaused: false });
    tickN(130);
    const atSave = useGameStore.getState();
    expect(LocalSaveService.saveLocal(atSave)).toBe(true);

    // Gra ciągła biegnie dalej (prędkość 4, nie wpływa na fazę).
    useGameStore.getState().setGameSpeed(4);
    tickN(60);
    const continuous = useGameStore.getState();

    // Wczytanie w innej chwili (inna gra w międzyczasie) i te same 60 ticków.
    useGameStore.getState().resetGame();
    expect(useGameStore.getState().resumeLocalGame()).toBe(true);
    const loaded = useGameStore.getState();
    expect(loaded.tick).toBe(atSave.tick);
    expect(loaded.sun).toBe(atSave.sun);
    expect(dayPhase(loaded.tick)).toBe(dayPhase(atSave.tick));
    tickN(60);
    const resumed = useGameStore.getState();
    expect(resumed.tick).toBe(continuous.tick);
    expect(resumed.sun).toBe(continuous.sun);
    expect(dayPhase(resumed.tick)).toBe(dayPhase(continuous.tick));
  });

  it("stary zapis (pole sun z zegara renderu) wczytuje się bez błędu, ☀️ z ticka zapisu", () => {
    const errors = vi.spyOn(console, "error");
    const warnings = vi.spyOn(console, "warn");
    localStorage.setItem(LOCAL_SAVE_STORAGE_KEY, JSON.stringify(legacySave));

    expect(useGameStore.getState().resumeLocalGame()).toBe(true);
    const state = useGameStore.getState();
    expect(state.colonyName).toBe("Stara Kolonia");
    expect(state.tick).toBe(95);
    expect(legacySave.sun).toBe(0.73);
    expect(state.sun).toBe(sunFactorAt(95));

    useGameStore.setState({ isPaused: false });
    tickN(1);
    expect(useGameStore.getState().alive).toBe(true);
    expect(useGameStore.getState().sun).toBe(sunFactorAt(96));
    expect(errors).not.toHaveBeenCalled();
    expect(warnings).not.toHaveBeenCalled();
  });
});
