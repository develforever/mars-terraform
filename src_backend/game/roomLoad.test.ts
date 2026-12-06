import { performance } from "perf_hooks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerMessage } from "../../src/domain/network/NetworkProtocol";
import { ManualTimers } from "../test/manualTimers";
import { heavyRoomMessage } from "../test/roomFixture";
import { DEFAULT_ROOM_MANAGER_OPTIONS, RoomManager, type PlayerConnection } from "./RoomManager";

/**
 * Testy obciążeniowe pokoi (F9-T6): pełny serwer wg limitów D7 (20 pokoi × 4 graczy) z ciężkim stanem
 * (mapa promienia 20, 30 budynków późnej gry). Budżet: tick wszystkich pokoi + snapshoty mieszczą się
 * z dużym zapasem w okresie ticka (1 s, D4). Progi są luźne (CI), pomiar: `LOAD_TEST_REPORT=1`.
 */

const TICK_MS = 1000;
/** Tick wszystkich pokoi musi zająć mniej niż ta część okresu ticka (zapas na I/O i wolniejsze maszyny). */
const TICK_BUDGET_MS = TICK_MS / 4;
/** Snapshot jest wysyłany co tick każdemu graczowi (D4); górna granica rozmiaru jednej wiadomości. */
const SNAPSHOT_BUDGET_BYTES = 256 * 1024;
/**
 * K6 (definicja 1.0, F9-T8): wysyłka gospodarza przy pełnym serwerze (20 pokoi × 4 graczy), gdy każdy gracz
 * wysyła komendy z maksymalną dozwoloną częstotliwością (5/s). Pomiar: przed F9-T8 10,9 MB/s (21 snapshotów/s
 * na pokój), po 2,6 MB/s (5/s). Próg 4 MB/s zostawia zapas na cięższy stan późnej gry.
 */
const HOST_UPLOAD_BUDGET_BYTES_PER_S = 4 * 1024 * 1024;

class CountingConnection implements PlayerConnection {
  bytes = 0;
  readonly messages: ServerMessage[] = [];
  private readonly keep: boolean;

  constructor(keep = false) {
    this.keep = keep;
  }

  send(data: string): void {
    this.bytes += data.length;
    if (this.keep) this.messages.push(JSON.parse(data) as ServerMessage);
  }

  close(): void {}
}

const report = (label: string, values: Record<string, number | string>): void => {
  if (process.env.LOAD_TEST_REPORT) console.info(`[load] ${label}`, values);
};

