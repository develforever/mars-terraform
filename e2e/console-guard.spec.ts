import { expect, test } from "@playwright/test";
import { guardConsole } from "./support/gameGuards";

/**
 * Strażnik konsoli musi realnie zawodzić (warunek nadzorcy dla K1): strona celowo zgłasza `console.error`
 * i nieobsłużony wyjątek, a `expectNoErrors` ma rzucić błąd asercji z ich treścią.
 */
test("strażnik konsoli wykrywa console.error i nieobsłużony wyjątek", async ({ page }) => {
  const guard = guardConsole(page);
  await page.goto("/");
  guard.expectNoErrors();

  await page.evaluate(() => {
    console.error("celowy błąd e2e");
    setTimeout(() => {
      throw new Error("celowy wyjątek e2e");
    }, 0);
  });
  await expect.poll(() => guard.errors.length).toBe(2);
  expect(guard.errors).toEqual(["console.error: celowy błąd e2e", "pageerror: celowy wyjątek e2e"]);
  expect(() => guard.expectNoErrors()).toThrow(/celowy błąd e2e[\s\S]*celowy wyjątek e2e/);
});
