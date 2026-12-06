import { create } from "zustand";
import { devtools } from "zustand/middleware";
import type { PlacedBuilding } from "../../domain/entities/Building";
import type { Resources, ResourceCapacity, ResourceDelta } from "../../domain/entities/Resources";
import { INITIAL_COLONY_STATE } from "../../domain/entities/Colony";
import { BUILDING_DEFINITIONS } from "../../domain/config/buildings";
import { EMERGENCY_LIFE_SUPPORT_DEFAULT_SECONDS, type EmergencyLifeSupportState } from "../../domain/services/EconomyService";
import { WeatherService } from "../../domain/services/WeatherService";
import type { WeatherState } from "../../domain/services/WeatherService";
import { TerraformingService } from "../../domain/services/TerraformingService";
import type { DifficultyLevel } from "../../domain/services/TerraformingService";
import { useDebugStore } from "./useDebugStore";
import { useUIStore } from "./useUIStore";
import type { GameMode } from "../../domain/services/GameModeService";
import { AlienService, INITIAL_ALIEN_STATE } from "../../domain/services/AlienService";
import type { AlienState, AlienShip, AlienGroundUnit } from "../../domain/entities/Alien";
import { colonySaveService } from "../service/colonySaveService";
import { HexGrid } from "../../presentation/generator/hex/HexGrid";
import { applyProceduralTerrain } from "../../presentation/generator/terrain/ProceduralTerrain";
import { generateResources, generateDecor, generateSpawns } from "../../presentation/generator/terrain/ProceduralPlacement";
import { hexToWorld } from "../../presentation/generator/hex/HexMath";
import type { MapExportJSON, ResourceNode, DecorItem } from "../../domain/mapEditorTypes";
import { TECH_IDS } from "../../domain/config/technologies";
import type { QuestState } from "../../domain/entities/Quest";
import { QuestService } from "../../domain/services/QuestService";
import type { Scenario } from "../../domain/entities/Scenario";
import { ScenarioService } from "../../domain/services/ScenarioService";
import type { GameAnalyticsSnapshot } from "../../domain/entities/GameStats";
import { GameAnalyticsService } from "../../domain/services/GameAnalyticsService";
import type { ColonistRole, ColonyPopulation, MoraleState } from "../../domain/entities/Colonist";
import { INITIAL_POPULATION, INITIAL_MORALE } from "../../domain/entities/Colonist";
import { ColonistService } from "../../domain/services/ColonistService";
import type { PlacedUnit } from "../../domain/entities/Unit";
import { UNIT_IDS } from "../../domain/config/units";
import type { RTSOrder } from "../../domain/services/RTSCommandService";
import { stepSimulation } from "../../domain/simulation/GameSimulation";
import { sunFactorAt } from "../../domain/simulation/DayCycle";
import { applyCommand, type PlayerCommand } from "../../domain/simulation/PlayerCommands";
import { LocalSaveService, type SavedGame } from "../service/localSaveService";
import type { HexGridWire, NetworkSnapshot } from "../../domain/network/NetworkProtocol";
import { generateLocalNames } from "../../domain/services/ColonyNameGenerator";

export interface GameState {
  // Resources and colony state
  resources: Resources;
  capacity: ResourceCapacity;
  lastDelta?: ResourceDelta;
  sun: number;
  alive: boolean;
  colonyName: string;
  currentScenarioId?: string | null;
  mapSeed: number;

  // Time & Speed Controls (Pauza taktyczna i prędkość symulacji)
  isPaused: boolean;
  gameSpeed: 1 | 2 | 4;

  // Emergency Life Support buffer
  emergencyLifeSupport: EmergencyLifeSupportState;

  // Colonists & Morale (Faza 7.1)
  population: ColonyPopulation;
  morale: MoraleState;

  // Time & Analytics
  tick: number;
  sol: number;
  aliensDefeated: number;
  analyticsSnapshots: GameAnalyticsSnapshot[];
  isEndless: boolean;
  victoryModalDismissed: boolean;
  defeatModalDismissed: boolean;

