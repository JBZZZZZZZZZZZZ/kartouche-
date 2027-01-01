export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover';

export type GameMode = 'grand-prix' | 'single' | 'split' | 'time-trial' | 'battle';

export type LiveLobbyMode = 'battle' | 'grand-prix' | 'single';

export type LiveRoomPhase =
  | 'mode-select'
  | 'split-choice'
  | 'player-select'
  | 'countdown'
  | 'racing'
  | 'results';

export interface LiveDeviceState {
  peerId: string;
  deviceIndex: number;
  label: string;
  isHost: boolean;
  splitCount: 1 | 2;
  splitConfirmed: boolean;
  playerSlots: number[];
  lastSeenMs: number;
}

export interface LivePlayerSlotState {
  slot: number;
  peerId: string;
  name: string;
  characterId: string;
  kartId: string;
  ready: boolean;
}

export interface LiveRoomState {
  version: number;
  roomCode: string;
  hostPeerId: string;
  phase: LiveRoomPhase;
  mode: LiveLobbyMode;
  battleVariant: BattleVariant;
  selectedCupId: CupId;
  circuitId: string;
  engineClass: EngineClass;
  lapsCount: number;
  devices: LiveDeviceState[];
  players: LivePlayerSlotState[];
  updatedAtMs: number;
}

export type BattleVariant = 'balloon' | 'coins' | 'shine' | 'bob-omb';

export type EngineClass = '50cc' | '100cc' | '150cc' | 'mirror' | '200cc';

export type StartBoostResult = 'none' | 'stall' | 'mini' | 'turbo';

export type CameraMode = 'dynamic' | 'close' | 'high';

export type SplitOrientation = 'face-to-face' | 'stacked';

export type VehicleCategory = 'kart' | 'moto' | 'buggy' | 'quad' | 'hover' | 'bolide';

export type ItemType =
  | 'mushroom'    // Boost: champignon turbo instantané
  | 'banana'      // Défense/Piège: banane lâchée derrière soi qui fait glisser
  | 'shell'       // Défense/Projectile: carapace verte qui rebondit sur les barrières
  | 'red-shell'   // Défense/Projectile: carapace rouge à tête chercheuse
  | 'blue-shell'  // Projectile: carapace bleue ailée visant le 1er
  | 'star'        // Boost: étoile d'invincibilité arc-en-ciel
  | 'bullet-bill' // Boost: Bill Balle pilote auto invincible ultra-rapide
  | 'bob-omb'     // Piège/Explosion: bombe à mèche détonante
  | 'feather'     // Figure/Esquive: plume pour sauter haut + boost atterrissage
  | 'ice-flower'  // Projectile: 3 boules de glace gelant les rivaux
  | 'kamek'       // Magie: boule de cristal de Kamek (mélange objets + malus)
  | 'mega-turbo'  // Boost: 3 charges champignon consécutives
  | 'shield'      // Boost: dôme d'énergie bloquant les malus
  | 'magnet'      // Boost: attire les pièces proches + petit gain de vitesse
  | 'emp'         // Malus: onde ralentissant les rivaux proches
  | 'curse';      // Malus: malédiction sur le leader

export type BiomeId =
  | 'canyon'
  | 'coast'
  | 'city'
  | 'alpine'
  | 'volcano'
  | 'stadium'
  | 'autumn'
  | 'desert'
  | 'beach'
  | 'sakura';

export type CupId = 'soleil' | 'apex' | 'saisons' | 'mirage';

export type MedalTier = 'none' | 'bronze' | 'silver' | 'gold' | 'platinum';

export type AiPersonality = 'aggressive' | 'line' | 'drift' | 'turbo' | 'opportunist';

export interface StatBlock {
  topSpeed: number;  // 1..10
  accel: number;     // 1..10
  handling: number;  // 1..10
  drift: number;     // 1..10
  weight: number;    // 1..10 (collision push power & stability)
  offroad: number;   // 1..10 (speed retention outside asphalt)
}

export interface CharacterDef {
  id: string;
  name: string;
  role: string;
  helmetHex: string;
  suitHex: string;
  visorHex: string;
  crestStyle: 'none' | 'fin' | 'horns' | 'wings' | 'stripe';
}

export interface KartChassisDef {
  id: string;
  name: string;
  category: VehicleCategory;
  categoryLabel: string;
  description: string;
  unlockHint: string;
  unlockCostCoins: number;
  unlockTrophies?: number;
  stats: StatBlock;
  spoilerScale: number;
  noseLength: number;
  wheelRadius: number;
  bodyWidth: number;
  hoverHeight?: number;
}