describe("obciążenie pokoi (F9-T6)", () => {
  const clock = { now: 0 };
  let timers: ManualTimers;
  let rooms: RoomManager;

  const createRooms = (options: ConstructorParameters<typeof RoomManager>[0] = {}) =>
    new RoomManager({ now: () => clock.now, setTimer: timers.setTimer, clearTimer: timers.clearTimer, ...options });

  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    clock.now = 0;
    timers = new ManualTimers(clock);
    rooms = createRooms();
  });

  afterEach(() => {
    rooms.closeAll();
    vi.restoreAllMocks();
  });

  const fillServer = () => {
    const players: CountingConnection[][] = [];
    for (let r = 0; r < DEFAULT_ROOM_MANAGER_OPTIONS.maxRooms; r++) {
      const host = new CountingConnection(true);
      rooms.handleMessage(host, heavyRoomMessage(`Host ${r}`));
      const joined = host.messages.find((m) => m.type === "room_joined");
      if (joined?.type !== "room_joined") throw new Error("room not created");
      const room = [host];
      for (let p = 1; p < DEFAULT_ROOM_MANAGER_OPTIONS.maxPlayersPerRoom; p++) {
        const guest = new CountingConnection();
        rooms.handleMessage(guest, { type: "join_room", code: joined.code, nickname: `Gracz ${p}` });
        room.push(guest);
      }
      players.push(room);
    }
    return players;
  };

  it("pełny serwer (20 pokoi × 4 graczy, minuta gry z komendami) mieści się w budżecie ticka", () => {
    const players = fillServer();
    expect(rooms.roomCount).toBe(DEFAULT_ROOM_MANAGER_OPTIONS.maxRooms);

    const ticks = 60;
    const tickTimes: number[] = [];
    for (let t = 0; t < ticks; t++) {
      clock.now += TICK_MS;
      // Każdy gracz wysyła komendę co tick (w limicie 5/s): przełączenie zasilania budynku.
      for (const room of players) {
        room.forEach((connection, index) => {
          rooms.handleMessage(connection, {
            type: "command",
            command: { type: "toggle_building_power", buildingId: `heavy-${index + 2}` },
          });
        });
      }
      const start = performance.now();
      rooms.tickAll();
      tickTimes.push(performance.now() - start);
    }

    const host = players[0][0];
    const snapshots = host.messages.filter((m) => m.type === "snapshot");
    const lastSnapshot = snapshots[snapshots.length - 1];
    if (lastSnapshot?.type !== "snapshot") throw new Error("no snapshot");
    const snapshotBytes = JSON.stringify(lastSnapshot).length;
    const sorted = [...tickTimes].sort((a, b) => a - b);
    const average = tickTimes.reduce((sum, v) => sum + v, 0) / ticks;
    const p95 = sorted[Math.floor(ticks * 0.95)];
    const bytesPerPlayerPerSecond = players[0][1].bytes / ticks;

    report("full server", {
      rooms: rooms.roomCount,
      avgTickMs: average.toFixed(1),
      p95TickMs: p95.toFixed(1),
      snapshotKB: (snapshotBytes / 1024).toFixed(1),
      perPlayerKBps: (bytesPerPlayerPerSecond / 1024).toFixed(1),
    });

    expect(lastSnapshot.state.tick).toBeGreaterThanOrEqual(ticks);
    expect(lastSnapshot.state.alive).toBe(true);
    // Każda komenda w limicie przyjęta. Komendy przyszły naraz tuż przed tickiem: pierwsza daje snapshot od razu,
    // pozostałe łączy snapshot ticka (F9-T8), więc 2 snapshoty na tick zamiast 5.
    expect(host.messages.some((m) => m.type === "error")).toBe(false);
    expect(snapshots.length).toBe(ticks * 2);
    expect(p95).toBeLessThan(TICK_BUDGET_MS);
    expect(snapshotBytes).toBeLessThan(SNAPSHOT_BUDGET_BYTES);
  });

  /** Minuta gry: każdy gracz wysyła 5 komend/s (limit), równomiernie i z przesunięciem między graczami. */
  const measureHostUpload = (snapshotThrottleMs: number) => {
    rooms.closeAll();
    rooms = createRooms({ snapshotThrottleMs });
    const players = fillServer();
    const all = players.flat();
    const bytesBefore = all.reduce((sum, c) => sum + c.bytes, 0);
    const seconds = 60;
    const perSecond = DEFAULT_ROOM_MANAGER_OPTIONS.commandsPerSecond;
    const start = clock.now;
    for (let second = 0; second < seconds; second++) {
      const base = start + second * TICK_MS;
      for (let k = 0; k < perSecond; k++) {
        players[0].forEach((_, index) => {
          const at = base + k * (TICK_MS / perSecond) + index * (TICK_MS / perSecond / players[0].length);
          timers.advanceTo(at);
          for (const room of players) {
            rooms.handleMessage(room[index], {
              type: "command",
              command: { type: "toggle_building_power", buildingId: `heavy-${index + 2}` },
            });
          }
        });
      }
      timers.advanceTo(base + TICK_MS);
      rooms.tickAll();
    }
    const errors = all.flatMap((c) => c.messages).filter((m) => m.type === "error").length;
    const bytes = all.reduce((sum, c) => sum + c.bytes, 0) - bytesBefore;
    const hostMessages = players[0][0].messages;
    return {
      bytesPerSecond: bytes / seconds,
      snapshotsPerSecond: hostMessages.filter((m) => m.type === "snapshot").length / seconds,
      errors,
    };
  };

  it("K6: łączenie snapshotów ogranicza wysyłkę gospodarza przy pełnym serwerze i maks. liczbie komend", () => {
    const before = measureHostUpload(0);
    const after = measureHostUpload(DEFAULT_ROOM_MANAGER_OPTIONS.snapshotThrottleMs);
    const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(2);
    report("host upload, 20 rooms x 4 players, 5 cmd/s each", {
      beforeMBps: mb(before.bytesPerSecond),
      afterMBps: mb(after.bytesPerSecond),
      beforeSnapshotsPerS: before.snapshotsPerSecond.toFixed(1),
      afterSnapshotsPerS: after.snapshotsPerSecond.toFixed(1),
    });

    // Wszystkie komendy w limicie przyjęte w obu wariantach (host dostał też snapshoty z dołączenia gości).
    expect(before.errors).toBe(0);
    expect(after.errors).toBe(0);
    // Bez łączenia: snapshot po każdej z 20 komend pokoju + tick. Z łączeniem: najwyżej co 250 ms + tick.
    expect(before.snapshotsPerSecond).toBeGreaterThanOrEqual(20);
    // + 1 na minutę: snapshot ostatniego okna przed końcem pomiaru.
    expect(after.snapshotsPerSecond).toBeLessThanOrEqual(1000 / DEFAULT_ROOM_MANAGER_OPTIONS.snapshotThrottleMs + 1 + 1 / 60);
    expect(after.bytesPerSecond).toBeLessThan(before.bytesPerSecond / 3);
    expect(after.bytesPerSecond).toBeLessThan(HOST_UPLOAD_BUDGET_BYTES_PER_S);
  });

  it("zalew komendami jednego gracza jest ucinany limitem i nie blokuje innych", () => {
    const [[host, guest]] = fillServer();
    const before = guest.bytes;
    const flooder = host;
    const errorsBefore = flooder.messages.filter((m) => m.type === "error").length;

    const floodSize = 200;
    const start = performance.now();
    for (let i = 0; i < floodSize; i++) {
      rooms.handleMessage(flooder, { type: "command", command: { type: "toggle_building_power", buildingId: "heavy-2" } });
    }
    const floodMs = performance.now() - start;

    const limited = flooder.messages.filter((m) => m.type === "error" && m.error === "rate_limited").length;
    report("flood", { commands: floodSize, rateLimited: limited, floodMs: floodMs.toFixed(1) });
    // Zapas (burst) przyjęty, reszta odrzucona bez symulacji i bez rozsyłania snapshotów.
    expect(limited - errorsBefore).toBe(floodSize - DEFAULT_ROOM_MANAGER_OPTIONS.commandBurst);
    // Pozostali gracze dostali tylko snapshoty przyjętych komend (burst), nie 200.
    const afterFlood = guest.bytes;
    expect(afterFlood).toBeGreaterThan(before);

    // Inny gracz w tym samym pokoju nadal ma swój limit: jego komenda przechodzi i rozsyła snapshot
    // (zbiorczy na końcu okna 250 ms, F9-T8).
    const hostBytes = flooder.bytes;
    rooms.handleMessage(guest, { type: "command", command: { type: "toggle_building_power", buildingId: "heavy-3" } });
    timers.advanceTo(clock.now + DEFAULT_ROOM_MANAGER_OPTIONS.snapshotThrottleMs);
    expect(flooder.bytes).toBeGreaterThan(hostBytes);

    // Po sekundzie limit odnawia się (5/s).
    clock.now += TICK_MS;
    const limitedBefore = limited;
    rooms.handleMessage(flooder, { type: "command", command: { type: "toggle_building_power", buildingId: "heavy-2" } });
    expect(flooder.messages.filter((m) => m.type === "error" && m.error === "rate_limited").length).toBe(limitedBefore);
  });

  it("21. pokój i 5. gracz są odrzucane bez wpływu na istniejące pokoje", () => {
    const players = fillServer();
    const extraHost = new CountingConnection(true);
    rooms.handleMessage(extraHost, heavyRoomMessage("Nadmiar"));
    expect(extraHost.messages).toContainEqual({ type: "error", error: "server_full" });

    const joined = players[0][0].messages.find((m) => m.type === "room_joined");
    if (joined?.type !== "room_joined") throw new Error("room not created");
    const fifth = new CountingConnection(true);
    rooms.handleMessage(fifth, { type: "join_room", code: joined.code, nickname: "Piąty" });
    expect(fifth.messages).toContainEqual({ type: "error", error: "room_full" });
    expect(rooms.roomCount).toBe(DEFAULT_ROOM_MANAGER_OPTIONS.maxRooms);
  });
});