  // Hex Grid Terrain, Resources & Decorations
  hexGrid: HexGrid;
  resourceNodes: ResourceNode[];
  decorations: DecorItem[];
  decor?: DecorItem[];
  currentMapData?: MapExportJSON | null;

  // Buildings & Units
  placed: PlacedBuilding[];
  occupied: Record<string, string>;
  units: PlacedUnit[];

  // Weather
  weather: WeatherState;

  // Terraforming
  terraforming: number;
  o2Accumulated: number;
  waterLevel: number;
  difficulty: DifficultyLevel;
  gameMode: GameMode;
  alienState: AlienState;
  won: boolean;
  isDevFixture: boolean;

  // Research System
  researchPoints: number;
  unlockedTechs: string[];

  // Campaign Quest Engine
  activeQuests: QuestState[];

  /**
   * F9-T5: gra sieciowa. Ustawione = komendy idą do serwera gry (bez lokalnego wykonania),
   * lokalny tick stoi, a stan przychodzi w snapshotach. `null` = gra solo.
   */
  remoteCommandSink: ((command: PlayerCommand) => void) | null;

  // Actions
  setColonyName: (name: string) => void;
  setDifficulty: (level: DifficultyLevel) => void;
  setGameMode: (mode: GameMode) => void;
  togglePause: () => void;
  setIsPaused: (isPaused: boolean) => void;
  setGameSpeed: (speed: 1 | 2 | 4) => void;
  placeBuilding: (cell: { x: number; z: number }, heightY: number, definitionId: string) => boolean;
  demolishBuilding: (cell: { x: number; z: number }) => boolean;
  upgradeBuilding: (buildingId: string) => boolean;
  toggleBuildingPower: (buildingId: string) => boolean;
  issueOrderToUnits: (unitIds: string[], order: RTSOrder) => void;
  updateUnits: (units: PlacedUnit[]) => void;
  addUnit: (unit: PlacedUnit) => void;
  removeUnit: (id: string) => void;
  assignColonistRole: (role: ColonistRole, delta: number) => void;
  applyEconomyTick: () => void;
  resetGame: () => void;
  startNewGame: (name: string, difficulty: DifficultyLevel, gameMode: GameMode, mapData?: MapExportJSON | null, seed?: number) => void;
  startScenarioGame: (scenario: Scenario, colonyName?: string, customSeed?: number) => void;
  saveGame: () => Promise<boolean>;
  loadGame: (name: string) => Promise<boolean>;
  /** T14: wczytuje plik zapisu (JSON), zapisuje go w przeglądarce i uruchamia grę. Rzuca błąd dla złego pliku. */
  importSaveFile: (text: string) => Promise<void>;
  hydrateSavedState: (savedState: Partial<SavedGame> & { colonyName?: string; name?: string }) => void;
  resumeLocalGame: () => boolean;
  triggerAlienWave: (wave: 0 | 1 | 2, count?: number) => void;
  forceMeteorShower: (count: number) => void;
  setWeather: (weather: WeatherState) => void;
  /** Attempt to purchase a technology. Returns true if successful. */
  purchaseTech: (techId: string) => boolean;
  /** Instantly unlock a technology (debug / cheat). */
  unlockTech: (techId: string) => void;
  /** Claim reward for a completed quest. Returns true if successful. */
  claimQuestReward: (questId: string) => boolean;
  /** Continue playing in endless mode after victory */
  continueEndless: () => void;
  /** Dismiss the victory modal */
  dismissVictoryModal: () => void;
  /** Dismiss the defeat modal */
  dismissDefeatModal: () => void;
  /**
   * F9-T5: wejście do pokoju gry sieciowej. Gospodarz zostaje przy swoim świecie (`keepLocalWorld`),
   * gość buduje siatkę heksów z danych serwera.
   */
  enterNetworkGame: (args: {
    hexGrid: HexGridWire;
    snapshot: NetworkSnapshot;
    sink: (command: PlayerCommand) => void;
    keepLocalWorld: boolean;
  }) => void;
  /** F9-T5: stan autorytatywny z serwera. */
  applyNetworkSnapshot: (snapshot: NetworkSnapshot) => void;
  /** F9-T5: koniec gry sieciowej; bieżący stan zostaje i dalej działa jak gra solo. */
  exitNetworkGame: () => void;
}

