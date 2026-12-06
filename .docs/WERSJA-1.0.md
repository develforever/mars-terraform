# Mars Terraform 1.0 — robocza definicja wydania

Status: **obowiązująca** od 2026-12-06. Zaproponowana przez wykonawcę; użytkownik potwierdził ją słowami
„definicja 1.0 ok, kontynuuj projekty” (2026-12-06, **przekazane przez nadzorcę**, sesja „Analiza projektów i sesji Claude”).
Zmiana kryteriów = decyzja użytkownika (kierunek projektu).

1.0 = każde kryterium poniżej spełnione i sprawdzone tak, jak opisuje kolumna „Jak sprawdzić”.

| ID | Kryterium | Jak sprawdzić | Status (2026-12-06) |
|----|-----------|---------------|---------------------|
| K1 | Gra solo działa w każdym z 5 scenariuszy, od startu do ekranu zwycięstwa lub porażki, bez błędów w konsoli | e2e (Playwright): smoke każdego z 5 scenariuszy (start, ok. 60 ticków na maks. prędkości, zero błędów konsoli) + 1 e2e dochodzące do ekranu zwycięstwa (stan z fiksturą dev). Pełne ręczne przejścia nie są wymagane | SPEŁNIONE (2026-12-06): `e2e/k1-solo.spec.ts` w CI (job `E2E (Playwright)`), strażnik konsoli sprawdzony `e2e/console-guard.spec.ts` |
| K2 | Zapis i odczyt kolonii (IndexedDB) oraz eksport/import pliku zapisu działają w przeglądarce | e2e: zapis → odświeżenie → „Kontynuuj”; eksport pliku → import → ten sam stan | SPEŁNIONE (2026-12-06): `e2e/k2-saves.spec.ts` w CI |
| K3 | Generator `/generate`: mapa z ziarna, eksport JSON v2.0, gra na tej mapie w `/mars` | testy jednostkowe round-trip v2.0 + integracja w `/mars` | SPEŁNIONE |
| K4 | Kooperacja 2–4 graczy w LAN: pokój, dołączenie linkiem, synchronizacja komend, wyjście i powrót do solo | test w przeglądarce w LAN + `npm run smoke` (F9-T5, F9-T7) | SPEŁNIONE |
| K5 | Kooperacja przez tunel (Cloudflare quick tunnel albo ngrok) w przeglądarce na 2 urządzeniach | warunki z `HOSTING.md` §8; **zmiana sposobu (2026-12-06):** wykonanie na jednej maszynie przez tunel, przez nadzorcę, spec `e2e/k5-tunnel.spec.ts` (zob. niżej) | SPEŁNIONE (2026-12-06, wykonał nadzorca na jednej maszynie przez ngrok; z ograniczeniem niżej). Powtórka po naprawie wspólnego cyklu dnia (☀️): ZALICZONA (2026-12-06, ok. 18:20, `9be7310`) |
| K6 | Pełny serwer (20 pokoi × 4 graczy, każdy gracz 5 komend/s): tick wszystkich pokoi p95 < 250 ms, snapshot < 256 KB, **wysyłka gospodarza ≤ 4 MB/s** | `roomLoad.test.ts` (CI) | SPEŁNIONE po F9-T8: 2,6 MB/s (przed 10,9 MB/s), p95 ticka ok. 4–6 ms |
| K7 | Bramka jakości na `main`: lint 0 błędów i 0 ostrzeżeń, `tsc`, testy front i back, build, CI zielone | GitHub Actions | SPEŁNIONE |
| K8 | Wydanie: wersja `1.0.0` w `package.json`, `CHANGELOG.md`, aktualne `README.md` i `HOSTING.md`, tag `v1.0.0` | przegląd PR; tag i publikacja = użytkownik | SPEŁNIONE (2026-12-06): `1.0.0`, `CHANGELOG.md` z datą wydania, README i HOSTING aktualne; tag `v1.0.0` na `00e892d` utworzony i wypchnięty na polecenie użytkownika. GitHub Release: decyzja użytkownika (notatki: `.docs/release-notes-v1.0.0.md`) |

## Kolejność (decyzja z pełnomocnictwa, 2026-12-06)

1. F9-T8: łączenie snapshotów + nazwa kolonii gościa (K6). Zrobione.
2. e2e Playwright dla K1 i K2 (uruchamiane w CI na GitHubie). Zrobione.
3. Przygotowanie K8 na gałęzi, bez tagu i bez publikacji. Zrobione.
4. K5 (wykonał nadzorca na jednej maszynie, zaliczone dwukrotnie), potem tag `v1.0.0` (użytkownik). Zrobione 2026-12-06.

K5 i tag `v1.0.0` należą do użytkownika.

### K5: wykonanie na jednej maszynie (2026-12-06)

„Wykonanie na jednej maszynie przez tunel, przez nadzorcę — polecenie użytkownika 2026-12-06, przekazane przez nadzorcę”.
To zmiana sposobu sprawdzenia K5 względem „2 urządzenia w różnych sieciach”. Polecenie użytkownika przekazał nadzorca;
w sesji wykonawcy nie było potwierdzone wprost.

Narzędzie: `e2e/k5-tunnel.spec.ts` (Playwright, pomijany bez `K5_BASE_URL`, więc nie biega w CI). Gospodarz i gość
to dwa niezależne konteksty przeglądarki (osobne ciasteczka i pamięć), test sprawdza warunki z `HOSTING.md` §8 przez
interfejs gry.

**Ograniczenie:** ruch idzie przez internet (tunel), ale oba końce są na tym samym komputerze i tym samym łączu.
Test nie sprawdza urządzenia mobilnego, innej przeglądarki/systemu ani innej sieci (NAT, sieć komórkowa).

**Wynik (2026-12-06, ok. 17:45): ZALICZONE.** Wykonał nadzorca, main = `09f2a26`, build produkcyjny (`npm run host`, port 3000),
tunel ngrok 3.39 (plan darmowy). `npm run smoke` przez adres tunelu: OK. `e2e/k5-tunnel.spec.ts` (`K5_STOP_SECONDS=90`,
150 s gry): 1 passed (3,7 min), z krokiem zatrzymania serwera, zero błędów konsoli. Porównanie rozjazdu bez ☀️ i nazwy
kolonii (nasłonecznienie nie było wspólne; naprawa jako osobne zadanie, potem powtórka K5).

**Powtórka (2026-12-06, ok. 18:20): ZALICZONA.** Po naprawie wspólnego cyklu dnia (PR #30), main = `9be7310`, ten sam sposób
(nadzorca, `npm run host`, ngrok plan darmowy, jedna maszyna). `npm run smoke`: OK. `e2e/k5-tunnel.spec.ts`: 1 passed (3,7 min),
z ☀️ w porównaniu rozjazdu (wykluczona tylko nazwa kolonii gościa) i z krokiem zatrzymania serwera. Ograniczenie jak wyżej.
