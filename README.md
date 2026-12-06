# Mars Terraform

**Version 1.0.0** (not yet released) · [Changelog](CHANGELOG.md)

Mars Terraform is an interactive 3D real-time strategy (RTS) and colony simulation game built with React 19, TypeScript, Three.js / React Three Fiber, and Node.js. 

The repository serves as an advanced fullstack and graphics engineering portfolio showcase, demonstrating production-grade software design across 3D procedural rendering, domain-driven simulation logic, AI-assisted tooling, and automated asset pipelines with Blender MCP.

---

## Technical Highlights & Architecture

### 1. Hexagonal Terrain Engine (Three.js / GLSL)
- **Axial Coordinate Grid**: Flat-top axial coordinate system `(q, r)` with configurable map radius ($R=20$, hex size $1.2$).
- **Watertight Step-Mesh with Chamfer**: Custom procedural geometry generation (`TerrainMeshBuilder.ts`, `CliffBuilder.ts`) eliminating cracks and T-junctions between discrete elevation tiers (`worldY` levels $0.0$ through $4.0$).
- **Triplanar Slope PBR Shader (`SlopeMaterial.ts`)**: Custom shader with 2K Mars surface modulation, slope-based rock face projection on cliffs, elevation-based frost, and compatibility with Cineon Tone Mapping and HDR Bloom.
- **3D A* Pathfinding (`HexPathfindingService.ts`)**: Multi-tier pathfinding algorithm respecting elevation limits, cliff traversability, and dynamic flood water levels.

### 2. Map Generator & AI Assistant (`/generate`)
- **Map Editor**: Suite for painting biomes, configuring spawn points, build footprints, resource deposits, and decorative scatter.
- **NLP AI Assistant (`AIMapGeneratorService.ts`)**: Natural language prompt processing transforming Polish and English instructions into deterministic map mutations validated via Zod (`MapExportJSON v2.0` contract).
- **Procedural Synthesis**: 4-octave fractal Brownian motion (fBm) noise with persistent seeds for mountains, cratering, and mineral distributions.
- **Map Library**: maps stored in the browser (IndexedDB) with JSON export/import (schema v2.0, validated with zod).

### 3. Simulation, Logistics & Combat (`/mars`)
- **Infrastructure Graph (`BuildingConnectionService.ts`)**: Minimum Spanning Forest (MSF) via Disjoint Set Union (DSU) for power conduits and water pipelines up to radius $R \le 4$.
- **Building Progression & 3D Units**:
  - *Tier 1*: Stationary extraction.
  - *Tier 2*: Ground rovers (`rover.glb`, `rover_combat.glb`) navigating via 3D A* pathfinding.
  - *Tier 3*: Aerial drones (`craft_miner.glb`, `drone_repair.glb`) flying over cliffs via 3D Bézier curves.
- **Resource Depletion & Adjacency**: Mineral and ice deposit extraction with adjacency efficiency multipliers ($+50\%$ per neighboring deposit) and difficulty-scaled depletion rates.
- **Alien Defense Subsystem**: Dynamic alien swarm pathfinding around cliffs targeting the colony core, countered by defensive turrets.
- **Technology Tree**: 12 research nodes across 6 categories driven by Research Points (RP) produced by Laboratories.
- **Dynamic Water Bodies**: Height-based water table simulation (`WaterHexMesh.tsx`, `WaterMaterial.ts`) with wave vertex shaders, foam depth calculation, and dynamic pathfinding obstruction.

### 4. Blender MCP Automation Pipeline
- **Project Library**: `mars-terraform.blend` containing 504 objects and 153 categorized modular assets.
- **Headless MCP Tooling**: Integration with Blender 5.1.1 via Model Context Protocol (`localhost:9876`).
- **Automated Kitbashing**: Procedural generation of building upgrades (`_lvl2.glb`, `_lvl3.glb`), combat units, and points of interest (`poi_abandoned_lab.glb`, `poi_alien_hive.glb`, `poi_crashed_freighter.glb`).
- **LOD Generation**: Automated mesh decimation (~$65\%$ triangle reduction) generating 26 `_lod1.glb` assets integrated with distance-based `<Detailed>` switching in R3F.
- **Batch Icon Renderer**: Automated isometric 3D thumbnail rendering (128x128 WebP) to `public/icons/`.

---

## Tech Stack

### Frontend
- **Core**: React 19, TypeScript (strict mode, zero `any`)
- **3D Graphics**: Three.js, React Three Fiber (`@react-three/fiber`), `@react-three/drei`, `@react-three/postprocessing`
- **State Management**: Zustand (immutable updates, selector-based consumption)
- **Styling**: TailwindCSS 4, Custom Shaders (GLSL)
- **Testing**: Vitest, React Testing Library (692 tests), Playwright end-to-end (17 tests)

### Backend (game server, optional)
- **Runtime**: Node.js, Express 5, TypeScript, WebSocket (`ws`)
- **Role**: serves the game and co-op rooms for a player who hosts a game (`npm run host`); no database, no accounts
- **Testing**: Vitest backend suite (140 tests), including a full-server load test

The game itself runs entirely in the browser: saves and maps are stored locally, there are no accounts and no cookies.

---

## Available Routes

| Route | Purpose |
|---|---|
| `/` | Start scene with interactive 3D Mars globe, Mie scattering atmosphere, and game setup |
| `/mars` | Main real-time strategic gameplay and terraforming simulation |
| `/generate` | Hexagonal map generator and editor with AI prompt assistant and 3D preview |
| `/privacy` | Privacy information (no accounts, no cookies; co-op hosted by players) |

---

## Getting Started

### Prerequisites
- Node.js 20+
- npm 10+
- *(Optional for 3D asset automation)*: Blender 5.1.1 with `blender-mcp` add-on

### Installation
```bash
npm ci
```

### Development
```bash
# Run both Frontend and Backend concurrently
npm run dev

# Or run separately
npm run dev:front  # Vite dev server on http://localhost:5174
npm run dev:back   # Node game server on http://localhost:3000 (/api/health, /ws)
```

### Multiplayer (host your own server)
```bash
npm run host                      # build + start the game server (page + WebSocket /ws)
npm run smoke -- <public-address> # check that players can connect (LAN or tunnel)
```
Co-op games run on a server started by one of the players. LAN, tunnels (Cloudflare / ngrok) and inviting players: [HOSTING.md](HOSTING.md) (Polish).

### Tests and Verification
```bash
npm run test       # Unit tests: frontend (692) + backend (140)
npm run test:e2e   # Browser end-to-end tests (Playwright, 17); starts its own dev servers
npm run lint       # ESLint static analysis (0 errors, 0 warnings)
npm run build      # Production build (backend bundle + client bundle)
```

---

## Engineering Standards

- **Test Coverage**: 832 unit tests and 17 end-to-end tests, all run in CI on every pull request.
- **Zero Lint Violations**: Clean ESLint configuration under strict TypeScript rules.
- **Modal & Popover Dismiss Rule**: All modal dialogs, popovers, and inspector overlays provide an explicit `✕` close button and support backdrop click and `Escape` key dismissal.
- **Centralized Configuration**: All environment variables and backend endpoints are accessed exclusively through `src_backend/config.ts` and frontend configuration constants.