function getInitialGameState(
  mapData?: MapExportJSON | null,
  seed?: number,
  startingResources?: Partial<Resources>,
  startingCapacity?: Partial<ResourceCapacity>
) {
  let defaultGrid: HexGrid;
  const s = seed ?? mapData?.meta?.seed ?? 42;
  if (mapData) {
    defaultGrid = HexGrid.fromJSON(mapData);
  } else {
    defaultGrid = new HexGrid(20, s);
    defaultGrid.generate();
    applyProceduralTerrain(defaultGrid, s);
  }

  const rawResourceNodes = mapData?.resourceNodes ?? (mapData as unknown as { resources?: ResourceNode[] })?.resources;
  const resourceNodes: ResourceNode[] = rawResourceNodes && rawResourceNodes.length > 0
    ? rawResourceNodes.map((n: Partial<ResourceNode>, idx: number) => ({
        id: n.id ?? `res-${idx}`,
        type: n.type ?? "minerals",
        pos: n.pos ? [n.pos[0], n.pos[1]] : [0, 0],
        amount: n.amount ?? 1000,
        richness: n.richness ?? "med",
        model: n.model ?? (n.type === "minerals" ? "mineral_pile_01" : n.type === "ice" ? "ice_01" : n.type === "organics" ? "organics_01" : "energy_01"),
      }))
    : generateResources(defaultGrid, s, 1);

  const rawDecor = mapData?.decor ?? (mapData as unknown as { decorations?: DecorItem[] })?.decorations;
  const decorations: DecorItem[] = rawDecor && rawDecor.length > 0
    ? rawDecor.map((d: Partial<DecorItem>) => ({
        model: d.model ?? "rock_01",
        pos: d.pos ? [d.pos[0], d.pos[1]] : [0, 0],
        rot: d.rot ?? 0,
        scale: d.scale ?? 1,
      }))
    : generateDecor(defaultGrid, s);

  // Initial Colony Center (hab) spawn placement
  const rawSpawns = mapData?.spawnPoints ?? (mapData as unknown as { playerSpawns?: unknown[] })?.playerSpawns;
  let spawnQ = 0;
  let spawnR = 0;

  if (rawSpawns && rawSpawns.length > 0) {
    const firstSpawn = rawSpawns[0];
    if (Array.isArray(firstSpawn) && typeof firstSpawn[0] === "number" && typeof firstSpawn[1] === "number") {
      spawnQ = firstSpawn[0];
      spawnR = firstSpawn[1];
    } else if (typeof firstSpawn === "object" && firstSpawn !== null) {
      const obj = firstSpawn as { pos?: [number, number]; q?: number; r?: number };
      if (obj.pos && Array.isArray(obj.pos)) {
        spawnQ = obj.pos[0];
        spawnR = obj.pos[1];
      } else if (typeof obj.q === "number" && typeof obj.r === "number") {
        spawnQ = obj.q;
        spawnR = obj.r;
      }
    }
  } else if (!mapData) {
    const procSpawns = generateSpawns(defaultGrid, s, 1);
    if (procSpawns && procSpawns.length > 0) {
      spawnQ = procSpawns[0].pos[0];
      spawnR = procSpawns[0].pos[1];
    }
  }

  const [spawnWx, spawnWz] = hexToWorld(spawnQ, spawnR);
  const spawnCell = defaultGrid.getCell(spawnQ, spawnR);
  const spawnWy = spawnCell ? spawnCell.worldY : 0;

  const habBuilding: PlacedBuilding = {
    id: "colony-center-hab",
    definitionId: "hab",
    position: { x: spawnWx, y: spawnWy, z: spawnWz },
    condition: 100,
    level: 1,
  };

  const habKey = `${Math.round(spawnWx)},${Math.round(spawnWz)}`;

  const initialUnits: PlacedUnit[] = [
    {
      id: "initial-combat-rover-1",
      definitionId: UNIT_IDS.ROVER_COMBAT,
      position: { x: spawnWx + 2.5, y: spawnWy, z: spawnWz + 2.0 },
      heading: 0,
      currentHealth: 250,
      status: "idle",
    },
    {
      id: "initial-repair-drone-1",
      definitionId: UNIT_IDS.DRONE_REPAIR,
      position: { x: spawnWx - 2.5, y: spawnWy + 1.5, z: spawnWz + 2.0 },
      heading: 0,
      currentHealth: 120,
      status: "idle",
    },
    {
      id: "initial-logistics-rover-1",
      definitionId: UNIT_IDS.ROVER,
      position: { x: spawnWx + 2.0, y: spawnWy, z: spawnWz - 2.5 },
      heading: 0,
      currentHealth: 100,
      status: "idle",
    },
  ];

  const initialResources = { ...INITIAL_COLONY_STATE.resources, ...(startingResources ?? {}) };
  const initialWaterLevel = TerraformingService.calculateWaterLevel(
    initialResources.water,
    0,
    "normal"
  );
  const initialSnapshot = GameAnalyticsService.createSnapshot({
    tick: 0,
    resources: initialResources,
    mineralsCount: resourceNodes.filter((n) => n.type === "minerals").length,
    terraforming: 0,
    o2Accumulated: 0,
    waterLevel: initialWaterLevel,
    buildingsCount: 1,
    aliensDefeated: 0,
  });

  return {
    hexGrid: defaultGrid,
    resourceNodes,
    decorations,
    decor: decorations,
    currentMapData: mapData ?? null,
    resources: initialResources,
    capacity: { ...INITIAL_COLONY_STATE.capacity, ...(startingCapacity ?? {}) },
    sun: sunFactorAt(0),
    alive: INITIAL_COLONY_STATE.alive,
    colonyName: "",
    currentScenarioId: null,
    mapSeed: s,
    tick: 0,
    sol: 1,
    aliensDefeated: 0,
    analyticsSnapshots: [initialSnapshot],
    isEndless: false,
    victoryModalDismissed: false,
    defeatModalDismissed: false,
    placed: [habBuilding],
    occupied: { [habKey]: habBuilding.id },
    units: initialUnits,
    weather: { type: "clear" as const, intensity: 0, remainingTicks: 0, cooldownTicks: WeatherService.INITIAL_GRACE_TICKS },
    terraforming: 0,
    o2Accumulated: 0,
    waterLevel: initialWaterLevel,
    won: false,
    isDevFixture: false,
    difficulty: "normal" as DifficultyLevel,
    gameMode: "exploration" as GameMode,
    alienState: INITIAL_ALIEN_STATE,
    lastDelta: {} as ResourceDelta,
    researchPoints: 0,
    unlockedTechs: [TECH_IDS.BASIC_STRUCTURES],
    activeQuests: QuestService.getInitialQuestStates(),
    population: INITIAL_POPULATION,
    morale: INITIAL_MORALE,
    isPaused: false,
    gameSpeed: 1 as const,
    emergencyLifeSupport: {
      active: false,
      secondsRemaining: EMERGENCY_LIFE_SUPPORT_DEFAULT_SECONDS,
    },
    remoteCommandSink: null,
  };
}


