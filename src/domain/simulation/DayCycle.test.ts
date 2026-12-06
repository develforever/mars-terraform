import { beforeEach, describe, expect, it, vi } from "vitest";
import { useGameStore } from "../../application/store/useGameStore";
import { createSeededRng } from "../random/Rng";
import { hexGridWireSchema, initialRoomStateSchema } from "../network/NetworkProtocol";
import { createRoomState, stepRoomState, toRoomStart, toSnapshot } from "../network/RoomState";
import { DAY_TICKS, dayPhase, sunFactorAt } from "./DayCycle";

/** ☀️ liczone z ticka: ten sam tick = to samo nasłonecznienie na serwerze gry i w przeglądarce. */
describe("cykl dnia z ticka symulacji", () => {
  beforeEach(() => {
    useGameStore.getState().resetGame();
    useGameStore.getState().startNewGame("Dzień", "normal", "exploration");
  });

  it("krzywa doby: świt 0, południe 1, noc 0, okres DAY_TICKS", () => {
    expect(sunFactorAt(0)).toBe(0);
    expect(sunFactorAt(DAY_TICKS / 4)).toBeCloseTo(1, 10);
    expect(sunFactorAt((DAY_TICKS * 3) / 4)).toBe(0);
    for (const tick of [1, 17, 90, 133, 179]) expect(sunFactorAt(tick + DAY_TICKS * 5)).toBeCloseTo(sunFactorAt(tick), 10);
    expect(dayPhase(-1)).toBeCloseTo((DAY_TICKS - 1) / DAY_TICKS, 10);
  });

  it("serwer (stepRoomState) i klient solo (applyEconomyTick) dają to samo ☀️ dla tego samego ticka", () => {
    const start = JSON.parse(JSON.stringify(toRoomStart(useGameStore.getState())));
    let room = createRoomState(initialRoomStateSchema.parse(start.state), hexGridWireSchema.parse(start.hexGrid));
    const rng = createSeededRng(3);
    const spy = vi.spyOn(Math, "random").mockImplementation(() => rng());

    // Prędkość gry nie zmienia cyklu: liczy się tick, nie czas.
    useGameStore.getState().setGameSpeed(4);
    useGameStore.setState({ isPaused: false });
    const serverRng = createSeededRng(3);
    for (let i = 0; i < DAY_TICKS + 45; i += 1) {
      useGameStore.getState().applyEconomyTick();
      room = stepRoomState(room, serverRng);
      const client = useGameStore.getState();
      expect(client.tick).toBe(room.tick);
      expect(client.sun).toBe(room.sun);
      expect(room.sun).toBe(sunFactorAt(room.tick));
    }
    spy.mockRestore();
  });

  it("gość dostaje ☀️ serwera w snapshocie, zamiast liczyć je z własnego zegara", () => {
    const start = JSON.parse(JSON.stringify(toRoomStart(useGameStore.getState())));
    const hexGrid = hexGridWireSchema.parse(start.hexGrid);
    let room = createRoomState(initialRoomStateSchema.parse(start.state), hexGrid);
    const wire = () => JSON.parse(JSON.stringify(toSnapshot(room)));
    useGameStore.getState().enterNetworkGame({ hexGrid, snapshot: wire(), sink: () => {}, keepLocalWorld: true });

    const rng = createSeededRng(5);
    for (let i = 0; i < 40; i += 1) room = stepRoomState(room, rng);
    useGameStore.getState().applyNetworkSnapshot(wire());
    expect(useGameStore.getState().tick).toBe(room.tick);
    expect(useGameStore.getState().sun).toBe(sunFactorAt(room.tick));
  });
});
