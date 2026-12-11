<!--
Notatki wydania v1.0.0 do wklejenia w GitHub Release (tytuł: "Mars Terraform 1.0.0", tag: v1.0.0).
Utworzenie Release to publikacja: decyzja i kliknięcie należą do użytkownika. Poniżej tego komentarza = treść do wklejenia.
-->
# Mars Terraform 1.0.0

First complete version of Mars Terraform, a browser-based 3D strategy game about building and terraforming a colony on Mars. It has a solo campaign, a map generator and co-op multiplayer on a server run by one of the players. No accounts and no cookies: everything is stored in your browser.

## Highlights

- **Solo game (`/mars`):** hexagonal 3D terrain, colony economy with power and pipe networks, building levels, rovers and drones, a 12-technology research tree, terraforming (water, vegetation, atmosphere, weather), colonists with professions and morale, megastructures, 10 quests, 5 story scenarios, and RTS controls with tactical pause and game speed.
- **Map generator (`/generate`):** hex map editor with seeded procedural generation and an AI prompt assistant (with offline fallback); maps export as JSON (schema v2.0) and play in `/mars`.
- **Saves:** colonies and maps are kept in the browser (IndexedDB / localStorage), with export and import of save files.
- **Co-op multiplayer (2–4 players):** one player runs `npm run host`, and the others join with an invite link over LAN or through a tunnel (Cloudflare quick tunnel or ngrok). The server is authoritative, and rooms live only in memory. See [HOSTING.md](https://github.com/develforever/mars-terraform/blob/v1.0.0/HOSTING.md).

## Behaviour change: day cycle

The sun (☀️, solar panel output) is now computed from the simulation tick, so in co-op every player sees the same day. In solo play nothing changes at speed 1. At speeds 2–4, after a pause or after loading a save, the colony has fewer ticks without power than before: on the `mid-game` fixture at speed 4, 156 instead of 322 ticks out of 720. Existing saves load without changes. Details: [CHANGELOG.md](https://github.com/develforever/mars-terraform/blob/v1.0.0/CHANGELOG.md).

## Known limitation

Co-op through a tunnel has been tested with both players on the same computer and the same connection. A test across two devices on different networks (for example a phone on mobile data) is still to be done.

## Quality

697 frontend and 140 backend unit tests, 17 browser end-to-end tests, and lint with zero warnings; all run in CI on every pull request. Release criteria K1–K8 and how each was checked: [.docs/WERSJA-1.0.md](https://github.com/develforever/mars-terraform/blob/v1.0.0/.docs/WERSJA-1.0.md) (Polish).

Full changelog: [CHANGELOG.md](https://github.com/develforever/mars-terraform/blob/v1.0.0/CHANGELOG.md).
