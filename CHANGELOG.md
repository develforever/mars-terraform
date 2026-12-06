# Changelog

All notable changes to Mars Terraform are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [1.0.0] — not yet released

First complete version: solo campaign, map generator and co-op multiplayer on a server hosted by a player.
Release criteria (K1–K8) and how each is checked: [.docs/WERSJA-1.0.md](.docs/WERSJA-1.0.md).

### Game (`/mars`)
- Hexagonal terrain engine: watertight stepped mesh with chamfered edges, triplanar Mars material with slope-aware rock and frost, cinematic sun and atmosphere, bloom.
- Colony economy: resource deposits with adjacency bonus and depletion, power and pipe networks (minimum spanning forest), building levels 1–3 with rovers (A*) and drones (Bézier).
- Research tree (12 technologies), terraforming with water in craters, vegetation, evolving atmosphere and weather (dust storms, aurora, meteor showers).
- Colonists with professions, morale and life support; megastructures (biosphere dome, atmosphere factory, fusion reactor).
- Campaign: 10 quests, 5 story scenarios, victory and defeat screens with colony analytics and ranks.
- RTS controls: tactical pause, game speed, selection box, unit orders, tactical minimap with threat radar, alien invasions and defence.

### Map generator (`/generate`)
- Hex map editor (terrain, build nodes, resources, spawns, decor), seeded procedural generation, AI prompt assistant with offline fallback.
- Map export/import as JSON schema v2.0 (stable contract, validated with zod); maps play in `/mars`.

### Saves and privacy
- No accounts and no cookies: colonies and maps are stored in the browser (IndexedDB / localStorage) with save-file export and import.
- Privacy page `/privacy`.

### Co-op multiplayer (self-hosted)
- One player runs the game server (`npm run host`): the same Node process serves the game and the WebSocket `/ws`; others join with a link (address + room code) over LAN or a tunnel (Cloudflare quick tunnel / ngrok). Guide: [HOSTING.md](HOSTING.md).
- Server-authoritative rooms in memory: up to 4 players per room, 20 rooms, rate limits, idle timeout, Origin check, security headers and CSP, no player data in logs.
- Snapshots coalesced to at most one per 250 ms plus the tick: a full server uploads about 2.6 MB/s.
- `npm run smoke -- <address>` checks that players can connect to an address.

### Quality
- 692 frontend and 140 backend unit tests (Vitest), 17 browser end-to-end tests (Playwright), lint with 0 errors and 0 warnings; all run in CI on every pull request.