export const useGameStore = create<GameState>()(
  devtools(
    (set, get) => {
      /**
       * Wykonuje komendę gracza na bieżącym stanie; `true` = wykonana i zapisana.
       * Gra sieciowa (F9-T5): komenda jest tylko sprawdzana lokalnie i trafia do serwera, który ją wykona
       * i odeśle wynik w snapshocie (D4, bez lokalnej predykcji).
       */
      const runCommand = (command: PlayerCommand): boolean => {
        const state = get();
        const result = applyCommand(state, command);
        if (!result.ok) return false;
        if (state.remoteCommandSink) {
          state.remoteCommandSink(command);
          return true;
        }
        set(result.update);
        return true;
      };

      return {
      ...getInitialGameState(),

      setColonyName: (name) => {
        set({ colonyName: name });
      },

      setDifficulty: (level) => {
        const { resources, terraforming } = get();
        const waterLevel = TerraformingService.calculateWaterLevel(resources.water, terraforming, level);
        set({ difficulty: level, waterLevel });
      },

      setGameMode: (mode) => {
        set({ gameMode: mode });
      },

      togglePause: () => {
        set((state) => ({ isPaused: !state.isPaused }));
      },

      setIsPaused: (isPaused) => {
        set({ isPaused });
      },

      setGameSpeed: (speed) => {
        set({ gameSpeed: speed });
      },

      setWeather: (weather) => set({ weather }),

      forceMeteorShower: (count) => {
        const zones = WeatherService.generateImpactZones(count);
        const trajectories = WeatherService.generateTrajectories(zones);
        set({
          weather: {
            type: "meteor_shower",
            intensity: 1,
            remainingTicks: 5,
            impactZones: zones,
            trajectories,
            cooldownTicks: 0,
          },
        });
      },

      triggerAlienWave: (wave, count = 3) => {
        const { placed, hexGrid } = get();
        if (placed.length === 0) return;
        const ships: AlienShip[] = [];
        const groundUnits: AlienGroundUnit[] = [];

        if (wave >= 1) {
          for (let i = 0; i < count; i++) {
            ships.push(AlienService.spawnShip(placed));
          }
        }

        if (wave >= 2) {
          for (let i = 0; i < count; i++) {
            groundUnits.push(AlienService.spawnGroundUnit(hexGrid));
          }
        }

        set({
          alienState: {
            wave,
            ships,
            groundUnits,
            nextShipSpawnIn: 120,
            nextGroundSpawnIn: 80,
          },
        });
      },

      // F9-T3: akcje gracza = komendy (`applyCommand`), wspólne z przyszłym serwerem gry sieciowej.
      placeBuilding: (cell, heightY, definitionId) =>
        runCommand({ type: "place_building", cell: { x: cell.x, z: cell.z }, heightY, definitionId }),

      demolishBuilding: (cell) => runCommand({ type: "demolish_building", cell: { x: cell.x, z: cell.z } }),

      upgradeBuilding: (buildingId) => runCommand({ type: "upgrade_building", buildingId }),

      toggleBuildingPower: (buildingId) => runCommand({ type: "toggle_building_power", buildingId }),

      issueOrderToUnits: (unitIds: string[], order: RTSOrder) => {
        if (unitIds.length > 0) runCommand({ type: "issue_order", unitIds, order });
      },

      updateUnits: (units: PlacedUnit[]) => {
        set({ units });
      },

      addUnit: (unit: PlacedUnit) => {
        set((state) => ({ units: [...state.units, unit] }));
      },

      removeUnit: (id: string) => {
        set((state) => ({ units: state.units.filter((u) => u.id !== id) }));
      },

      assignColonistRole: (role: ColonistRole, delta: number) => {
        runCommand({ type: "assign_colonist_role", role, delta });
      },

      /** F9-T2: tick liczy czysty rdzeń symulacji (`stepSimulation`); store tylko podaje stan i zapisuje wynik. */
      applyEconomyTick: () => {
        const state = get();
        if (state.isPaused || !state.alive || state.remoteCommandSink) return;
        const { forcedWeather } = useDebugStore.getState();
        set(stepSimulation(state, { forcedWeather }));
      },

      purchaseTech: (techId: string): boolean => runCommand({ type: "purchase_tech", techId }),

      unlockTech: (techId: string): void => {
        const state = get();
        if (state.unlockedTechs.includes(techId)) return;
        const newTechs = [...state.unlockedTechs, techId];
        const evaluatedQuests = QuestService.evaluateQuests(
          {
            placed: state.placed,
            resources: state.resources,
            unlockedTechs: newTechs,
            terraforming: state.terraforming,
            o2Accumulated: state.o2Accumulated,
            waterLevel: state.waterLevel,
            alienWave: state.alienState.wave,
          },
          state.activeQuests
        );
        set({ unlockedTechs: newTechs, activeQuests: evaluatedQuests });
      },

      claimQuestReward: (questId: string): boolean => runCommand({ type: "claim_quest_reward", questId }),

      continueEndless: () => {
        set({ isEndless: true, victoryModalDismissed: true });
      },

      dismissVictoryModal: () => {
        set({ victoryModalDismissed: true });
      },

      dismissDefeatModal: () => {
        set({ defeatModalDismissed: true });
      },

      enterNetworkGame: ({ hexGrid, snapshot, sink, keepLocalWorld }) => {
        let world: Partial<GameState> = {};
        if (!keepLocalWorld) {
          const grid = HexGrid.fromJSON(hexGrid);
          const decorations = generateDecor(grid, hexGrid.seed);
          world = {
            hexGrid: grid,
            decorations,
            decor: decorations,
            currentMapData: null,
            mapSeed: hexGrid.seed,
            // Własna nazwa, nie kod pokoju: po wyjściu gość gra dalej solo i zapisuje kolonię pod tą nazwą (F9-T8).
            colonyName: generateLocalNames(1)[0] ?? "Mars Colony",
            currentScenarioId: null,
          };
          const centerHab = snapshot.placed.find((b) => b.id === "colony-center-hab");
          if (centerHab) {
            useUIStore.getState().setCameraFrustum([], { x: centerHab.position.x, y: centerHab.position.y ?? 0, z: centerHab.position.z });
          }
        }
        set({
          ...world,
          ...snapshot,
          remoteCommandSink: sink,
          isPaused: false,
          gameSpeed: 1,
          isDevFixture: false,
          victoryModalDismissed: false,
          defeatModalDismissed: false,
        });
      },

      applyNetworkSnapshot: (snapshot) => {
        if (get().remoteCommandSink) set(snapshot);
      },

      exitNetworkGame: () => {
        set({ remoteCommandSink: null });
      },

      resetGame: () => {
        set(getInitialGameState());
      },

      startNewGame: (name: string, diff: DifficultyLevel, mode: GameMode, mapData?: MapExportJSON | null, seed?: number) => {
        const initState = getInitialGameState(mapData, seed);
        const centerHab = initState.placed.find((b) => b.id === "colony-center-hab");
        if (centerHab) {
          useUIStore.getState().setCameraFrustum([], {
            x: centerHab.position.x,
            y: centerHab.position.y ?? 0,
            z: centerHab.position.z,
          });
        }
        set({
          ...initState,
          colonyName: name,
          difficulty: diff,
          gameMode: mode,
        });
      },

      startScenarioGame: (scenario: Scenario, colonyName?: string, customSeed?: number) => {
        const initState = ScenarioService.createInitialScenarioState(scenario, colonyName, customSeed);
        const initialState = getInitialGameState(
          initState.mapData,
          customSeed ?? scenario.seed,
          scenario.startingResources,
          scenario.startingCapacity
        );

        let alienState = INITIAL_ALIEN_STATE;
        if (scenario.modifiers.initialAlienWave && scenario.modifiers.initialAlienWave > 0) {
          alienState = {
            ...INITIAL_ALIEN_STATE,
            wave: scenario.modifiers.initialAlienWave,
          };
        }

        const centerHab = initialState.placed.find((b) => b.id === "colony-center-hab");
        if (centerHab) {
          useUIStore.getState().setCameraFrustum([], {
            x: centerHab.position.x,
            y: centerHab.position.y ?? 0,
            z: centerHab.position.z,
          });
        }

        set({
          ...initialState,
          colonyName: initState.colonyName,
          difficulty: scenario.difficulty,
          gameMode: "exploration",
          alienState,
          currentScenarioId: scenario.id,
        });
      },

      /** T14: zapis kolonii w przeglądarce (slot = nazwa kolonii). Bez kont i bez serwera. */
      saveGame: async () => {
        const state = get();
        if (!state.colonyName) return false;
        try {
          await colonySaveService.save(LocalSaveService.buildSavedGame({ ...state, colonyName: state.colonyName }));
          return true;
        } catch (error) {
          console.error("Save game failed", error);
          return false;
        }
      },

      hydrateSavedState: (gameState) => {
        const loadedSeed = gameState.mapSeed ?? 42;
        const loadedGrid = gameState.currentMapData
          ? HexGrid.fromJSON(gameState.currentMapData)
          : getInitialGameState(null, loadedSeed).hexGrid;

        const loadedNodes: ResourceNode[] = gameState.resourceNodes ?? (
          gameState.currentMapData?.resourceNodes?.length
            ? gameState.currentMapData.resourceNodes
            : generateResources(loadedGrid, loadedSeed, 1)
        );

        const loadedDecor: DecorItem[] = gameState.decorations ?? (gameState as unknown as { decor?: DecorItem[] }).decor ?? (
          gameState.currentMapData?.decor?.length
            ? gameState.currentMapData.decor
            : generateDecor(loadedGrid, loadedSeed)
        );

        const loadedPlaced = (gameState.placed ?? []).map((b) => ({
          ...b,
          position: { x: b.position.x, y: b.position.y ?? 0, z: b.position.z },
          condition: b.condition ?? 100,
          level: b.level ?? 1,
        }));

        const loadedResources: Resources = {
          o2: gameState.resources?.o2 ?? INITIAL_COLONY_STATE.resources.o2,
          power: gameState.resources?.power ?? INITIAL_COLONY_STATE.resources.power,
          water: gameState.resources?.water ?? INITIAL_COLONY_STATE.resources.water,
          biomass: gameState.resources?.biomass ?? INITIAL_COLONY_STATE.resources.biomass,
          minerals: gameState.resources?.minerals ?? INITIAL_COLONY_STATE.resources.minerals,
        };

        const loadedCapacity: ResourceCapacity = {
          power: gameState.capacity?.power ?? INITIAL_COLONY_STATE.capacity.power,
          water: gameState.capacity?.water ?? INITIAL_COLONY_STATE.capacity.water,
          biomass: gameState.capacity?.biomass ?? INITIAL_COLONY_STATE.capacity.biomass,
          minerals: gameState.capacity?.minerals ?? INITIAL_COLONY_STATE.capacity.minerals,
        };

        const loadedTechs = gameState.unlockedTechs ?? [TECH_IDS.BASIC_STRUCTURES];
        const loadedTerraforming = gameState.terraforming ?? 0;
        const loadedO2Accumulated = gameState.o2Accumulated ?? 0;
        const loadedDiff = (gameState.difficulty as DifficultyLevel) ?? "normal";
        const loadedAlienState = gameState.alienState ?? INITIAL_ALIEN_STATE;
        const loadedWaterLevel = TerraformingService.calculateWaterLevel(
          loadedResources.water ?? 0,
          loadedTerraforming,
          loadedDiff
        );

        const initialOrSavedQuests = gameState.activeQuests ?? QuestService.getInitialQuestStates();
        const loadedEvaluatedQuests = QuestService.evaluateQuests(
          {
            placed: loadedPlaced,
            resources: loadedResources,
            unlockedTechs: loadedTechs,
            terraforming: loadedTerraforming,
            o2Accumulated: loadedO2Accumulated,
            waterLevel: loadedWaterLevel,
            alienWave: loadedAlienState.wave,
          },
          initialOrSavedQuests
        );

        const loadedTick = gameState.tick ?? 0;
        const loadedSol = gameState.sol ?? GameAnalyticsService.tickToSol(loadedTick);
        const loadedAliensDefeated = gameState.aliensDefeated ?? 0;
        const loadedSnapshots = (gameState as unknown as { analyticsSnapshots?: GameAnalyticsSnapshot[] }).analyticsSnapshots ?? [
          GameAnalyticsService.createSnapshot({
            tick: loadedTick,
            resources: loadedResources,
            mineralsCount: loadedNodes.filter((n) => n.type === "minerals").length,
            terraforming: loadedTerraforming,
            o2Accumulated: loadedO2Accumulated,
            waterLevel: loadedWaterLevel,
            buildingsCount: loadedPlaced.length,
            aliensDefeated: loadedAliensDefeated,
          })
        ];

        const loadedPopulation: ColonyPopulation = gameState.population ?? INITIAL_POPULATION;
        const habCapacity = ColonistService.calculateCapacity(loadedPlaced, BUILDING_DEFINITIONS);
        const effectivePopulation: ColonyPopulation = {
          ...loadedPopulation,
          capacity: habCapacity > 0 ? habCapacity : loadedPopulation.capacity,
        };
        const loadedMorale: MoraleState = gameState.morale ?? ColonistService.calculateMorale(
          loadedResources,
          loadedCapacity,
          effectivePopulation
        );

        const loadedUnits: PlacedUnit[] = gameState.units
          ? (gameState.units as unknown as PlacedUnit[]).map((u) => ({
              ...u,
              position: { x: u.position.x, y: u.position.y ?? 0, z: u.position.z },
              heading: u.heading ?? 0,
              currentHealth: u.currentHealth ?? 100,
              status: u.status ?? "idle",
            }))
          : getInitialGameState().units;

        const centerHab = loadedPlaced.find((b: PlacedBuilding) => b.id === "colony-center-hab");
        if (centerHab) {
          useUIStore.getState().setCameraFrustum([], {
            x: centerHab.position.x,
            y: centerHab.position.y ?? 0,
            z: centerHab.position.z,
          });
        }

        set({
          colonyName: gameState.colonyName || (gameState as unknown as { name?: string }).name || "Mars Colony",
          mapSeed: loadedSeed,
          hexGrid: loadedGrid,
          resourceNodes: loadedNodes,
          decorations: loadedDecor,
          decor: loadedDecor,
          currentMapData: gameState.currentMapData ?? null,
          resources: loadedResources,
          capacity: loadedCapacity,
          placed: loadedPlaced,
          occupied: (gameState.occupied as Record<string, string>) ?? {},
          units: loadedUnits,
          weather: gameState.weather ?? { type: "clear", intensity: 0, remainingTicks: 0, cooldownTicks: WeatherService.INITIAL_GRACE_TICKS },
          terraforming: loadedTerraforming,
          o2Accumulated: loadedO2Accumulated,
          waterLevel: loadedWaterLevel,
          difficulty: loadedDiff,
          gameMode: (gameState.gameMode as GameMode) ?? "exploration",
          // Pole `sun` zapisu ignorowane: ☀️ wynika z ticka (DayCycle), także dla starych zapisów.
          sun: sunFactorAt(loadedTick),
          alienState: loadedAlienState,
          won: TerraformingService.isComplete(loadedTerraforming),
          isDevFixture: false,
          alive: true,
          tick: loadedTick,
          sol: loadedSol,
          aliensDefeated: loadedAliensDefeated,
          analyticsSnapshots: loadedSnapshots,
          isEndless: gameState.isEndless ?? false,
          victoryModalDismissed: false,
          defeatModalDismissed: false,
          researchPoints: gameState.researchPoints ?? 0,
          unlockedTechs: loadedTechs,
          activeQuests: loadedEvaluatedQuests,
          population: effectivePopulation,
          morale: loadedMorale,
          isPaused: false,
          gameSpeed: 1,
          emergencyLifeSupport: (gameState as unknown as { emergencyLifeSupport?: EmergencyLifeSupportState }).emergencyLifeSupport ?? {
            active: false,
            secondsRemaining: EMERGENCY_LIFE_SUPPORT_DEFAULT_SECONDS,
          },
        });
      },

      resumeLocalGame: () => {
        const saved = LocalSaveService.loadLocal();
        if (!saved || !saved.colonyName) return false;
        get().hydrateSavedState(saved);
        return true;
      },

      loadGame: async (name: string) => {
        try {
          const saved = await colonySaveService.load(name);
          if (!saved) return false;
          get().hydrateSavedState(saved);
          return true;
        } catch (error) {
          console.error("Load game failed", error);
          return false;
        }
      },

      importSaveFile: async (text: string) => {
        const saved = colonySaveService.fromFile(text);
        await colonySaveService.save(saved);
        get().hydrateSavedState(saved);
      },
      };
    },
    { name: "GameStore", enabled: true }
  )
);

if (typeof window !== "undefined" && import.meta.env.DEV) {
  (window as unknown as { useGameStore: typeof useGameStore }).useGameStore = useGameStore;
}