export interface PaintFinishDef {
  id: string;
  name: string;
  hex: string;
  accentHex: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
}

export interface CircuitObstacleDef {
  t: number;
  lateralOffset: number;
  kind: 'barrel' | 'boulder' | 'cone';
}

export interface CircuitDef {
  id: string;
  name: string;
  cup: CupId;
  biome: BiomeId;
  tagline: string;
  roadHalfWidth: number;
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  fogDensity: number;
  groundColor: string;
  groundAccent: string;
  roadColor: string;
  kerbPrimary: string;
  kerbSecondary: string;
  sunColor: string;
  sunPos: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  rimColor: string;
  ambientBoost: number;
  gripMultiplier: number;
  offroadDrag: number;
  controlPoints: [number, number, number][];
  boostTs: number[];
  itemTs: number[];
  rampTs: number[];
  coinArcs: { startT: number; count: number; lateralOffset: number }[];
  obstacles: CircuitObstacleDef[];
  iceZones?: [number, number][];
  mudZones?: [number, number][]; // Malus: slow mud/sand patches on road edge
  tunnelZones?: [number, number][]; // Illuminated arched rock/mountain tunnels
  goldTimeSec: number;
  silverTimeSec: number;
  bronzeTimeSec: number;
  platinumTimeSec: number;
}

export interface CupDef {
  id: CupId;
  name: string;
  circuitIds: string[];
  description: string;
}

export interface DeviceSeat {
  deviceIndex: number;   // 0..deviceCount-1
  split: boolean;        // whether this device is split into 2+ views
  playerSlots: number[]; // human player slot indices rendered on this device (e.g. [1, 2])
}

export interface MultiDeviceConfig {
  totalPlayers: number;      // 1..6 human players across all phones
  totalDevices: number;      // 1..totalPlayers phones
  splitDeviceIndices: number[]; // which device indices are explicitly marked to split
  myDeviceIndex: number;     // which device THIS screen represents (0..totalDevices-1)
  roomCode: string;          // offline deterministic seed shared between friends
  devices: DeviceSeat[];     // resolved device-to-player allocation
}

export interface PlayerConfig {
  name: string;
  characterId: string;
  kartId: string;
  paintId: string;
}

export interface KartPhysicsState {
  id: number;
  name: string;
  isHuman: boolean;
  playerSlot: number; // 0..N-1 for humans, >=N for AI
  characterId: string;
  personality: AiPersonality;
  kartId: string;
  category: VehicleCategory;
  paintHex: string;
  accentHex: string;
  stats: StatBlock; // combined vehicle + character stats (clamped 1..12)
  x: number;
  y: number;
  z: number;
  vy: number;
  grounded: boolean;
  pitch: number;
  roll: number;
  heading: number;
  steerAngle: number;
  visualSteer: number;
  speed: number;
  lateralSpeed: number;
  lap: number;
  lapStartTime: number;
  bestLapSec: number | null;
  checkpoint: number;
  trackT: number;
  distFromCenter: number;
  progress: number;
  onRoad: boolean;
  onIce: boolean;
  onMud: boolean;
  wrongWay: boolean;
  fallen: boolean;          // true when kart dropped off track / outside safe margin
  recoverTimer: number;     // active recovery lift animation seconds remaining
  invulnTimer: number;      // brief post-recovery blink protection
  obstacleCooldown: number; // prevents chained obstacle/wall impact hits
  drifting: boolean;
  driftDir: -1 | 0 | 1;
  driftCharge: number;
  driftTier: 0 | 1 | 2 | 3;
  turnHoldTimer: number;
  boostTimer: number;
  boostStrength: number;
  spinoutTimer: number;
  shieldTimer: number;
  magnetTimer: number;      // active coin-magnet aura
  starTimer: number;        // rainbow invincibility + speed boost
  bulletTimer: number;      // autopilot Bullet Bill rocket mode
  freezeTimer: number;      // frozen by Ice Flower
  shrinkTimer: number;      // shrunk by Kamek crystal
  stallTimer: number;       // start-boost backfire stutter
  trickAnimTimer: number;   // mid-air 360 trick flip visual timer
  slowMalusTimer: number;   // active EMP / Curse slowdown malus
  smokeMalusTimer: number;  // active brief handling fog malus
  activeMalusLabel: string | null;
  megaTurboCharges: number; // remaining charges on mega-turbo item
  iceCharges: number;       // remaining charges on ice flower
  slipstreamCharge: number;
  item: ItemType | null;
  itemRouletteTimer: number;
  coins: number;
  battleBalloons: number;
  battleScore: number;
  shineHoldSec: number;
  rank: number;
  finishedAt: number | null;
  laneOffset: number;
  aiLaneTimer: number;
  aiItemDelay: number;
  aiStuckTimer: number;
  aiRecoverTimer: number;
  aiRecoverSide: number;
  trickDoneInAir: boolean;
  lastPadHitTime: number;
  lastSafeX: number;
  lastSafeY: number;
  lastSafeZ: number;
  lastSafeHeading: number;
  lastSafeT: number;
  wheelSpin: number;
  squashY: number;
  ultraDriftsCount: number;
  itemsHitCount: number;
  hitsTakenCount: number;
}

