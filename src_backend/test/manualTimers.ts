/**
 * Ręczne timery do testów `RoomManager` (F9-T8): opóźnione snapshoty uruchamia `advanceTo` razem ze sztucznym zegarem,
 * bez prawdziwego `setTimeout`.
 */
export class ManualTimers {
  private nextId = 1;
  private readonly pending = new Map<number, { at: number; callback: () => void }>();
  private readonly clock: { now: number };

  constructor(clock: { now: number }) {
    this.clock = clock;
  }

  readonly setTimer = (callback: () => void, delayMs: number): unknown => {
    const id = this.nextId++;
    this.pending.set(id, { at: this.clock.now + delayMs, callback });
    return id;
  };

  readonly clearTimer = (handle: unknown): void => {
    this.pending.delete(handle as number);
  };

  get size(): number {
    return this.pending.size;
  }

  /** Przesuwa zegar do `time`, uruchamiając po drodze należne timery w kolejności czasu. */
  advanceTo(time: number): void {
    for (;;) {
      let nextId: number | null = null;
      let nextAt = Number.POSITIVE_INFINITY;
      for (const [id, timer] of this.pending) {
        if (timer.at <= time && timer.at < nextAt) {
          nextAt = timer.at;
          nextId = id;
        }
      }
      if (nextId === null) break;
      const timer = this.pending.get(nextId);
      this.pending.delete(nextId);
      this.clock.now = Math.max(this.clock.now, nextAt);
      timer?.callback();
    }
    this.clock.now = Math.max(this.clock.now, time);
  }
}
