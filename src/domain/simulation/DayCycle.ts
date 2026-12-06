/**
 * Cykl dnia liczony z ticka symulacji (nie z zegara renderu). Ten sam kod liczy nasłonecznienie
 * w grze solo i na serwerze gry sieciowej, więc ten sam tick daje to samo ☀️ u wszystkich graczy
 * i ten sam wynik ekonomii niezależnie od prędkości gry, pauzy i FPS.
 */

/** Długość doby w tickach (przy prędkości 1 tick = 1 s, jak dawne 180 s zegara renderu). */
export const DAY_TICKS = 180;

/** Faza doby 0..1 (0 = świt, 0.25 = południe, 0.75 = północ). Przyjmuje też ułamkowy tick (interpolacja renderu). */
export const dayPhase = (tick: number): number => {
  const phase = (tick % DAY_TICKS) / DAY_TICKS;
  return phase < 0 ? phase + 1 : phase;
};

/** Kąt słońca na orbicie (rad): −π/2 o świcie, rośnie przez dobę. */
export const sunAngle = (tick: number): number => dayPhase(tick) * Math.PI * 2 - Math.PI / 2;

/** Nasłonecznienie 0..1 (0 w nocy, 1 w południe) - mnożnik produkcji paneli w `EconomyService`. */
export const sunFactorAt = (tick: number): number => Math.max(0, Math.sin(dayPhase(tick) * Math.PI * 2));