export type ItemThrowDirection = 'forward' | 'backward' | 'auto';

export interface ControlInput {
  throttle: boolean;
  throttleAnalog?: number; // 0..1 from 360° central touch joystick
  brake: boolean;
  left: boolean;
  right: boolean;
  steerAnalog?: number; // +1 = left, -1 = right (from central touch joystick)
  drift: boolean;
  useItem: boolean;
  itemJustPressed: boolean;
  itemThrowDir?: ItemThrowDirection;
  driftJustPressed: boolean;
  recoverJustPressed?: boolean;
}

export interface GhostSample {
  t: number;
  x: number;
  y: number;
  z: number;
  heading: number;
}

export interface RaceResultEntry {
  id: number;
  name: string;
  isHuman: boolean;
  playerSlot: number;
  paintHex: string;
  characterName: string;
  vehicleName: string;
  rank: number;
  finishTimeSec: number | null;
  bestLapSec: number | null;
  gpPointsEarned: number;
  coinsCollected: number;
  battleScore?: number;
  battleBalloonsLeft?: number;
}

export interface RaceSummary {
  mode: GameMode;
  battleVariant?: BattleVariant;
  circuitId: string;
  circuitName: string;
  engineClass: EngineClass;
  totalLaps: number;
  entries: RaceResultEntry[];
  p1CoinsEarned: number;
  p1Medal: MedalTier;
  p1NewBestTime: boolean;
  p1NewBestLap: boolean;
  newlyUnlockedAchievements: string[];
  cupStandings?: { name: string; paintHex: string; points: number; isHuman: boolean }[];
  cupComplete: boolean;
  cupName?: string;
}

export interface PlayerHudSnapshot {
  playerSlot: number;
  name: string;
  paintHex: string;
  rank: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  speedKmh: number;
  coins: number;
  maxCoins: number;
  item: ItemType | null;
  itemCharges: number;
  itemSpinning: boolean;
  rearGuardActive: boolean;
  driftTier: 0 | 1 | 2 | 3;
  driftPct: number;
  boosting: boolean;
  shielded: boolean;
  starActive: boolean;
  bulletActive: boolean;
  frozen: boolean;
  magnetActive: boolean;
  malusLabel: string | null;
  wrongWay: boolean;
  fallen: boolean;
  recovering: boolean;
  slipstream: boolean;
  bestLapSec: number | null;
  lapTimeSec: number;
  raceTimeSec: number;
  lapBanner: string | null;
  eventBanner: string | null;
  countdown: number | null;
  countdownHint?: string | null;
  battleVariant?: BattleVariant;
  battleTimeLeft?: number;
  battleBalloons?: number;
  battleScore?: number;
  hasShine?: boolean;
  shineCountdown?: number;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  rewardCoins: number;
}

export interface CareerSave {
  totalCoins: number;
  unlockedKartIds: string[];
  totalRaces: number;
  totalWins: number;
  totalUltraDrifts: number;
  totalCoinsCollected: number;
  bestTimesByCircuit: Record<string, number>;
  bestLapsByCircuit: Record<string, number>;
  medalsByCircuit: Record<string, MedalTier>;
  cupTrophies: Record<string, EngineClass[]>;
  unlockedAchievements: string[];
  ghostsByCircuit: Record<string, GhostSample[]>;
  players: PlayerConfig[]; // 6 profiles (P1..P6)
  multiDevice: MultiDeviceConfig;
  autoThrottle: boolean;
  smartSteering: boolean;
  engineClass: EngineClass;
  battleVariant: BattleVariant;
  lapsCount: number;
  splitOrientation: SplitOrientation;
  audioEnabled: boolean;
  cameraMode: CameraMode;
  selectedCircuitId: string;
  selectedCupId: CupId;
}

export interface MinimapPoint {
  x: number;
  y: number;
}

export interface MinimapRacer {
  id: number;
  x: number;
  y: number;
  color: string;
  isLocal: boolean;
  isPrimary: boolean;
  isHuman?: boolean;
  humanLabel?: string;
}
