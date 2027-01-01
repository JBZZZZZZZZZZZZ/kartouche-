import * as THREE from 'three';
import { KartAudio } from './audio';
import {
  AI_ROSTER,
  ENGINE_CLASSES,
  getCharacterById,
  getCharacterPaint,
  getCircuitById,
  getKartById,
  GP_POINTS,
  MAX_RACE_COINS,
} from './catalog';
import { buildBattleArenaScene, type BattleArenaExtras } from './battleArena';
import { buildCompositeKartRig, type KartRig } from './kartBuilder';
import type {
  CompactKartStatePacket,
  ItemEventSyncPacket,
  ItemHitSyncPacket,
  LocalSyncClient,
} from './localSync';
import {
  advanceKartItemQueue,
  BATTLE_ARENA_RADIUS,
  buildAiControlInput,
  clampKartInsideGuardrail,
  createInitialKartState,
  evaluateMedal,
  evaluateStartBoost,
  grantItemToKart,
  hasRaceReachedFinishThreshold,
  isRearGuardItem,
  recoverKartToTrack,
  resolveKartCollisions,
  rollWeightedItem,
  sortKartsByRank,
  sortKartsForBattle,
  stepKartBattlePhysics,
  stepKartPhysics,
} from './physics';
import {
  applyTrackModulesToKart,
  getVehicleModeHudLabel,
} from './trackModules';
import {
  buildTrackModulesVisuals,
  disposeTrackModulesVisuals,
  updateTrackModulesVisuals,
  type TrackModulesVisualRig,
} from './trackModulesVisuals';
import { buildCircuitScene, type SceneAssets } from './sceneBuilder';
import {
  createArcadeEnvironmentScene,
  createDustCloudTexture,
  createNameTagSprite,
  createSparkStreakTexture,
} from './textures';
import {
  buildTrackSamples,
  computeMinimapPoints,
  computeTrackHeading,
  findNearestTrackSample,
  getTrackBankAngle,
  getTrackSurfaceHeight,
  interpolateTrackSampleAtT,
  normalizeAngleDiff,
  sampleTrackAtT,
  type TrackSample,
} from './trackMath';
import type {
  BattleVariant,
  CameraMode,
  CareerSave,
  CircuitDef,
  ControlInput,
  EngineClass,
  GameMode,
  GhostSample,
  ItemThrowDirection,
  ItemType,
  KartPhysicsState,
  MinimapPoint,
  MinimapRacer,
  PlayerHudSnapshot,
  RaceResultEntry,
} from './types';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

type ProjectileKind = 'green-shell' | 'red-shell' | 'blue-shell' | 'bob-omb' | 'ice-orb';

interface ActiveProjectile {
  kind: ProjectileKind;
  mesh: THREE.Group;
  ownerId: number;
  x: number;
  y: number;
  z: number;
  vy: number;
  heading: number;
  speed: number;
  life: number;
  bouncesLeft: number;
  bounceCooldown: number;
  sampleHintIdx: number;
  targetId?: number;
  eventId?: string;
  remoteVisualOnly?: boolean;
}

interface BananaHazard {
  mesh: THREE.Group;
  ownerId: number;
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  life: number;
  sampleHintIdx?: number;
  eventId?: string;
  remoteVisualOnly?: boolean;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface TouchPadState {
  left: boolean;
  right: boolean;
  steerAnalog: number; // +1 = left, -1 = right
  driveAnalog: number; // +1 = forward throttle, -1 = brake/reverse
  throttle: boolean;
  brake: boolean;
  drift: boolean;
  item: boolean;
  itemJust: boolean;
  itemThrowDir: ItemThrowDirection;
  driftJust: boolean;
  recoverJust: boolean;
}

interface BannerState {
  text: string;
  ttl: number;
}

export interface EngineCallbacks {
  onHudUpdate: (huds: PlayerHudSnapshot[], minimapRacers: MinimapRacer[]) => void;
  onMinimapReady: (points: MinimapPoint[]) => void;
  onRaceFinished: (entries: RaceResultEntry[], ghostRecording: GhostSample[]) => void;
  onContextLost: (lost: boolean) => void;
}

const MAX_PARTICLES = 260;
const MAX_DUST_PARTICLES = 180;
// Software-rendered WebGL is intentionally capped at ~30fps; hardware rendering is capped at 60fps
// so 90/120/144Hz displays do not render duplicate frames between 60Hz simulation steps.
const SOFTWARE_GL_FRAME_DELAY_MS = 33;
const TARGET_RENDER_INTERVAL_MS = 1000 / 60;
const SOFTWARE_GL_SYNC_POLL_MS = 4;
const _dummy = new THREE.Object3D();
const _tmpCamPos = new THREE.Vector3();
const _tmpLook = new THREE.Vector3();
const _tmpSunDir = new THREE.Vector3();
const _tmpColor = new THREE.Color();
const _tmpExPos = new THREE.Vector3();

function makeEmptyTouch(): TouchPadState {
  return {
    left: false,
    right: false,
    steerAnalog: 0,
    driveAnalog: 0,
    throttle: false,
    brake: false,
    drift: false,
    item: false,
    itemJust: false,
    itemThrowDir: 'auto',
    driftJust: false,
    recoverJust: false,
  };
}

function hashSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function disposeSceneHierarchy(scene: THREE.Scene): void {
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m) continue;
        const rec = m as unknown as Record<string, unknown>;
        ['map', 'bumpMap', 'roughnessMap', 'metalnessMap', 'emissiveMap'].forEach((k) => {
          const t = rec[k];
          if (t instanceof THREE.Texture && !t.userData?.shared) t.dispose();
        });
        m.dispose();
      }
    } else if (obj instanceof THREE.Sprite) {
      if (obj.material.map && !obj.material.map.userData?.shared) {
        obj.material.map.dispose();
      }
      obj.material.dispose();
    } else if (obj instanceof THREE.Points) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => m?.dispose());
    }
  });
}

export class KartEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;
  private audio: KartAudio;
  private envTex: THREE.Texture;

  private scene!: THREE.Scene;
  private sceneAssets!: SceneAssets;
  private circuit!: CircuitDef;
  private samples: TrackSample[] = [];
  private toMap: (x: number, z: number) => MinimapPoint = () => ({ x: 50, y: 50 });

  private cams: THREE.PerspectiveCamera[] = [];
  private camPos: THREE.Vector3[] = [];
  private camLook: THREE.Vector3[] = [];
  private camRoll: number[] = [0, 0, 0, 0];
  private traumas: number[] = [0, 0, 0, 0];

  // Global player slot indices assigned to THIS device (e.g. [0] or [1, 2] or [0,1,2,3])
  private localSlots: number[] = [0];
  private localKartIndices: number[] = [0];
  private globalHumanCount = 1;

  // Optional native Bluetooth / Nearby Connections live peer sync
  private syncClient: LocalSyncClient | null = null;
  private syncUnsub: (() => void) | null = null;
  private remoteStates = new Map<number, { pkt: CompactKartStatePacket; receivedAt: number }>();
  private remoteHumanSlots = new Set<number>();
  private battleStateSyncTimer = 0;
  private syncEventCounter = 0;

  private karts: KartPhysicsState[] = [];
  private rigs: KartRig[] = [];
  private ghostRig: KartRig | null = null;
  private ghostPlayback: GhostSample[] = [];
  private ghostRecording: GhostSample[] = [];
  private ghostSampleTimer = 0;

  private greenShells: ActiveProjectile[] = [];
  private bananaHazards: BananaHazard[] = [];
  private shockwaves: ShockwaveRing[] = [];
  private modulesVisualRig: TrackModulesVisualRig | null = null;
  private elapsedTrackTime = 0;
  private rng: () => number = Math.random;

  private particlePoints!: THREE.Points;
  private particlePosAttr!: THREE.BufferAttribute;
  private particleColAttr!: THREE.BufferAttribute;
  private particleSizeAttr!: THREE.BufferAttribute;
  private particleAlphaAttr!: THREE.BufferAttribute;
  private particleTex!: THREE.CanvasTexture;
  private particles: (Particle & { gravity: number; grow: number })[] = [];
  private particleCursor = 0;

  private dustPoints!: THREE.Points;
  private dustPosAttr!: THREE.BufferAttribute;
  private dustColAttr!: THREE.BufferAttribute;
  private dustSizeAttr!: THREE.BufferAttribute;
  private dustAlphaAttr!: THREE.BufferAttribute;
  private dustTex!: THREE.CanvasTexture;
  private dustParticles: Particle[] = [];
  private dustCursor = 0;

  private suspOffset: number[] = [0, 0, 0, 0, 0, 0];
  private suspVel: number[] = [0, 0, 0, 0, 0, 0];
  private prevGrounded: boolean[] = [true, true, true, true, true, true];

  private mode: GameMode = 'grand-prix';
  private battleVariant: BattleVariant = 'balloon';
  private battleTimeLeft = 90;
  private battleExtras: BattleArenaExtras | null = null;
  private shineHolderId: number | null = null;
  private shinePos = { x: 0, z: 0 };
  private shinePickupCooldown = 0;
  private engineClass: EngineClass = '150cc';
  private totalLaps = 3;
  private cameraMode: CameraMode = 'dynamic';
  private phase: 'title' | 'prepared' | 'racing' | 'paused' | 'finished' = 'title';

  private countdownTimer = 0;
  private countdownTargetAtMs: number | null = null;
  private countdownPausedAtMs: number | null = null;
  private lastCountdownInt = 4;
  private countdownMusicStarted = false;
  private finalLapMusicPlayed = false;
  private throttlePressCountdown: (number | null)[] = [null, null, null, null];
  private raceTime = 0;
  private attractAngle = 0;
  private finishTimer = 0;
  private finishConfettiTimer = 0;
  private podiumActive = false;
  private podiumGroup: THREE.Group | null = null;
  private podiumTrophy: THREE.Group | null = null;
  private podiumRigs: { rig: KartRig; baseY: number; phase: number; rank: number }[] = [];
  private hitstopTimer = 0;
  private hudTimer = 0;
  private lapBanners: (BannerState | null)[] = [null, null, null, null, null, null];
  private eventBanners: (BannerState | null)[] = [null, null, null, null, null, null];

  private keysHeld = new Set<string>();
  private keyJustPressed = new Set<string>();
  private touchStates: TouchPadState[] = [
    makeEmptyTouch(),
    makeEmptyTouch(),
    makeEmptyTouch(),
    makeEmptyTouch(),
  ];
  private autoThrottle = false;
  private smartSteering = false;

  private isCoarsePointer = false;
  private accumulator = 0;
  private trackModuleVisualAccumulator = 0;
  private lastHudKey = '';
  private frameId = 0;
  private frameCount = 0;
  private particleColDirty = false;
  private dustColDirty = false;
  private localSlotsSet = new Set<number>();
  private lastFrameMs = 0;
  private nextRenderAtMs = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver;

  private sharedShellDomeGeo = new THREE.SphereGeometry(0.76, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
  private sharedShellRimGeo = new THREE.TorusGeometry(0.72, 0.16, 6, 14);
  private sharedShellStripeGeo = new THREE.SphereGeometry(0.52, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.36);
  private sharedShellDomeMat = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.22, metalness: 0.18 });
  private sharedRedShellMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.22, metalness: 0.22 });
  private sharedBlueShellMat = new THREE.MeshStandardMaterial({ color: '#2563eb', roughness: 0.2, metalness: 0.28 });
  private sharedShellRimMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 });
  private sharedShellStripeMat = new THREE.MeshBasicMaterial({ color: '#4ade80', wireframe: true });
  private sharedRedStripeMat = new THREE.MeshBasicMaterial({ color: '#fca5a5', wireframe: true });
  private sharedBlueStripeMat = new THREE.MeshBasicMaterial({ color: '#93c5fd', wireframe: true });
  private sharedBananaFlapGeo = new THREE.ConeGeometry(0.32, 1.05, 6);
  private sharedBananaCoreGeo = new THREE.CylinderGeometry(0.18, 0.34, 0.72, 7);
  private sharedBananaStemGeo = new THREE.CylinderGeometry(0.08, 0.12, 0.28, 5);
  private sharedBananaPeelMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.32, metalness: 0.05 });
  private sharedBananaStemMat = new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.85 });
  private sharedBombGeo = new THREE.SphereGeometry(0.68, 12, 10);
  private sharedBombMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.4, metalness: 0.65 });
  private sharedBombFuseMat = new THREE.MeshBasicMaterial({ color: '#fb923c' });
  private sharedIceOrbGeo = new THREE.IcosahedronGeometry(0.55, 0);
  private sharedIceOrbMat = new THREE.MeshStandardMaterial({
    color: '#67e8f9',
    emissive: '#0ea5e9',
    emissiveIntensity: 0.6,
    roughness: 0.1,
  });

  private careerSnapshot: CareerSave;

  constructor(container: HTMLElement, initialCareer: CareerSave, callbacks: EngineCallbacks) {
    this.container = container;
    this.careerSnapshot = initialCareer;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.audio = new KartAudio();
    this.audio.setEnabled(initialCareer.audioEnabled);
    this.cameraMode = initialCareer.cameraMode;
    this.engineClass = initialCareer.engineClass;
    this.battleVariant = initialCareer.battleVariant ?? 'balloon';
    this.totalLaps = initialCareer.lapsCount;
    this.autoThrottle = initialCareer.autoThrottle;
    this.smartSteering = Boolean(initialCareer.smartSteering);

    this.isCoarsePointer = this.isTouchDeviceHint();
    const reducedQuality = this.isSoftwareGl || this.isCoarsePointer;
    this.renderer = new THREE.WebGLRenderer({
      antialias: !reducedQuality,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    // Rendering cost grows with the square of DPR: keep retina displays from multiplying fill-rate.
    const maxDpr = this.isSoftwareGl ? 1 : this.isCoarsePointer ? 1.25 : 1.5;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    // Dynamic shadows are expensive on phones and software renderers; keep them for desktop GPUs.
    this.renderer.shadowMap.enabled = !reducedQuality;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = createArcadeEnvironmentScene();
    this.envTex = pmrem.fromScene(envScene, 0.03).texture;
    envScene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.map?.dispose();
        mat.dispose();
      }
    });
    pmrem.dispose();

    for (let i = 0; i < 4; i++) {
      this.cams.push(new THREE.PerspectiveCamera(64, 16 / 9, 0.3, 1280));
      this.camPos.push(new THREE.Vector3());
      this.camLook.push(new THREE.Vector3());
    }

    this.initParticlePoolData();
    this.loadCircuit(initialCareer.selectedCircuitId, 'title', initialCareer);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('pointerdown', this.handleFirstGesture, { passive: true });
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleWindowBlur);

    this.lastFrameMs = performance.now();
    this.scheduleNextTick();
  }

  private handleFirstGesture = () => {
    this.audio.unlock();
  };

  private initParticlePoolData(): void {
    this.particles = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 1,
      size: 0.2,
      color: new THREE.Color('#ffffff'),
      gravity: 9.5,
      grow: 0.4,
    }));
    this.dustParticles = Array.from({ length: MAX_DUST_PARTICLES }, () => ({
      active: false,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 1,
      size: 0.45,
      color: new THREE.Color('#d6b98c'),
    }));
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: string,
    life = 0.42,
    size = 0.24,
    gravity = 9.5,
    grow = 0.35
  ): void {
    const idx = this.particleCursor;
    const p = this.particles[idx];
    this.particleCursor = (idx + 1) % MAX_PARTICLES;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = life;
    p.maxLife = life;
    p.size = size;
    p.gravity = gravity;
    p.grow = grow;
    p.color.set(colorHex);
    const col = this.particleColAttr.array as Float32Array;
    col[idx * 3] = p.color.r;
    col[idx * 3 + 1] = p.color.g;
    col[idx * 3 + 2] = p.color.b;
    this.particleColDirty = true;
  }

  private spawnParticleColor(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: THREE.Color,
    life = 0.42,
    size = 0.24,
    gravity = 9.5,
    grow = 0.35
  ): void {
    const idx = this.particleCursor;
    const p = this.particles[idx];
    this.particleCursor = (idx + 1) % MAX_PARTICLES;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = life;
    p.maxLife = life;
    p.size = size;
    p.gravity = gravity;
    p.grow = grow;
    p.color.copy(color);
    const col = this.particleColAttr.array as Float32Array;
    col[idx * 3] = color.r;
    col[idx * 3 + 1] = color.g;
    col[idx * 3 + 2] = color.b;
    this.particleColDirty = true;
  }

  private spawnDustParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: string,
    life = 0.58,
    size = 0.56
  ): void {
    const idx = this.dustCursor;
    const p = this.dustParticles[idx];
    this.dustCursor = (idx + 1) % MAX_DUST_PARTICLES;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = life;
    p.maxLife = life;
    p.size = size;
    p.color.set(colorHex);
    const dCol = this.dustColAttr.array as Float32Array;
    dCol[idx * 3] = p.color.r;
    dCol[idx * 3 + 1] = p.color.g;
    dCol[idx * 3 + 2] = p.color.b;
    this.dustColDirty = true;
  }

  private spawnImpactVfx(
    x: number,
    y: number,
    z: number,
    sparkColor = '#ffd166',
    dustColor = '#e2d6c3',
    sparkCount = 12,
    dustCount = 5
  ): void {
    // Crisp short flash sprite at impact point
    this.spawnParticle(x, y + 0.15, z, 0, 0.2, 0, '#fff7db', 0.11, 1.55, 0, 0.65);
    // Directional fine sparks shooting outward
    for (let i = 0; i < sparkCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 5.5 + Math.random() * 8.5;
      this.spawnParticle(
        x,
        y,
        z,
        Math.cos(a) * sp,
        2.8 + Math.random() * 6.2,
        Math.sin(a) * sp,
        i % 3 === 0 ? '#ffffff' : sparkColor,
        0.24 + Math.random() * 0.2,
        0.24 + Math.random() * 0.14,
        14.0,
        -0.35
      );
    }
    // Soft expanding dust puffs fading smoothly
    for (let i = 0; i < dustCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.6 + Math.random() * 3.2;
      this.spawnDustParticle(
        x + Math.cos(a) * 0.28,
        y - 0.12,
        z + Math.sin(a) * 0.28,
        Math.cos(a) * sp,
        1.1 + Math.random() * 1.8,
        Math.sin(a) * sp,
        dustColor,
        0.48 + Math.random() * 0.28,
        0.58 + Math.random() * 0.32
      );
    }
  }

  loadCircuit(
    circuitId: string,
    targetPhase: 'title' | 'prepared' | 'racing',
    career: CareerSave,
    options?: {
      mode?: GameMode;
      engineClass?: EngineClass;
      laps?: number;
      battleVariant?: BattleVariant;
      startDelayMs?: number;
    }
  ): void {
    this.careerSnapshot = career;
    if (options?.mode) this.mode = options.mode;
    if (options?.engineClass) this.engineClass = options.engineClass;
    if (options?.laps) this.totalLaps = options.laps;
    if (options?.battleVariant) this.battleVariant = options.battleVariant;
    else this.battleVariant = career.battleVariant ?? 'balloon';
    this.autoThrottle = career.autoThrottle;
    this.smartSteering = Boolean(career.smartSteering);

    const isBattle = this.mode === 'battle' && targetPhase !== 'title';
    const isMirror = Boolean(ENGINE_CLASSES[this.engineClass].mirror) && !isBattle;

    // Seed PRNG deterministically from roomCode so offline phones share consistent rolls
    this.rng = mulberry32(hashSeed(`${career.multiDevice.roomCode}_${circuitId}_${this.engineClass}_${this.mode}`));

    if (this.scene) {
      this.greenShells.forEach((s) => this.scene.remove(s.mesh));
      this.bananaHazards.forEach((b) => this.scene.remove(b.mesh));
      disposeSceneHierarchy(this.scene);
    }

    this.greenShells = [];
    this.bananaHazards = [];
    this.shockwaves = [];
    this.podiumActive = false;
    this.podiumGroup = null;
    this.podiumTrophy = null;
    this.podiumRigs = [];
    this.finishTimer = 0;
    this.finishConfettiTimer = 0;
    this.lastHudKey = '';
    this.battleExtras = null;
    this.shineHolderId = null;
    this.shinePos = { x: 0, z: 0 };
    this.shinePickupCooldown = 0;
    this.battleTimeLeft = this.battleVariant === 'shine' ? 120 : 90;

    this.circuit = getCircuitById(circuitId);
    this.samples = buildTrackSamples(this.circuit, 420, isMirror);
    if (isBattle) {
      const r = BATTLE_ARENA_RADIUS;
      this.toMap = (x, z) => ({
        x: 50 + (x / (r * 1.15)) * 42,
        y: 50 + (z / (r * 1.15)) * 42,
      });
      const ringPts: MinimapPoint[] = Array.from({ length: 32 }, (_, idx) => {
        const a = (idx / 32) * Math.PI * 2;
        return { x: 50 + Math.cos(a) * 40, y: 50 + Math.sin(a) * 40 };
      });
      this.callbacks.onMinimapReady(ringPts);
    } else {
      const mini = computeMinimapPoints(this.samples);
      this.toMap = mini.toMap;
      this.callbacks.onMinimapReady(mini.points);
    }

    this.scene = new THREE.Scene();
    this.scene.environment = this.envTex;
    disposeTrackModulesVisuals(this.modulesVisualRig);
    this.modulesVisualRig = null;
    this.elapsedTrackTime = 0;
    if (isBattle) {
      const arena = buildBattleArenaScene(this.scene, this.renderer, this.circuit, this.battleVariant, this.isSoftwareGl);
      this.sceneAssets = arena;
      this.battleExtras = {
        shineMesh: arena.shineMesh,
        pillars: arena.pillars,
        boostPads: arena.boostPads,
      };
    } else {
      const reducedQuality = this.isSoftwareGl || this.isCoarsePointer;
      const shadowMapResolution = reducedQuality ? 512 : 1024;
      this.sceneAssets = buildCircuitScene(this.scene, this.renderer, this.circuit, this.samples, reducedQuality, shadowMapResolution);
      this.modulesVisualRig = buildTrackModulesVisuals(this.circuit, this.samples);
      if (this.modulesVisualRig) {
        this.scene.add(this.modulesVisualRig.group);
      }
    }

    // Dual GPU-friendly pooled particle systems:
    // 1) Additive glow/flame/spark pool (flames, turbo sparks, drift sparks, impact flash & sparks)
    if (!this.particleTex) {
      this.particleTex = createSparkStreakTexture();
    }
    const pGeo = new THREE.BufferGeometry();
    const posArr = new Float32Array(MAX_PARTICLES * 3);
    const colArr = new Float32Array(MAX_PARTICLES * 3);
    const sizeArr = new Float32Array(MAX_PARTICLES);
    const alphaArr = new Float32Array(MAX_PARTICLES);
    this.particles.forEach((p, idx) => {
      p.active = false;
      posArr[idx * 3] = 0;
      posArr[idx * 3 + 1] = -999;
      posArr[idx * 3 + 2] = 0;
      colArr[idx * 3] = 1;
      colArr[idx * 3 + 1] = 1;
      colArr[idx * 3 + 2] = 1;
      sizeArr[idx] = 0;
      alphaArr[idx] = 0;
    });
    this.particlePosAttr = new THREE.BufferAttribute(posArr, 3);
    this.particleColAttr = new THREE.BufferAttribute(colArr, 3);
    this.particleSizeAttr = new THREE.BufferAttribute(sizeArr, 1);
    this.particleAlphaAttr = new THREE.BufferAttribute(alphaArr, 1);
    pGeo.setAttribute('position', this.particlePosAttr);
    pGeo.setAttribute('aColor', this.particleColAttr);
    pGeo.setAttribute('aSize', this.particleSizeAttr);
    pGeo.setAttribute('aAlpha', this.particleAlphaAttr);
    const pMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.particleTex },
        uScale: { value: (this.renderer.domElement.height || 720) * 0.62 },
      },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        uniform float uScale;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aAlpha > 0.001 ? clamp(aSize * uScale / max(1.0, -mv.z), 2.0, 68.0) : 0.0;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float a = tex.a * vAlpha;
          if (a < 0.015) discard;
          gl_FragColor = vec4(vColor * tex.rgb, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.particlePoints = new THREE.Points(pGeo, pMat);
    this.particlePoints.frustumCulled = false;
    this.particlePoints.renderOrder = 9;
    this.scene.add(this.particlePoints);

    // 2) Alpha-blended soft puffy dust/smoke pool (off-road sand trails, impact dust clouds, landing puffs)
    if (!this.dustTex) {
      this.dustTex = createDustCloudTexture();
    }
    const dGeo = new THREE.BufferGeometry();
    const dPosArr = new Float32Array(MAX_DUST_PARTICLES * 3);
    const dColArr = new Float32Array(MAX_DUST_PARTICLES * 3);
    const dSizeArr = new Float32Array(MAX_DUST_PARTICLES);
    const dAlphaArr = new Float32Array(MAX_DUST_PARTICLES);
    this.dustParticles.forEach((p, idx) => {
      p.active = false;
      dPosArr[idx * 3] = 0;
      dPosArr[idx * 3 + 1] = -999;
      dPosArr[idx * 3 + 2] = 0;
      dColArr[idx * 3] = 0.85;
      dColArr[idx * 3 + 1] = 0.72;
      dColArr[idx * 3 + 2] = 0.52;
      dSizeArr[idx] = 0;
      dAlphaArr[idx] = 0;
    });
    this.dustPosAttr = new THREE.BufferAttribute(dPosArr, 3);
    this.dustColAttr = new THREE.BufferAttribute(dColArr, 3);
    this.dustSizeAttr = new THREE.BufferAttribute(dSizeArr, 1);
    this.dustAlphaAttr = new THREE.BufferAttribute(dAlphaArr, 1);
    dGeo.setAttribute('position', this.dustPosAttr);
    dGeo.setAttribute('aColor', this.dustColAttr);
    dGeo.setAttribute('aSize', this.dustSizeAttr);
    dGeo.setAttribute('aAlpha', this.dustAlphaAttr);
    const dMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.dustTex },
        uScale: { value: (this.renderer.domElement.height || 720) * 0.65 },
      },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        uniform float uScale;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aAlpha > 0.001 ? clamp(aSize * uScale / max(1.0, -mv.z), 3.0, 86.0) : 0.0;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float a = tex.a * vAlpha;
          if (a < 0.015) discard;
          gl_FragColor = vec4(vColor * tex.rgb, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.dustPoints = new THREE.Points(dGeo, dMat);
    this.dustPoints.frustumCulled = false;
    this.dustPoints.renderOrder = 7;
    this.scene.add(this.dustPoints);
    this.suspOffset = [0, 0, 0, 0, 0, 0];
    this.suspVel = [0, 0, 0, 0, 0, 0];
    this.prevGrounded = [true, true, true, true, true, true];

    // Resolve which human slots belong to THIS device
    const isTT = this.mode === 'time-trial';
    const md = career.multiDevice;
    const mySeat = md.devices[Math.min(md.devices.length - 1, Math.max(0, md.myDeviceIndex))];
    if (isTT) {
      this.localSlots = [0];
    } else if (mySeat && mySeat.playerSlots.length > 0 && md.totalPlayers > 1) {
      this.localSlots = mySeat.playerSlots.slice(0, 4);
    } else if (this.mode === 'split') {
      this.localSlots = [0, 1];
    } else {
      this.localSlots = [0];
    }

    // Build racers (always 6 total karts unless Time Trial)
    this.karts = [];
    this.rigs = [];
    this.ghostRig = null;
    this.ghostPlayback = [];
    this.ghostRecording = [];
    this.ghostSampleTimer = 0;

    const startSample = this.samples[0];
    const rosterCount = isTT ? 1 : 6;
    const localSet = new Set(this.localSlots);
    this.globalHumanCount = isTT ? 1 : Math.max(md.totalPlayers, this.localSlots.length);
    this.remoteHumanSlots.clear();
    if (!isTT && this.syncClient?.getSnapshot().connected) {
      for (let i = 0; i < this.globalHumanCount; i++) {
        if (!localSet.has(i)) this.remoteHumanSlots.add(i);
      }
    }

    for (let i = 0; i < rosterCount; i++) {
      const isLocalHuman = localSet.has(i);
      const isGlobalHuman = !isTT && i < md.totalPlayers;
      const pCfg = career.players[i] ?? career.players[0];
      const ai = AI_ROSTER[i % AI_ROSTER.length];

      const name = isGlobalHuman || i === 0 ? pCfg.name : ai.name;
      const kartId = isGlobalHuman || i === 0 ? pCfg.kartId : ai.kartId;
      const characterId = isGlobalHuman || i === 0 ? pCfg.characterId : ai.characterId;
      const paint = getCharacterPaint(characterId);

      // Put human players at the rear rows for an unobstructed chase camera & exciting overtakes
      const gridPos = isTT ? 0 : rosterCount - 1 - i;
      const row = Math.floor(gridPos / 2);
      const colOffset = isTT ? 0 : gridPos % 2 === 0 ? -3.2 : 3.2;

      const ks = createInitialKartState({
        id: i,
        name,
        isHuman: isLocalHuman,
        playerSlot: i,
        characterId,
        personality: isLocalHuman ? 'line' : ai.personality,
        kartId,
        paintHex: paint.hex,
        accentHex: paint.accentHex,
        startSample,
        row,
        colOffset,
      });

      if (targetPhase === 'title') {
        const tAttract = (0.125 + (5 - i) * 0.008) % 1;
        const s = sampleTrackAtT(this.samples, tAttract);
        ks.trackT = tAttract;
        ks.x = s.x + s.rx * (i % 2 === 0 ? -2.4 : 2.4);
        ks.y = s.y;
        ks.z = s.z + s.rz * (i % 2 === 0 ? -2.4 : 2.4);
        ks.heading = computeTrackHeading(s);
        ks.speed = 28;
      } else if (isBattle) {
        // Place karts cleanly on outer ring facing center — clear unobstructed sightline on frame 1!
        const ang = (i / rosterCount) * Math.PI * 2 + Math.PI / 6;
        const dist = 45;
        ks.x = Math.cos(ang) * dist;
        ks.y = 0;
        ks.z = Math.sin(ang) * dist;
        ks.heading = Math.atan2(ks.x, ks.z);
        ks.speed = 0;
      }

      const rig = buildCompositeKartRig(kartId, characterId, paint, false);
      // Floating pseudo badge above rivals & other players (keep P1's own camera uncluttered in solo mode)
      const hideTagForOwnSolo = !isTT && this.localSlots.length === 1 && isLocalHuman && i === this.localSlots[0];
      if (!isTT && !hideTagForOwnSolo) {
        const tag = createNameTagSprite(name, paint.hex, {
          isHuman: isGlobalHuman,
          badgeLabel: isGlobalHuman ? `J${i + 1}` : undefined,
        });
        tag.position.set(0, isGlobalHuman ? 2.8 : 2.55, 0);
        rig.root.add(tag);
        rig.nameTag = tag;
      }
      rig.root.position.set(ks.x, ks.y, ks.z);
      const spawnNear = !isBattle ? findNearestTrackSample(this.samples, ks.x, ks.z) : undefined;
      const spawnBank = spawnNear && spawnNear.distXZ <= this.circuit.roadHalfWidth + 0.9
        ? getTrackBankAngle(spawnNear.sample)
        : 0;
      rig.root.rotation.set(0, ks.heading, spawnBank, 'YXZ');
      this.scene.add(rig.root);

      this.karts.push(ks);
      this.rigs.push(rig);
    }

    // Track kart array indices for each local camera slot
    this.localKartIndices = this.localSlots.map((slot) =>
      Math.max(0, this.karts.findIndex((k) => k.playerSlot === slot))
    );

    // Time trial ghost setup
    if (isTT) {
      const savedGhost = career.ghostsByCircuit[this.circuit.id];
      if (savedGhost && savedGhost.length > 2) {
        this.ghostPlayback = savedGhost;
        const p1 = career.players[0];
        const p1Paint = getCharacterPaint(p1.characterId);
        this.ghostRig = buildCompositeKartRig(
          p1.kartId,
          p1.characterId,
          { ...p1Paint, hex: '#67e8f9', accentHex: '#ffffff' },
          true
        );
        this.scene.add(this.ghostRig.root);
      }
    }

    // Snap chase cameras immediately behind each local kart (or heroic attract framing)
    const snapCam = (k: KartPhysicsState, pos: THREE.Vector3, look: THREE.Vector3, cam: THREE.PerspectiveCamera) => {
      if (targetPhase === 'title') {
        const fx = -Math.sin(k.heading);
        const fz = -Math.cos(k.heading);
        const rx = -fz;
        const rz = fx;
        pos.set(k.x - fx * 15 - rx * 4.5, k.y + 6.2, k.z - fz * 15 - rz * 4.5);
        look.set(k.x + fx * 10 - rx * 3.0, k.y + 1.4, k.z + fz * 10 - rz * 3.0);
      } else {
        pos.set(k.x + Math.sin(k.heading) * 11.4, k.y + 5.2, k.z + Math.cos(k.heading) * 11.4);
        look.set(k.x - Math.sin(k.heading) * 7.8, k.y + 1.25, k.z - Math.cos(k.heading) * 7.8);
      }
      cam.position.copy(pos);
      cam.lookAt(look);
    };

    if (targetPhase === 'title') {
      snapCam(this.karts[2] ?? this.karts[0], this.camPos[0], this.camLook[0], this.cams[0]);
    } else {
      this.localKartIndices.forEach((ki, vIdx) => {
        snapCam(this.karts[ki], this.camPos[vIdx], this.camLook[vIdx], this.cams[vIdx]);
      });
    }

    const startDelaySec = Math.max(0, Math.min(4000, options?.startDelayMs ?? 0)) / 1000;
    this.phase = targetPhase;
    this.raceTime = 0;
    this.battleStateSyncTimer = 0;
    this.countdownTimer = targetPhase === 'racing' ? 2.99 + startDelaySec : 0;
    this.countdownTargetAtMs = null;
    this.countdownPausedAtMs = null;
    this.lastCountdownInt = 4;
    this.countdownMusicStarted = false;
    this.finalLapMusicPlayed = false;
    this.throttlePressCountdown = [null, null, null, null];
    this.hitstopTimer = 0;
    this.lapBanners = [null, null, null, null, null, null];
    this.eventBanners = [null, null, null, null, null, null];
    this.traumas = [0, 0, 0, 0];
    this.camRoll = [0, 0, 0, 0];
    this.keysHeld.clear();
    this.keyJustPressed.clear();
    this.touchStates = [makeEmptyTouch(), makeEmptyTouch(), makeEmptyTouch(), makeEmptyTouch()];
    this.remoteStates.clear();
    this.updateStartLights(3);

    this.audio.setMusicPaused(false);
    if (targetPhase === 'title') {
      this.audio.setMusicTrack('menu');
    } else if (targetPhase === 'racing') {
      if (startDelaySec <= 0.05) {
        this.countdownMusicStarted = true;
        this.audio.setMusicTrack('countdown', { restart: true });
      } else {
        this.audio.setMusicTrack('none');
      }
    } else {
      this.audio.setMusicTrack('none');
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.cams[0]);
    }
    this.pushHudSnapshot();
  }

  private updateStartLights(countdownVal: number | null): void {
    const mats = this.sceneAssets?.startLightMats;
    if (!mats || mats.length < 3) return;
    if (countdownVal === null || countdownVal === 0) {
      mats.forEach((m) => m.color.set('#10b981'));
    } else if (countdownVal === 1) {
      mats[0].color.set('#ef4444');
      mats[1].color.set('#ef4444');
      mats[2].color.set('#f5a623');
    } else if (countdownVal === 2) {
      mats[0].color.set('#ef4444');
      mats[1].color.set('#ef4444');
      mats[2].color.set('#334155');
    } else {
      mats[0].color.set('#ef4444');
      mats[1].color.set('#334155');
      mats[2].color.set('#334155');
    }
  }

  startRace(
    circuitId: string,
    mode: GameMode,
    engineClass: EngineClass,
    laps: number,
    career: CareerSave,
    battleVariant?: BattleVariant,
    startDelayMs = 0
  ): void {
    this.loadCircuit(circuitId, 'racing', career, {
      mode,
      engineClass,
      laps,
      battleVariant,
      startDelayMs,
    });
  }

  prepareRace(
    circuitId: string,
    mode: GameMode,
    engineClass: EngineClass,
    laps: number,
    career: CareerSave,
    battleVariant?: BattleVariant
  ): void {
    this.loadCircuit(circuitId, 'prepared', career, {
      mode,
      engineClass,
      laps,
      battleVariant,
    });
  }

  releasePreparedRace(startDelayMs: number): boolean {
    if (this.phase !== 'prepared') return false;
    const startDelaySec = Math.max(0, Math.min(4000, startDelayMs)) / 1000;
    this.phase = 'racing';
    this.countdownTimer = 2.99 + startDelaySec;
    this.countdownTargetAtMs = performance.now() + startDelaySec * 1000 + 2990;
    this.countdownPausedAtMs = null;
    this.lastCountdownInt = 4;
    this.countdownMusicStarted = false;
    this.updateStartLights(3);
    if (startDelaySec <= 0.05) {
      this.countdownMusicStarted = true;
      this.audio.setMusicTrack('countdown', { restart: true });
    } else {
      this.audio.setMusicTrack('none');
    }
    return true;
  }

  setSyncClient(client: LocalSyncClient | null): void {
    if (this.syncClient === client) return;
    if (this.syncUnsub) {
      this.syncUnsub();
      this.syncUnsub = null;
    }
    this.syncClient = client;
    this.remoteStates.clear();
    if (!client) return;

    this.syncUnsub = client.onPacket((pkt) => {
      if (pkt.type === 'kart:state') {
        if (this.localSlots.includes(pkt.playerSlot)) return;
        this.remoteStates.set(pkt.playerSlot, { pkt, receivedAt: performance.now() });
      } else if (pkt.type === 'item:event') {
        if (this.localSlots.includes(pkt.playerSlot)) return;
        this.spawnRemoteItemEvent(pkt);
      } else if (pkt.type === 'item:hit') {
        this.applyRemoteItemHit(pkt);
      } else if (pkt.type === 'race:finish') {
        if (this.localSlots.includes(pkt.playerSlot)) return;
        const target = this.karts.find((k) => k.playerSlot === pkt.playerSlot);
        if (target) {
          target.finishedAt = pkt.finishTimeSec;
          if (typeof pkt.battleScore === 'number') target.battleScore = pkt.battleScore;
          if (typeof pkt.battleBalloons === 'number') target.battleBalloons = pkt.battleBalloons;
        }
      } else if (pkt.type === 'battle:state' && this.mode === 'battle') {
        if (this.syncClient?.getSnapshot().role !== 'guest') return;
        if (pkt.shineHolderSlot === null) {
          this.shineHolderId = null;
        } else {
          const holder = this.karts.find((k) => k.playerSlot === pkt.shineHolderSlot);
          this.shineHolderId = holder ? holder.id : null;
        }
        if (typeof pkt.shineX === 'number' && typeof pkt.shineZ === 'number') {
          this.shinePos.x = pkt.shineX;
          this.shinePos.z = pkt.shineZ;
        }
        this.battleTimeLeft = Math.min(this.battleTimeLeft, pkt.battleTimeLeft + 0.5);
      }
    });
  }

  private emitItemEvent(
    kart: KartPhysicsState,
    item: ItemType,
    x: number,
    y: number,
    z: number,
    heading: number
  ): string | null {
    if (!this.syncClient || !this.syncClient.getSnapshot().connected) return null;
    this.syncEventCounter += 1;
    const eventId = `${this.syncClient.getLocalPeerId().slice(0, 20)}_${this.syncEventCounter}_${Math.random().toString(36).slice(2, 8)}`;
    const authoritative = this.syncClient.getSnapshot().supportsAuthoritativeItemHits;
    const sent = this.syncClient.sendReliable(
      {
        type: 'item:event',
        roomCode: this.syncClient.getRoomCode(),
        senderId: this.syncClient.getLocalPeerId(),
        seq: this.syncClient.nextSeq(),
        eventId,
        playerSlot: kart.playerSlot,
        item,
        x: Number(x.toFixed(2)),
        y: Number(y.toFixed(2)),
        z: Number(z.toFixed(2)),
        heading: Number(heading.toFixed(3)),
        authoritative,
      },
      2,
      110
    );
    return sent ? eventId : null;
  }

  private spawnRemoteItemEvent(pkt: ItemEventSyncPacket): void {
    if (this.phase !== 'racing') return;
    const owner = this.karts.find((k) => k.playerSlot === pkt.playerSlot);
    const ownerId = owner ? owner.id : -1;
    const fx = -Math.sin(pkt.heading);
    const fz = -Math.cos(pkt.heading);
    const sampleHintIdx = owner ? Math.floor(owner.trackT * this.samples.length) : 0;

    if (pkt.item === 'ice-flower') {
      const orbGroup = this.spawnProjectileMesh('ice-orb');
      orbGroup.position.set(pkt.x, pkt.y, pkt.z);
      this.scene.add(orbGroup);
      this.greenShells.push({
        kind: 'ice-orb',
        mesh: orbGroup,
        ownerId,
        x: pkt.x,
        y: pkt.y,
        z: pkt.z,
        vy: 3.5,
        heading: pkt.heading,
        speed: Math.max(54, (owner?.speed ?? 28) + 26),
        life: 6.5,
        bouncesLeft: 3,
        bounceCooldown: 0,
        sampleHintIdx,
        eventId: pkt.eventId,
        remoteVisualOnly: pkt.authoritative === true,
      });
    } else if (pkt.item === 'shell' || pkt.item === 'red-shell' || pkt.item === 'blue-shell' || pkt.item === 'bob-omb') {
      const kind: ProjectileKind = pkt.item === 'shell' ? 'green-shell' : pkt.item;
      const projGroup = this.spawnProjectileMesh(kind);
      projGroup.position.set(pkt.x, pkt.y, pkt.z);
      this.scene.add(projGroup);
      let targetId: number | undefined;
      if (kind === 'blue-shell') {
        const sorted = this.mode === 'battle'
          ? sortKartsForBattle(this.karts, this.battleVariant)
          : sortKartsByRank(this.karts);
        targetId = (sorted.find((k) => k.id !== ownerId) ?? sorted[0])?.id;
      } else if (kind === 'red-shell') {
        let bestDist = Infinity;
        for (const other of this.karts) {
          if (other.id === ownerId) continue;
          const d = Math.hypot(other.x - pkt.x, other.z - pkt.z);
          if (d < bestDist) {
            bestDist = d;
            targetId = other.id;
          }
        }
      }
      this.greenShells.push({
        kind,
        mesh: projGroup,
        ownerId,
        x: pkt.x,
        y: pkt.y,
        z: pkt.z,
        vy: kind === 'bob-omb' ? 7.2 : 0,
        heading: pkt.heading,
        speed: kind === 'bob-omb' ? Math.max(24, (owner?.speed ?? 20) * 0.72 + 12) : Math.max(60, (owner?.speed ?? 28) + 32),
        life: kind === 'bob-omb' ? 2.4 : kind === 'blue-shell' ? 12 : 9.0,
        bouncesLeft: kind === 'green-shell' ? 5 : 2,
        bounceCooldown: 0,
        sampleHintIdx,
        targetId,
        eventId: pkt.eventId,
        remoteVisualOnly: pkt.authoritative === true,
      });
    } else if (pkt.item === 'banana') {
      const bGroup = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const ang = (p / 3) * Math.PI * 2;
        const flap = new THREE.Mesh(this.sharedBananaFlapGeo, this.sharedBananaPeelMat);
        flap.position.set(Math.cos(ang) * 0.38, 0.32, Math.sin(ang) * 0.38);
        flap.rotation.z = Math.cos(ang) * 0.85;
        flap.rotation.x = -Math.sin(ang) * 0.85;
        bGroup.add(flap);
      }
      const core = new THREE.Mesh(this.sharedBananaCoreGeo, this.sharedBananaPeelMat);
      core.position.y = 0.56;
      const stem = new THREE.Mesh(this.sharedBananaStemGeo, this.sharedBananaStemMat);
      stem.position.y = 0.98;
      bGroup.add(core, stem);
      bGroup.position.set(pkt.x || (owner ? owner.x - fx * 2.8 : 0), pkt.y, pkt.z || (owner ? owner.z - fz * 2.8 : 0));
      this.scene.add(bGroup);
      this.bananaHazards.push({
        mesh: bGroup,
        ownerId,
        x: bGroup.position.x,
        y: bGroup.position.y,
        z: bGroup.position.z,
        life: 45,
        eventId: pkt.eventId,
        remoteVisualOnly: pkt.authoritative === true,
      });
    }
  }

  private applyRemoteItemHit(pkt: ItemHitSyncPacket): void {
    if (this.phase !== 'racing') return;
    const target = this.karts.find((kart) => kart.playerSlot === pkt.targetSlot);
    if (!target) return;
    const owner = this.karts.find((kart) => kart.playerSlot === pkt.ownerSlot);
    const kind: ProjectileKind =
      pkt.item === 'shell'
        ? 'green-shell'
        : pkt.item === 'banana'
        ? 'green-shell'
        : pkt.item === 'ice-flower'
        ? 'ice-orb'
        : pkt.item === 'red-shell' || pkt.item === 'blue-shell' || pkt.item === 'bob-omb'
        ? pkt.item
        : 'green-shell';
    const label =
      pkt.item === 'banana'
        ? 'BANANE !'
        : pkt.item === 'ice-flower'
        ? 'GELÉ !'
        : pkt.item === 'red-shell'
        ? 'CARAPACE ROUGE !'
        : pkt.item === 'blue-shell'
        ? 'CARAPACE BLEUE !'
        : pkt.item === 'bob-omb'
        ? 'EXPLOSION !'
        : 'CARAPACE !';
    this.applyProjectileHit(target, owner?.id ?? -1, kind, label, this.mode === 'battle', true);
  }

  setPaused(paused: boolean): void {
    if (paused && this.phase === 'racing') {
      this.phase = 'paused';
      if (this.countdownTargetAtMs !== null) this.countdownPausedAtMs = performance.now();
      this.audio.silenceLoops();
      this.audio.setMusicPaused(true);
      this.keysHeld.clear();
    } else if (!paused && this.phase === 'paused') {
      this.phase = 'racing';
      if (this.countdownTargetAtMs !== null && this.countdownPausedAtMs !== null) {
        this.countdownTargetAtMs += performance.now() - this.countdownPausedAtMs;
        this.countdownPausedAtMs = null;
      }
      this.audio.setMusicPaused(false);
      this.lastFrameMs = performance.now();
    }
  }

  setAudioEnabled(enabled: boolean): void {
    this.audio.setEnabled(enabled);
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  setAutoThrottle(enabled: boolean): void {
    this.autoThrottle = enabled;
  }

  setSmartSteering(enabled: boolean): void {
    this.smartSteering = enabled;
  }

  triggerRecover(localIdx: number): void {
    const ki = this.localKartIndices[localIdx];
    const kart = ki !== undefined ? this.karts[ki] : undefined;
    if (!kart || this.phase !== 'racing' || this.countdownTimer > 0) return;
    recoverKartToTrack(kart, this.samples);
    this.audio.playRecover();
    this.setEventBanner(kart.playerSlot, 'RETOUR PISTE');
    this.burstParticles(kart.x, kart.y + 0.6, kart.z, '#38bdf8', 10, 5);
  }

  setTouchControl(
    localIdx: number,
    control: 'left' | 'right' | 'throttle' | 'brake' | 'drift' | 'item',
    active: boolean,
    throwDir: ItemThrowDirection = 'auto'
  ): void {
    this.audio.unlock();
    const t = this.touchStates[localIdx];
    if (!t) return;
    if (control === 'item' && active && !t.item) {
      t.itemJust = true;
      t.itemThrowDir = throwDir;
    }
    if (control === 'drift' && active && !t.drift) t.driftJust = true;
    t[control] = active;
  }

  setTouchSteer(localIdx: number, steerAnalog: number): void {
    this.setTouchJoystick(localIdx, steerAnalog, this.touchStates[localIdx]?.driveAnalog ?? 0);
  }

  setTouchJoystick(localIdx: number, steerAnalog: number, driveAnalog: number): void {
    this.audio.unlock();
    const t = this.touchStates[localIdx];
    if (!t) return;
    const clampedSteer = Math.max(-1, Math.min(1, steerAnalog));
    const clampedDrive = Math.max(-1, Math.min(1, driveAnalog));
    t.steerAnalog = Math.abs(clampedSteer) < 0.04 ? 0 : clampedSteer;
    t.driveAnalog = Math.abs(clampedDrive) < 0.08 ? 0 : clampedDrive;
    t.left = t.steerAnalog > 0.25;
    t.right = t.steerAnalog < -0.25;
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost(true);
  };

  private handleContextRestored = () => {
    this.callbacks.onContextLost(false);
  };

  private handleResize(): void {
    const w = this.container.clientWidth || 1280;
    const h = this.container.clientHeight || 720;
    this.renderer.setSize(w, h);
    if (this.particlePoints) {
      const mat = this.particlePoints.material as THREE.ShaderMaterial;
      if (mat.uniforms?.uScale) {
        mat.uniforms.uScale.value = h * 0.62;
      }
    }
    if (this.dustPoints) {
      const mat = this.dustPoints.material as THREE.ShaderMaterial;
      if (mat.uniforms?.uScale) {
        mat.uniforms.uScale.value = h * 0.65;
      }
    }
    if (!this.disposed && this.scene) {
      this.renderViewports();
    }
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    const target = e.target;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLElement && target.isContentEditable)
    ) {
      return;
    }
    this.audio.unlock();
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
      e.preventDefault();
    }
    if (!this.keysHeld.has(k)) {
      this.keyJustPressed.add(k);
    }
    this.keysHeld.add(k);
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keysHeld.delete(e.key.toLowerCase());
  };

  private handleWindowBlur = () => {
    this.keysHeld.clear();
    this.keyJustPressed.clear();
    this.touchStates = [makeEmptyTouch(), makeEmptyTouch(), makeEmptyTouch(), makeEmptyTouch()];
    this.audio.silenceLoops();
    if (typeof document !== 'undefined') {
      this.audio.setAppHidden(document.hidden);
    }
  };

  private readHumanInput(localIdx: number): ControlInput {
    const multiLocal = this.localSlots.length > 1;
    const t = this.touchStates[localIdx] ?? makeEmptyTouch();

    let throttle = t.throttle;
    let brake = t.brake;
    let left = t.left;
    let right = t.right;
    let drift = t.drift;
    let driftJustPressed = t.driftJust;
    let itemJustPressed = t.itemJust;
    let recoverJustPressed = t.recoverJust;

    if (localIdx === 0) {
      throttle = throttle || this.keysHeld.has('arrowup') || (!multiLocal && this.keysHeld.has('w'));
      left = left || this.keysHeld.has('arrowleft') || (!multiLocal && (this.keysHeld.has('a') || this.keysHeld.has('q')));
      right = right || this.keysHeld.has('arrowright') || (!multiLocal && this.keysHeld.has('d'));
      brake = brake || this.keysHeld.has('arrowdown') || (!multiLocal && this.keysHeld.has('s'));
      drift = drift || this.keysHeld.has('shift') || this.keysHeld.has(' ');
      driftJustPressed = driftJustPressed || this.keyJustPressed.has('shift') || this.keyJustPressed.has(' ');
      itemJustPressed =
        itemJustPressed ||
        this.keyJustPressed.has('e') ||
        this.keyJustPressed.has('enter') ||
        (!multiLocal && (this.keyJustPressed.has('f') || this.keyJustPressed.has('x')));
      recoverJustPressed = recoverJustPressed || this.keyJustPressed.has('r');
    } else if (localIdx === 1) {
      throttle = throttle || this.keysHeld.has('z') || this.keysHeld.has('w');
      left = left || this.keysHeld.has('q') || this.keysHeld.has('a');
      right = right || this.keysHeld.has('d');
      brake = brake || this.keysHeld.has('s');
      drift = drift || this.keysHeld.has('x');
      driftJustPressed = driftJustPressed || this.keyJustPressed.has('x');
      itemJustPressed = itemJustPressed || this.keyJustPressed.has('f');
      recoverJustPressed = recoverJustPressed || this.keyJustPressed.has('v');
    } else if (localIdx === 2) {
      throttle = throttle || this.keysHeld.has('i');
      left = left || this.keysHeld.has('j');
      right = right || this.keysHeld.has('l');
      brake = brake || this.keysHeld.has('k');
      drift = drift || this.keysHeld.has('u');
      driftJustPressed = driftJustPressed || this.keyJustPressed.has('u');
      itemJustPressed = itemJustPressed || this.keyJustPressed.has('o');
    }

    const itemThrowDir: ItemThrowDirection =
      t.itemJust && t.itemThrowDir !== 'auto'
        ? t.itemThrowDir
        : brake && itemJustPressed
        ? 'backward'
        : throttle && itemJustPressed
        ? 'forward'
        : 'auto';

    t.driftJust = false;
    t.itemJust = false;
    t.itemThrowDir = 'auto';
    t.recoverJust = false;

    // 360° central joystick drives forward/reverse directly; keyboard overrides to 1.0 when held
    const joyForward = t.driveAnalog > 0.14;
    const joyBrake = t.driveAnalog < -0.22;
    const effBrake = brake || joyBrake;
    const autoGo = this.autoThrottle && this.isCoarsePointer && this.phase === 'racing' && !effBrake;
    const effThrottle = throttle || joyForward || autoGo;
    const throttleAnalog =
      throttle || autoGo
        ? 1
        : joyForward
        ? Math.min(1, (t.driveAnalog - 0.14) / 0.86)
        : undefined;

    // Glide pitch control: joystick/key up = dive (+1 speed), down = pull up (-1 climb/distance)
    const pitchAnalog = Math.abs(t.driveAnalog) > 0.14
      ? Math.max(-1, Math.min(1, t.driveAnalog))
      : throttle && !brake
      ? 0.85
      : brake && !throttle
      ? -0.85
      : 0;

    return {
      throttle: effThrottle,
      throttleAnalog,
      brake: effBrake,
      left,
      right,
      steerAnalog: Math.abs(t.steerAnalog) > 0.02 ? t.steerAnalog : undefined,
      pitchAnalog,
      drift,
      useItem: itemJustPressed,
      itemJustPressed,
      itemThrowDir,
      driftJustPressed,
      recoverJustPressed,
    };
  }

  private isTouchDeviceHint(): boolean {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(pointer: coarse)').matches ?? false;
  }

  private spawnShockwave(x: number, y: number, z: number, colorHex: string, maxScale: number): void {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(1.0, 0.14, 8, 28),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 })
    );
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, y + 0.8, z);
    this.scene.add(mesh);
    this.shockwaves.push({ mesh, life: 0.55, maxLife: 0.55, maxScale });
  }

  private spawnProjectileMesh(kind: ProjectileKind): THREE.Group {
    const grp = new THREE.Group();
    if (kind === 'bob-omb') {
      const body = new THREE.Mesh(this.sharedBombGeo, this.sharedBombMat);
      body.position.y = 0.22;
      const fuse = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.14), this.sharedBombFuseMat);
      fuse.position.y = 0.96;
      grp.add(body, fuse);
    } else if (kind === 'ice-orb') {
      const orb = new THREE.Mesh(this.sharedIceOrbGeo, this.sharedIceOrbMat);
      orb.position.y = 0.2;
      grp.add(orb);
    } else {
      const domeMat =
        kind === 'red-shell'
          ? this.sharedRedShellMat
          : kind === 'blue-shell'
          ? this.sharedBlueShellMat
          : this.sharedShellDomeMat;
      const stripeMat =
        kind === 'red-shell'
          ? this.sharedRedStripeMat
          : kind === 'blue-shell'
          ? this.sharedBlueStripeMat
          : this.sharedShellStripeMat;
      const dome = new THREE.Mesh(this.sharedShellDomeGeo, domeMat);
      dome.position.y = 0.08;
      const rim = new THREE.Mesh(this.sharedShellRimGeo, this.sharedShellRimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.06;
      const stripe = new THREE.Mesh(this.sharedShellStripeGeo, stripeMat);
      stripe.position.y = 0.36;
      grp.add(dome, rim, stripe);
    }
    return grp;
  }

  private useKartItem(kart: KartPhysicsState, throwDir: ItemThrowDirection = 'auto'): void {
    const item: ItemType | null = kart.item;
    if (!item || kart.itemRouletteTimer > 0) return;

    // Multi-charge items: mega-turbo & ice-flower
    if (item === 'mega-turbo') {
      if (kart.megaTurboCharges <= 0) kart.megaTurboCharges = 3;
      kart.megaTurboCharges -= 1;
      kart.boostTimer = Math.max(kart.boostTimer, 1.55);
      kart.boostStrength = Math.max(kart.boostStrength, 18.0);
      if (kart.megaTurboCharges <= 0) advanceKartItemQueue(kart);
      if (kart.isHuman) {
        this.audio.playBoost(3);
        this.setEventBanner(kart.playerSlot, `TRIPLE TURBO (${kart.megaTurboCharges} REST.)`);
      }
      this.burstParticles(kart.x, kart.y + 0.6, kart.z, '#fb923c', 12, 6.5);
      return;
    }

    if (item === 'ice-flower') {
      if (kart.iceCharges <= 0) kart.iceCharges = 3;
      kart.iceCharges -= 1;
      const fx = -Math.sin(kart.heading);
      const fz = -Math.cos(kart.heading);
      const goBack = throwDir === 'backward';
      const dirMul = goBack ? -1 : 1;
      const launchHeading = goBack ? kart.heading + Math.PI : kart.heading;
      const orbGroup = this.spawnProjectileMesh('ice-orb');
      orbGroup.position.set(kart.x + fx * 2.5 * dirMul, kart.y + 0.85, kart.z + fz * 2.5 * dirMul);
      this.scene.add(orbGroup);
      this.greenShells.push({
        kind: 'ice-orb',
        mesh: orbGroup,
        ownerId: kart.id,
        x: orbGroup.position.x,
        y: orbGroup.position.y,
        z: orbGroup.position.z,
        vy: 3.5,
        heading: launchHeading,
        speed: goBack ? 48 : Math.max(54, kart.speed + 26),
        life: 6.5,
        bouncesLeft: 3,
        bounceCooldown: 0,
        sampleHintIdx: Math.floor(kart.trackT * this.samples.length),
      });
      if (kart.iceCharges <= 0) advanceKartItemQueue(kart);
      if (kart.isHuman) {
        this.greenShells[this.greenShells.length - 1].eventId = this.emitItemEvent(
          kart,
          'ice-flower',
          orbGroup.position.x,
          orbGroup.position.y,
          orbGroup.position.z,
          launchHeading
        ) ?? undefined;
        this.audio.playIce();
        this.setEventBanner(kart.playerSlot, goBack ? 'GLACE ARRIÈRE !' : 'BOULE DE GLACE !');
      }
      return;
    }

    // Consume current item & auto-promote secondary reserve slot
    advanceKartItemQueue(kart);
    const fx = -Math.sin(kart.heading);
    const fz = -Math.cos(kart.heading);

    if (item === 'mushroom') {
      kart.boostTimer = Math.max(kart.boostTimer, 2.15);
      kart.boostStrength = Math.max(kart.boostStrength, 18.8);
      if (kart.isHuman) {
        this.audio.playMushroom();
        this.setEventBanner(kart.playerSlot, 'CHAMPIGNON !');
      }
      this.burstParticles(kart.x, kart.y + 0.6, kart.z, '#ef4444', 10, 6.5);
      this.burstParticles(kart.x, kart.y + 0.6, kart.z, '#fef08a', 8, 5.5);
    } else if (item === 'star') {
      kart.starTimer = 7.2;
      kart.invulnTimer = Math.max(kart.invulnTimer, 7.2);
      kart.freezeTimer = 0;
      kart.shrinkTimer = 0;
      kart.slowMalusTimer = 0;
      kart.activeMalusLabel = null;
      if (kart.isHuman) {
        this.audio.playStar();
        this.setEventBanner(kart.playerSlot, 'SUPER ÉTOILE !');
      }
      this.spawnShockwave(kart.x, kart.y, kart.z, '#facc15', 12);
    } else if (item === 'bullet-bill') {
      kart.bulletTimer = this.mode === 'battle' ? 2.6 : 4.8;
      kart.invulnTimer = Math.max(kart.invulnTimer, kart.bulletTimer + 0.5);
      kart.freezeTimer = 0;
      kart.shrinkTimer = 0;
      kart.slowMalusTimer = 0;
      kart.activeMalusLabel = null;
      if (kart.isHuman) {
        this.audio.playBulletBill();
        this.setEventBanner(kart.playerSlot, 'BILL BALLE !');
      }
      this.burstParticles(kart.x, kart.y + 0.8, kart.z, '#f97316', 18, 7.5);
    } else if (item === 'feather') {
      kart.vy = Math.max(kart.vy, 14.5);
      kart.grounded = false;
      kart.trickAnimTimer = 0.6;
      kart.boostTimer = Math.max(kart.boostTimer, 1.35);
      kart.boostStrength = Math.max(kart.boostStrength, 13.0);
      if (kart.isHuman) {
        this.audio.playFeather();
        this.setEventBanner(kart.playerSlot, 'SAUT PLUME !');
      }
      this.burstParticles(kart.x, kart.y + 0.4, kart.z, '#e0f2fe', 12, 5.5);
    } else if (item === 'kamek') {
      this.spawnShockwave(kart.x, kart.y, kart.z, '#a855f7', 28);
      if (kart.isHuman) {
        this.audio.playKamek();
        this.setEventBanner(kart.playerSlot, 'MAGIE DE KAMEK !');
      }
      const pool: ItemType[] = ['banana', 'mushroom', 'red-shell', 'ice-flower', 'feather', 'bob-omb'];
      for (const other of this.karts) {
        if (other.id === kart.id || other.starTimer > 0 || other.bulletTimer > 0) continue;
        this.burstParticles(other.x, other.y + 1.2, other.z, '#c084fc', 12, 6);
        other.shrinkTimer = 4.2;
        other.activeMalusLabel = 'RÉTRÉCI !';
        if (other.item && !isRearGuardItem(other.item)) {
          other.item = pool[Math.floor(this.rng() * pool.length)];
        }
        other.hitsTakenCount += 1;
        kart.itemsHitCount += 1;
        if (other.isHuman) this.setEventBanner(other.playerSlot, 'SORT DE KAMEK !');
      }
    } else if (item === 'shield') {
      kart.shieldTimer = 7.0;
      if (kart.isHuman) {
        this.audio.playShield();
        this.setEventBanner(kart.playerSlot, 'ÉGIDE ACTIF');
      }
    } else if (item === 'magnet') {
      kart.magnetTimer = 7.5;
      kart.boostTimer = Math.max(kart.boostTimer, 0.85);
      kart.boostStrength = Math.max(kart.boostStrength, 7.5);
      if (kart.isHuman) {
        this.audio.playMagnet();
        this.setEventBanner(kart.playerSlot, 'AIMANT PIÈCES');
      }
      this.spawnShockwave(kart.x, kart.y, kart.z, '#fbbf24', 10);
    } else if (item === 'emp') {
      this.spawnShockwave(kart.x, kart.y, kart.z, '#38bdf8', 22);
      if (kart.isHuman) {
        this.audio.playEmp();
        this.setEventBanner(kart.playerSlot, 'ONDE IEM !');
      }
      for (const other of this.karts) {
        if (other.id === kart.id) continue;
        if (Math.hypot(other.x - kart.x, other.z - kart.z) < 22) {
          if (other.shieldTimer > 0 || other.starTimer > 0) {
            if (other.starTimer <= 0) other.shieldTimer = 0;
          } else if (other.invulnTimer <= 0) {
            other.slowMalusTimer = 3.2;
            other.activeMalusLabel = 'IEM !';
            other.hitsTakenCount += 1;
            kart.itemsHitCount += 1;
            if (other.isHuman) {
              this.audio.playSpinout();
              this.setEventBanner(other.playerSlot, 'RALENTI IEM !');
              const vIdx = this.localSlots.indexOf(other.playerSlot);
              if (vIdx >= 0) this.traumas[vIdx] = Math.max(this.traumas[vIdx], 0.55);
            }
          }
        }
      }
    } else if (item === 'curse') {
      const sorted = sortKartsByRank(this.karts);
      const leader = sorted.find((k) => k.id !== kart.id) ?? sorted[0];
      if (leader && leader.id !== kart.id) {
        this.burstParticles(leader.x, leader.y + 1.4, leader.z, '#a855f7', 18, 7);
        if (leader.shieldTimer > 0) {
          leader.shieldTimer = 0;
        } else if (leader.invulnTimer <= 0 && leader.starTimer <= 0) {
          leader.slowMalusTimer = 3.8;
          leader.smokeMalusTimer = 3.8;
          leader.activeMalusLabel = 'MALÉDICTION';
          leader.hitsTakenCount += 1;
          kart.itemsHitCount += 1;
          if (leader.isHuman) {
            this.audio.playCurse();
            this.setEventBanner(leader.playerSlot, 'MALÉDICTION !');
          }
        }
      }
      if (kart.isHuman) {
        this.audio.playCurse();
        this.setEventBanner(kart.playerSlot, 'MALÉDICTION LANCÉE !');
      }
    } else if (item === 'shell' || item === 'red-shell' || item === 'blue-shell' || item === 'bob-omb') {
      const kind: ProjectileKind = item === 'shell' ? 'green-shell' : item;
      const goBack = kind !== 'blue-shell' && throwDir === 'backward';
      const dirMul = goBack ? -1 : 1;
      const launchHeading = goBack ? kart.heading + Math.PI : kart.heading;
      const projGroup = this.spawnProjectileMesh(kind);
      projGroup.position.set(kart.x + fx * 2.7 * dirMul, kart.y + 0.55, kart.z + fz * 2.7 * dirMul);
      this.scene.add(projGroup);
      let targetId: number | undefined;
      if (kind === 'blue-shell') {
        const sorted = this.mode === 'battle'
          ? sortKartsForBattle(this.karts, this.battleVariant)
          : sortKartsByRank(this.karts);
        targetId = (sorted.find((k) => k.id !== kart.id) ?? sorted[0])?.id;
      } else if (kind === 'red-shell' && !goBack) {
        let bestDist = Infinity;
        for (const other of this.karts) {
          if (other.id === kart.id) continue;
          const d = Math.hypot(other.x - kart.x, other.z - kart.z);
          if (d < bestDist) {
            bestDist = d;
            targetId = other.id;
          }
        }
      } else if (kind === 'red-shell' && goBack) {
        // When thrown backward, home onto nearest rival BEHIND the thrower!
        let bestDist = Infinity;
        for (const other of this.karts) {
          if (other.id === kart.id) continue;
          const dx = other.x - kart.x;
          const dz = other.z - kart.z;
          const dot = dx * fx + dz * fz;
          if (dot > 1.5) continue;
          const d = Math.hypot(dx, dz);
          if (d < bestDist) {
            bestDist = d;
            targetId = other.id;
          }
        }
      }
      this.greenShells.push({
        kind,
        mesh: projGroup,
        ownerId: kart.id,
        x: projGroup.position.x,
        y: projGroup.position.y,
        z: projGroup.position.z,
        vy: kind === 'bob-omb' ? (goBack ? 4.2 : 7.2) : 0,
        heading: launchHeading,
        speed:
          kind === 'bob-omb'
            ? goBack
              ? 18
              : Math.max(24, kart.speed * 0.72 + 12)
            : goBack
            ? 56
            : Math.max(60, kart.speed + 32),
        life: kind === 'bob-omb' ? 2.4 : kind === 'blue-shell' ? 12 : 9.0,
        bouncesLeft: kind === 'green-shell' ? 5 : 2,
        bounceCooldown: 0,
        sampleHintIdx: Math.floor(kart.trackT * this.samples.length),
        targetId,
      });
      if (kart.isHuman) {
        this.greenShells[this.greenShells.length - 1].eventId = this.emitItemEvent(
          kart,
          item,
          projGroup.position.x,
          projGroup.position.y,
          projGroup.position.z,
          launchHeading
        ) ?? undefined;
        if (kind === 'red-shell') {
          this.audio.playRedShell();
          this.setEventBanner(kart.playerSlot, goBack ? 'ROUGE ARRIÈRE !' : 'CARAPACE ROUGE !');
        } else if (kind === 'blue-shell') {
          this.audio.playBlueShell();
          this.setEventBanner(kart.playerSlot, 'CARAPACE BLEUE !');
        } else if (kind === 'bob-omb') {
          this.audio.playBananaDrop();
          this.setEventBanner(kart.playerSlot, goBack ? 'BOMBE LÂCHÉE !' : 'BOB-OMB !');
        } else {
          this.audio.playShellLaunch();
          this.setEventBanner(kart.playerSlot, goBack ? 'VERTE ARRIÈRE !' : 'CARAPACE VERTE !');
        }
      }
    } else if (item === 'banana') {
      const goForward = throwDir === 'forward';
      const bGroup = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const ang = (p / 3) * Math.PI * 2;
        const flap = new THREE.Mesh(this.sharedBananaFlapGeo, this.sharedBananaPeelMat);
        flap.position.set(Math.cos(ang) * 0.38, 0.32, Math.sin(ang) * 0.38);
        flap.rotation.z = Math.cos(ang) * 0.85;
        flap.rotation.x = -Math.sin(ang) * 0.85;
        bGroup.add(flap);
      }
      const core = new THREE.Mesh(this.sharedBananaCoreGeo, this.sharedBananaPeelMat);
      core.position.y = 0.56;
      const stem = new THREE.Mesh(this.sharedBananaStemGeo, this.sharedBananaStemMat);
      stem.position.y = 0.98;
      bGroup.add(core, stem);
      if (goForward) {
        bGroup.position.set(kart.x + fx * 2.4, kart.y + 0.95, kart.z + fz * 2.4);
      } else {
        bGroup.position.set(kart.x - fx * 2.8, kart.y + 0.08, kart.z - fz * 2.8);
      }
      this.scene.add(bGroup);
      this.bananaHazards.push({
        mesh: bGroup,
        ownerId: kart.id,
        x: bGroup.position.x,
        y: bGroup.position.y,
        z: bGroup.position.z,
        vx: goForward ? fx * Math.max(26, kart.speed + 18) : 0,
        vy: goForward ? 9.5 : 0,
        vz: goForward ? fz * Math.max(26, kart.speed + 18) : 0,
        life: 45,
      });
      if (kart.isHuman) {
        this.bananaHazards[this.bananaHazards.length - 1].eventId = this.emitItemEvent(
          kart,
          'banana',
          bGroup.position.x,
          bGroup.position.y,
          bGroup.position.z,
          kart.heading
        ) ?? undefined;
        this.audio.playBananaDrop();
        this.setEventBanner(kart.playerSlot, goForward ? 'BANANE LANCÉE !' : 'BANANE LÂCHÉE !');
      }
    }
  }

  private burstParticles(x: number, y: number, z: number, colorHex: string, count: number, spread: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = spread * (0.4 + Math.random() * 0.7);
      this.spawnParticle(
        x,
        y,
        z,
        Math.cos(a) * sp,
        2.5 + Math.random() * 5.0,
        Math.sin(a) * sp,
        colorHex,
        0.35 + Math.random() * 0.3,
        0.22 + Math.random() * 0.14
      );
    }
  }

  private setLapBanner(slot: number, text: string): void {
    this.lapBanners[slot] = { text, ttl: 2.0 };
  }

  private setEventBanner(slot: number, text: string, ttl = 1.35): void {
    this.eventBanners[slot] = { text, ttl };
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        this.frameId = window.setTimeout(this.tick, SOFTWARE_GL_FRAME_DELAY_MS);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, SOFTWARE_GL_SYNC_POLL_MS);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(this.tick, SOFTWARE_GL_FRAME_DELAY_MS);
        }
      };
      this.frameId = window.setTimeout(poll, SOFTWARE_GL_SYNC_POLL_MS);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();

    // The simulation already runs at a fixed 60Hz. Avoid doing a full visual update/render
    // on every refresh of high-refresh-rate displays; preserve cadence with a deadline accumulator.
    if (!this.isSoftwareGl) {
      if (this.nextRenderAtMs === 0 || now - this.nextRenderAtMs > 200) {
        this.nextRenderAtMs = now;
      }
      if (now + 0.5 < this.nextRenderAtMs) {
        this.scheduleNextTick();
        return;
      }
      do {
        this.nextRenderAtMs += TARGET_RENDER_INTERVAL_MS;
      } while (this.nextRenderAtMs <= now);
    }

    const rawDt = (now - this.lastFrameMs) / 1000;
    this.lastFrameMs = now;
    const clampedDt = Math.min(0.05, Math.max(0.004, rawDt));
    this.frameCount++;

    if (this.sceneAssets.boostPadTextures?.length) {
      for (const tex of this.sceneAssets.boostPadTextures) {
        tex.offset.y -= clampedDt * 1.8;
      }
    } else if (this.sceneAssets.boostPadTex) {
      this.sceneAssets.boostPadTex.offset.y -= clampedDt * 1.8;
    }
    if (this.sceneAssets.animatedWater) {
      const wMesh = this.sceneAssets.animatedWater;
      if (wMesh.userData.baseY === undefined) {
        wMesh.userData.baseY = wMesh.position.y;
      }
      const baseY = wMesh.userData.baseY as number;
      wMesh.position.y = baseY + Math.sin(now * 0.0022) * (baseY < -1 ? 0.08 : 0.14);
      const wMat = wMesh.material as THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial;
      const isLava = this.circuit.biome === 'volcano';
      const uSpeed = isLava ? 0.018 : 0.032;
      const vSpeed = isLava ? 0.012 : 0.022;
      if (wMat.map) {
        wMat.map.offset.x = (wMat.map.offset.x + clampedDt * uSpeed) % 1;
        wMat.map.offset.y = (wMat.map.offset.y + clampedDt * vSpeed) % 1;
      }
      if ('bumpMap' in wMat && wMat.bumpMap) {
        wMat.bumpMap.offset.x = (wMat.bumpMap.offset.x - clampedDt * uSpeed * 0.65) % 1;
        wMat.bumpMap.offset.y = (wMat.bumpMap.offset.y + clampedDt * vSpeed * 0.8) % 1;
      }
    }
    if (this.sceneAssets.cloudGroup) {
      this.sceneAssets.cloudGroup.rotation.y += clampedDt * 0.008;
    }
    if (this.sceneAssets.floatingProps) {
      for (const fp of this.sceneAssets.floatingProps) {
        fp.obj.position.y = fp.baseY + Math.sin(now * fp.speed + fp.phase) * fp.amp;
        fp.obj.rotation.y += clampedDt * fp.spin;
      }
    }
    // Cadence non-critical distant decoration and module animations to ~30Hz.
    const updateDecorFrame = (this.frameCount & 1) === 0;
    this.trackModuleVisualAccumulator += clampedDt;
    const updateTrackModuleVisualsFrame = this.trackModuleVisualAccumulator >= 1 / 30;
    if (updateTrackModuleVisualsFrame) {
      this.trackModuleVisualAccumulator %= 1 / 30;
    }
    if (updateDecorFrame && this.sceneAssets.flagState) {
      const fs = this.sceneAssets.flagState;
      const tWave = now * 0.0048;
      for (let i = 0; i < fs.count; i++) {
        _dummy.position.set(fs.baseX[i], fs.baseY[i] + Math.sin(tWave + i * 0.7) * 0.06, fs.baseZ[i]);
        _dummy.rotation.set(0, fs.baseYaw[i] + Math.sin(tWave + i * 0.9) * 0.22, 0);
        _dummy.scale.set(1 + Math.sin(tWave * 1.4 + i) * 0.06, 1, 1);
        _dummy.updateMatrix();
        fs.mesh.setMatrixAt(i, _dummy.matrix);
      }
      fs.mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.sceneAssets.lampGlowMat) {
      const baseOp = this.circuit.biome === 'city' || this.circuit.biome === 'volcano' ? 0.72 : 0.44;
      this.sceneAssets.lampGlowMat.opacity = baseOp + Math.sin(now * 0.0028) * 0.08;
    }
    if (updateDecorFrame && this.sceneAssets.ambientParticles) {
      const ap = this.sceneAssets.ambientParticles;
      const decorDt = clampedDt * 2;
      const posAttr = ap.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < posAttr.count; i++) {
        const idx = i * 3;
        let py = arr[idx + 1] + ap.speedY * decorDt;
        if (py < ap.minY) py += ap.spanY;
        else if (py > ap.minY + ap.spanY) py -= ap.spanY;
        arr[idx] += Math.sin(now * 0.001 + i) * ap.driftX * decorDt;
        arr[idx + 1] = py;
        arr[idx + 2] += Math.cos(now * 0.0009 + i * 0.7) * ap.driftZ * decorDt;
      }
      posAttr.needsUpdate = true;
    }
    if (this.sceneAssets.sunLight && this.sceneAssets.sunLight.castShadow && this.karts.length > 0) {
      const focusKart = this.karts[this.localKartIndices[0]] ?? this.karts[0];
      _tmpSunDir.set(...this.circuit.sunPos).normalize();
      const sLight = this.sceneAssets.sunLight;
      // Snap shadow target to texel grid so road shadows stay rock-solid with zero shimmering
      const shadowSpan = 136;
      const texelWorld = shadowSpan / Math.max(256, sLight.shadow.mapSize.x || 1024);
      const snapX = Math.round(focusKart.x / texelWorld) * texelWorld;
      const snapZ = Math.round(focusKart.z / texelWorld) * texelWorld;
      const snapY = Math.round(focusKart.y / (texelWorld * 2)) * (texelWorld * 2);
      sLight.target.position.set(snapX, snapY, snapZ);
      sLight.position.set(
        snapX + _tmpSunDir.x * 125,
        snapY + Math.max(55, _tmpSunDir.y * 125),
        snapZ + _tmpSunDir.z * 125
      );
      sLight.target.updateMatrixWorld();
    }

    if (this.phase === 'racing' && this.countdownTargetAtMs !== null) {
      this.countdownTimer = Math.max(0, (this.countdownTargetAtMs - now) / 1000);
      if (this.countdownTimer <= 0) this.countdownTargetAtMs = null;
    }

    if (this.phase === 'title') {
      this.stepAttractMode(clampedDt, now);
    } else if (this.phase === 'racing') {
      // Strict decoupling: fixed-timestep simulation only inside accumulator (no duplicate visual passes!)
      const FIXED_DT = 1 / 60;
      this.accumulator = Math.min(this.accumulator + clampedDt, FIXED_DT * 3);
      while (this.accumulator >= FIXED_DT) {
        this.stepRacing(FIXED_DT, now);
        this.accumulator -= FIXED_DT;
        this.keyJustPressed.clear();
        if (this.phase !== 'racing') break;
      }
      if (this.phase === 'racing') {
        const isBattle = this.mode === 'battle' && this.battleExtras !== null;
        this.animatePickups(clampedDt, now);
        this.updateShockwaves(clampedDt);
        this.updateParticles(clampedDt);
        if (updateTrackModuleVisualsFrame && !isBattle && this.countdownTimer <= 0 && this.hitstopTimer <= 0) {
          const leaderLapVis = this.karts.reduce((m, r) => Math.max(m, r.lap), 1);
          updateTrackModulesVisuals(this.modulesVisualRig, this.circuit, this.samples, this.elapsedTrackTime, leaderLapVis);
        }
        this.updateVisualRigs(clampedDt, now);
        const primaryKart = this.karts[this.localKartIndices[0]] ?? this.karts[0];
        if (primaryKart && this.countdownTimer <= 0 && this.hitstopTimer <= 0) {
          this.audio.updateEngine(
            primaryKart.speed / 36,
            primaryKart.drifting,
            primaryKart.driftTier,
            primaryKart.boostTimer > 0 || primaryKart.starTimer > 0 || primaryKart.bulletTimer > 0
          );
        }
        this.localKartIndices.forEach((ki, vIdx) => {
          if (this.karts[ki]) {
            this.updateCamera(this.karts[ki], this.camPos[vIdx], this.camLook[vIdx], this.cams[vIdx], this.traumas[vIdx], clampedDt, false, vIdx);
          }
        });
        this.hudTimer += clampedDt;
        if (this.hudTimer >= 0.08) {
          this.hudTimer = 0;
          this.pushHudSnapshot();
        }
      }
    } else if (this.phase === 'finished') {
      this.finishTimer += clampedDt;
      this.finishConfettiTimer -= clampedDt;
      this.attractAngle += clampedDt * 0.42;
      this.updateParticles(clampedDt);
      this.updateShockwaves(clampedDt);

      if (this.podiumActive && this.podiumGroup) {
        // Real 3D Grand Prix Podium staging
        const P = this.podiumGroup.position;
        if (this.podiumTrophy) {
          this.podiumTrophy.rotation.y += clampedDt * 1.4;
          this.podiumTrophy.position.y = 4.95 + Math.sin(this.finishTimer * 2.6) * 0.16;
        }
        for (const item of this.podiumRigs) {
          const hopAmp = item.rank === 1 ? 0.16 : item.rank === 2 ? 0.09 : 0.06;
          const hopSpeed = item.rank === 1 ? 5.2 : 3.8;
          item.rig.root.position.y = item.baseY + Math.abs(Math.sin(this.finishTimer * hopSpeed + item.phase)) * hopAmp;
          item.rig.driverGroup.rotation.z = Math.sin(this.finishTimer * 4.5 + item.phase) * 0.08;
          item.rig.allWheelMeshes.forEach((w) => {
            w.rotation.x += clampedDt * 6;
          });
        }
        if (this.finishConfettiTimer <= 0) {
          this.finishConfettiTimer = 0.36;
          const colors = ['#f5a623', '#22d3ee', '#f472b6', '#4ade80', '#ffffff', '#fde047'];
          for (let b = 0; b < 3; b++) {
            const ox = P.x + (b - 1) * 4.4 + (Math.random() - 0.5) * 1.4;
            this.spawnConfettiBurst(ox, P.y + 4.8, P.z - 2.2, colors[Math.floor(Math.random() * colors.length)], 8);
          }
        }
        const swayX = Math.sin(this.finishTimer * 0.55) * 2.4;
        const distZ = 14.5 + Math.sin(this.finishTimer * 0.35) * 1.1;
        _tmpCamPos.set(P.x + swayX, P.y + 3.85 + Math.sin(this.finishTimer * 0.4) * 0.35, P.z + distZ);
        _tmpLook.set(P.x, P.y + 2.0, P.z);
        this.camPos[0].lerp(_tmpCamPos, 1 - Math.exp(-4.0 * clampedDt));
        this.camLook[0].lerp(_tmpLook, 1 - Math.exp(-4.5 * clampedDt));
        this.cams[0].fov = 52;
        this.cams[0].updateProjectionMatrix();
        this.cams[0].position.copy(this.camPos[0]);
        this.cams[0].lookAt(this.camLook[0]);
      } else {
        // Every-race finish celebration: gentle cruise + front-3/4 swooping camera + confetti bursts!
        const primary = this.karts[this.localKartIndices[0]] ?? this.karts[0];
        if (primary) {
          // Cruise smoothly forward along heading with soft deceleration
          if (primary.speed > 9) {
            primary.speed = Math.max(9, primary.speed - clampedDt * 8.5);
          }
          const fx = -Math.sin(primary.heading);
          const fz = -Math.cos(primary.heading);
          primary.x += fx * primary.speed * clampedDt * 0.4;
          primary.z += fz * primary.speed * clampedDt * 0.4;
          primary.wheelSpin += clampedDt * primary.speed * 1.1;
          if (this.mode !== 'battle' && this.samples.length > 0) {
            clampKartInsideGuardrail(primary, this.samples, this.circuit);
          }
          if (this.finishConfettiTimer <= 0) {
            this.finishConfettiTimer = 0.28;
            const palette = primary.rank <= 3
              ? ['#f5a623', '#22d3ee', '#f472b6', '#4ade80', '#fde047']
              : ['#38bdf8', '#f5a623', '#e2e8f0'];
            this.spawnConfettiBurst(
              primary.x,
              primary.y + 2.8,
              primary.z,
              palette[Math.floor(Math.random() * palette.length)],
              10
            );
          }
          this.updateVisualRigs(clampedDt, now);
          const rig0 = this.rigs[this.localKartIndices[0]] ?? this.rigs[0];
          if (rig0 && primary.rank <= 3) {
            rig0.root.position.y += Math.abs(Math.sin(this.finishTimer * 6.5)) * 0.14;
          }
          // Smooth cinematic front-3/4 orbit swinging across the winner's nose
          const orbitAng = primary.heading + Math.PI * 0.22 + Math.sin(this.finishTimer * 0.72) * 0.9;
          const ox = Math.sin(orbitAng) * 9.8;
          const oz = Math.cos(orbitAng) * 9.8;
          _tmpCamPos.set(
            primary.x + ox,
            primary.y + 3.4 + Math.sin(this.finishTimer * 0.9) * 0.45,
            primary.z + oz
          );
          _tmpLook.set(primary.x, primary.y + 1.25, primary.z);
          this.camPos[0].lerp(_tmpCamPos, 1 - Math.exp(-3.8 * clampedDt));
          this.camLook[0].lerp(_tmpLook, 1 - Math.exp(-5.0 * clampedDt));
          this.cams[0].fov = 55;
          this.cams[0].updateProjectionMatrix();
          this.cams[0].position.copy(this.camPos[0]);
          this.cams[0].lookAt(this.camLook[0]);
        }
      }
    }

    this.renderViewports();
    this.keyJustPressed.clear();
    this.scheduleNextTick();
  };

  private stepAttractMode(dt: number, now: number): void {
    this.attractAngle += dt * 0.24;
    for (let i = 0; i < this.karts.length; i++) {
      const k = this.karts[i];
      const nextT = (k.trackT + dt * (0.02 + (i % 3) * 0.0022)) % 1;
      const s = sampleTrackAtT(this.samples, nextT);
      const lat = (i % 2 === 0 ? -2.6 : 2.6) + Math.sin(now * 0.001 + i) * 0.8;
      k.trackT = nextT;
      k.x = s.x + s.rx * lat;
      k.y = s.y;
      k.z = s.z + s.rz * lat;
      k.heading = computeTrackHeading(s);
      k.speed = 28;
      k.wheelSpin += dt * 42;
      k.boostTimer = i === 0 && Math.sin(now * 0.002) > 0.65 ? 0.5 : 0;
    }
    this.animatePickups(dt, now);
    this.updateVisualRigs(dt, now);

    const pack = this.karts[2] ?? this.karts[0];
    const fx = -Math.sin(pack.heading);
    const fz = -Math.cos(pack.heading);
    const rx = -fz;
    const rz = fx;
    const sway = Math.sin(this.attractAngle * 0.9) * 1.8;
    _tmpCamPos.set(
      pack.x - fx * 13.5 - rx * (3.6 + sway),
      pack.y + 5.4 + Math.sin(this.attractAngle * 0.6) * 0.8,
      pack.z - fz * 13.5 - rz * (3.6 + sway)
    );
    _tmpLook.set(pack.x + fx * 12 - rx * 2.8, pack.y + 1.35, pack.z + fz * 12 - rz * 2.8);
    this.camPos[0].lerp(_tmpCamPos, 1 - Math.exp(-3.5 * dt));
    this.camLook[0].lerp(_tmpLook, 1 - Math.exp(-5.0 * dt));
    this.cams[0].position.copy(this.camPos[0]);
    this.cams[0].lookAt(this.camLook[0]);
  }

  private stepRacing(dt: number, now: number): void {
    for (let i = 0; i < this.traumas.length; i++) {
      this.traumas[i] = Math.max(0, this.traumas[i] - dt * 2.2);
    }
    for (let i = 0; i < this.lapBanners.length; i++) {
      if (this.lapBanners[i]) {
        this.lapBanners[i]!.ttl -= dt;
        if (this.lapBanners[i]!.ttl <= 0) this.lapBanners[i] = null;
      }
      if (this.eventBanners[i]) {
        this.eventBanners[i]!.ttl -= dt;
        if (this.eventBanners[i]!.ttl <= 0) this.eventBanners[i] = null;
      }
    }

    const isBattle = this.mode === 'battle' && this.battleExtras !== null;

    // Countdown sequence 3 -> 2 -> 1 -> GO! with Mario Kart start-boost timing
    if (this.countdownTimer > 0) {
      this.countdownTimer = Math.max(0, this.countdownTimer - dt);
      // Track when each human player first presses throttle during countdown
      this.localKartIndices.forEach((ki, vIdx) => {
        const inp = this.readHumanInput(vIdx);
        if (inp.throttle && this.throttlePressCountdown[vIdx] === null) {
          this.throttlePressCountdown[vIdx] = this.countdownTimer;
        } else if (!inp.throttle && this.countdownTimer > 0.25) {
          this.throttlePressCountdown[vIdx] = null;
        }
        const k = this.karts[ki];
        if (k && inp.throttle && Math.random() < 0.35) {
          const fx = -Math.sin(k.heading);
          const fz = -Math.cos(k.heading);
          this.spawnParticle(k.x - fx * 1.4, k.y + 0.4, k.z - fz * 1.4, (Math.random() - 0.5) * 2, 1.5, (Math.random() - 0.5) * 2, this.countdownTimer <= 2.1 ? '#ffd60a' : '#94a3b8', 0.22, 0.2);
        }
      });

      if (!this.countdownMusicStarted && this.countdownTimer <= 3.05) {
        this.countdownMusicStarted = true;
        this.audio.setMusicTrack('countdown', { restart: true });
      }
      const countInt = Math.ceil(this.countdownTimer);
      if (countInt !== this.lastCountdownInt && countInt <= 3) {
        this.lastCountdownInt = countInt;
        this.updateStartLights(countInt);
        if (countInt > 0) {
          this.audio.playCountdown(false);
        } else {
          this.audio.playCountdown(true);
          this.audio.setMusicTrack('race', { restart: true });
          this.localKartIndices.forEach((ki, vIdx) => {
            const k = this.karts[ki];
            if (!k) return;
            const inp = this.readHumanInput(vIdx);
            const res = evaluateStartBoost(this.throttlePressCountdown[vIdx], inp.throttle);
            if (res === 'turbo') {
              k.boostTimer = 1.65;
              k.boostStrength = 16.5;
              this.setEventBanner(k.playerSlot, 'DÉPART TURBO !');
              this.burstParticles(k.x, k.y + 0.5, k.z, '#ffd60a', 16, 6.5);
              this.audio.playBoost(2);
            } else if (res === 'mini') {
              k.boostTimer = 0.9;
              k.boostStrength = 10.5;
              this.setEventBanner(k.playerSlot, 'BON DÉPART !');
              this.burstParticles(k.x, k.y + 0.5, k.z, '#38bdf8', 10, 5);
            } else if (res === 'stall') {
              k.stallTimer = 1.1;
              this.setEventBanner(k.playerSlot, 'CALAGE !');
              this.audio.playStall();
              this.burstParticles(k.x, k.y + 0.6, k.z, '#475569', 14, 4.5);
            }
          });
        }
      }
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    this.raceTime += dt;
    if (isBattle) {
      this.battleTimeLeft = Math.max(0, this.battleTimeLeft - dt);
      if (this.shinePickupCooldown > 0) this.shinePickupCooldown = Math.max(0, this.shinePickupCooldown - dt);
      if (!this.finalLapMusicPlayed && this.battleTimeLeft <= 30 && this.battleTimeLeft > 0) {
        this.finalLapMusicPlayed = true;
        this.audio.triggerFinalLap();
      }
    }
    const primaryKart = this.karts[this.localKartIndices[0]] ?? this.karts[0];

    const syncConnected = Boolean(this.syncClient && this.syncClient.getSnapshot().connected);

    for (let i = 0; i < this.karts.length; i++) {
      const k = this.karts[i];
      const remoteEntry = !k.isHuman ? this.remoteStates.get(k.playerSlot) : undefined;
      const isRemoteHuman = !k.isHuman && this.remoteHumanSlots.has(k.playerSlot);
      if (remoteEntry && now - remoteEntry.receivedAt < 6500) {
        const rp = remoteEntry.pkt;
        const ageSec = Math.min(0.4, Math.max(0, (now - remoteEntry.receivedAt) / 1000));
        // Velocity dead-reckoning between Bluetooth packets keeps remote karts silky smooth
        const fx = -Math.sin(rp.heading);
        const fz = -Math.cos(rp.heading);
        const targetX = rp.x + fx * rp.speed * ageSec * 0.65;
        const targetZ = rp.z + fz * rp.speed * ageSec * 0.65;
        const blend = Math.min(1, dt * 16);
        k.x += (targetX - k.x) * blend;
        k.y += (rp.y - k.y) * blend;
        k.z += (targetZ - k.z) * blend;
        k.heading += normalizeAngleDiff(rp.heading - k.heading) * blend;
        k.speed = rp.speed;
        k.drifting = rp.drifting;
        k.driftTier = rp.driftTier;
        k.boostTimer = rp.boosting ? Math.max(k.boostTimer, 0.15) : Math.max(0, k.boostTimer - dt);
        k.wheelieAngle = typeof rp.wheelieAngle === 'number' ? rp.wheelieAngle : k.wheelieAngle * Math.max(0, 1 - dt * 8);
        k.trickAnimTimer = typeof rp.trickAnimTimer === 'number' ? rp.trickAnimTimer : Math.max(0, k.trickAnimTimer - dt * 2.5);
        if (typeof rp.fallen === 'boolean') k.fallen = rp.fallen;
        k.starTimer = rp.starActive ? Math.max(k.starTimer, 0.2) : Math.max(0, k.starTimer - dt);
        k.bulletTimer = rp.bulletActive ? Math.max(k.bulletTimer, 0.2) : Math.max(0, k.bulletTimer - dt);
        k.freezeTimer = rp.frozen ? Math.max(k.freezeTimer, 0.2) : Math.max(0, k.freezeTimer - dt);
        k.spinoutTimer = rp.spinning ? Math.max(k.spinoutTimer, 0.2) : Math.max(0, k.spinoutTimer - dt);
        k.lap = rp.lap;
        k.coins = rp.coins;
        k.battleBalloons = rp.battleBalloons;
        if (typeof rp.battleScore === 'number') k.battleScore = rp.battleScore;
        if (typeof rp.shineHoldSec === 'number') k.shineHoldSec = rp.shineHoldSec;
        if (rp.finishedAt !== undefined && rp.finishedAt !== null) k.finishedAt = rp.finishedAt;
        k.item = rp.item;
        k.wheelSpin += k.speed * dt * 0.45;
        if (!isBattle && this.samples.length > 0) {
          const near = findNearestTrackSample(this.samples, k.x, k.z, Math.floor(k.trackT * this.samples.length));
          k.trackT = near.sample.t;
          k.progress = Math.max(0, (k.lap - 1) + k.trackT);
        }
        continue;
      }
      if (isRemoteHuman && syncConnected && k.finishedAt === null) {
        // Hold remote human smoothly on brief radio drop instead of hijacking them with AI
        k.speed *= Math.max(0, 1 - dt * 2.5);
        k.wheelSpin += k.speed * dt * 0.45;
        continue;
      }

      const vIdx = this.localSlots.indexOf(k.playerSlot);
      let inp: ControlInput;
      if (k.isHuman && k.finishedAt === null) {
        inp = this.readHumanInput(vIdx >= 0 ? vIdx : 0);
      } else if (isBattle) {
        // Smart Battle Arena AI: pursue Shine/boxes/coins/opponents, bounce away from perimeter
        let tx = 0;
        let tz = 0;
        if (this.battleVariant === 'shine' && this.shineHolderId !== k.id) {
          tx = this.shinePos.x;
          tz = this.shinePos.z;
        } else if (!k.item) {
          const box = this.sceneAssets.itemBoxes.find((b) => b.respawnTimer <= 0);
          if (box) {
            tx = box.sample.x;
            tz = box.sample.z;
          }
        } else {
          const target = this.karts.find((o) => o.id !== k.id && (this.battleVariant !== 'balloon' || o.battleBalloons > 0));
          if (target) {
            tx = target.x;
            tz = target.z;
          }
        }
        const desiredHeading = Math.atan2(-(tx - k.x), -(tz - k.z));
        const angDiff = normalizeAngleDiff(desiredHeading - k.heading);
        inp = {
          throttle: true,
          brake: false,
          left: angDiff > 0.14,
          right: angDiff < -0.14,
          drift: Math.abs(angDiff) > 0.75,
          useItem: Boolean(k.item) && Math.abs(angDiff) < 0.35 && Math.random() < 0.04,
          itemJustPressed: Boolean(k.item) && Math.abs(angDiff) < 0.35 && Math.random() < 0.04,
          driftJustPressed: false,
          recoverJustPressed: false,
        };
      } else {
        inp = buildAiControlInput(
          k,
          this.samples,
          this.engineClass,
          k.progress - primaryKart.progress,
          dt,
          this.circuit,
          this.karts.reduce((m, r) => Math.max(m, r.lap), 1)
        );
      }

      if (inp.itemJustPressed) {
        this.useKartItem(k, inp.itemThrowDir ?? 'auto');
      }

      const fx = -Math.sin(k.heading);
      const fz = -Math.cos(k.heading);
      const rx = Math.cos(k.heading);
      const rz = -Math.sin(k.heading);

      // Slipstream check during races
      if (!isBattle) {
        k.slipstreamCharge = Math.max(0, k.slipstreamCharge - dt * 0.6);
        for (let j = 0; j < this.karts.length; j++) {
          if (i === j) continue;
          const other = this.karts[j];
          const dx = other.x - k.x;
          const dz = other.z - k.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 3.5 && dist < 14.5) {
            const dot = (dx * fx + dz * fz) / dist;
            if (dot > 0.92 && k.speed > 20) {
              k.slipstreamCharge = Math.min(1.0, k.slipstreamCharge + dt * 1.4);
            }
          }
        }
      }

      const ev = isBattle
        ? stepKartBattlePhysics(k, inp, this.engineClass, dt)
        : stepKartPhysics(
            k,
            inp,
            this.samples,
            this.circuit,
            this.engineClass,
            this.totalLaps,
            this.raceTime,
            dt,
            Math.floor(k.trackT * this.samples.length),
            this.smartSteering
          );

      // Layer modular track primitives on top of base rolling physics
      if (!isBattle && this.circuit.modules) {
        const leaderLapNow = this.karts.reduce((m, r) => Math.max(m, r.lap), 1);
        const modEv = applyTrackModulesToKart(k, this.circuit, this.samples, this.elapsedTrackTime, leaderLapNow, dt);
        if (k.isHuman) {
          if (modEv.cannonLaunch) {
            this.audio.playBoost(3);
            this.setEventBanner(k.playerSlot, 'CANON !');
            this.burstParticles(k.x, k.y + 0.8, k.z, '#facc15', 14, 7.0);
          } else if (modEv.glideLaunch || modEv.enteredMode === 'glide') {
            this.audio.playFeather();
            this.setEventBanner(k.playerSlot, 'VOL PLANÉ !');
          } else if (modEv.spinBoost) {
            this.audio.playBoost(2);
            this.setEventBanner(k.playerSlot, 'SPIN-BOOST !');
            this.burstParticles(k.x, k.y + 0.6, k.z, '#22d3ee', 12, 6.0);
          } else if (modEv.elasticBounce) {
            this.audio.playTrick();
            this.burstParticles(k.x, k.y + 0.4, k.z, '#38bdf8', 10, 5.5);
          } else if (modEv.bumperHit) {
            this.audio.playImpact(modEv.bumperHit);
            const vi = this.localSlots.indexOf(k.playerSlot);
            if (vi >= 0) this.traumas[vi] = Math.max(this.traumas[vi], 0.36);
          } else if (modEv.sanctionApplied === 'squish') {
            this.audio.playStall();
            this.setEventBanner(k.playerSlot, 'ÉCRASÉ !');
          } else if (modEv.sanctionApplied === 'burn') {
            this.audio.playExplosion();
            this.setEventBanner(k.playerSlot, 'BRÛLURE !');
          } else if (modEv.sanctionApplied === 'fall') {
            this.audio.playFall();
            this.setEventBanner(k.playerSlot, 'PISTE EFFONDRÉE !');
          } else if (modEv.enteredMode === 'submerged') {
            this.setEventBanner(k.playerSlot, 'IMMERSION !');
          } else if (modEv.enteredMode === 'antigrav') {
            this.audio.playMagnet();
            this.setEventBanner(k.playerSlot, 'ANTIGRAVITÉ !');
          }
        }
      }

      // Battle arena pillar & boost pad interactions
      if (isBattle && this.battleExtras) {
        for (const p of this.battleExtras.pillars) {
          const dx = k.x - p.x;
          const dz = k.z - p.z;
          const d = Math.hypot(dx, dz);
          const minD = p.radius + 1.5;
          if (d < minD && d > 0.001) {
            k.x = p.x + (dx / d) * minD;
            k.z = p.z + (dz / d) * minD;
            k.speed *= 0.65;
          }
        }
        for (const pad of this.battleExtras.boostPads) {
          if (Math.hypot(k.x - pad.x, k.z - pad.z) < 3.4) {
            k.boostTimer = Math.max(k.boostTimer, 0.95);
            k.boostStrength = Math.max(k.boostStrength, 15.5);
          }
        }
        // Shine Sprite logic
        if (this.battleVariant === 'shine') {
          if (this.shineHolderId === k.id) {
            k.shineHoldSec += dt;
            this.shinePos.x = k.x;
            this.shinePos.z = k.z;
          } else if (
            this.shineHolderId === null &&
            this.shinePickupCooldown <= 0 &&
            Math.hypot(k.x - this.shinePos.x, k.z - this.shinePos.z) < 2.8
          ) {
            this.shineHolderId = k.id;
            if (k.isHuman) {
              this.audio.playStar();
              this.setEventBanner(k.playerSlot, 'SOLEIL CAPTURÉ !');
            }
          }
        }
      }

      if (ev.wallHit > 0 && k.isHuman) {
        this.audio.playWallBounce(ev.wallHit);
        if (vIdx >= 0) this.traumas[vIdx] = Math.max(this.traumas[vIdx], 0.34 * ev.wallHit);
        this.spawnImpactVfx(k.x, k.y + 0.55, k.z, '#ffd166', this.circuit.groundAccent, 8, 4);
      }
      if (ev.fellOffTrack && k.isHuman) {
        this.audio.playFall();
        this.setEventBanner(k.playerSlot, 'CHUTE !');
      }
      if (ev.recovered && k.isHuman) {
        this.audio.playRecover();
        this.setEventBanner(k.playerSlot, 'RETOUR PISTE');
        this.burstParticles(k.x, k.y + 0.6, k.z, '#38bdf8', 10, 5);
      }

      // Crisp additive drift sparks (Cyan -> Orange -> Magenta Ultra!) + off-road billowing ochre dust trails!
      if (k.drifting && k.grounded && Math.random() < 0.92) {
        const sparkColor = k.driftTier === 3 ? '#e879f9' : k.driftTier === 2 ? '#ff8800' : '#00e5ff';
        const sparkSize = k.driftTier === 3 ? 0.36 : k.driftTier === 2 ? 0.3 : 0.24;
        [-0.95, 0.95].forEach((sideOffset) => {
          this.spawnParticle(
            k.x - fx * 1.1 + rx * sideOffset,
            k.y + 0.22,
            k.z - fz * 1.1 + rz * sideOffset,
            -fx * (6.5 + Math.random() * 5.5) + (Math.random() - 0.5) * 3.5,
            2.2 + Math.random() * 3.2,
            -fz * (6.5 + Math.random() * 5.5) + (Math.random() - 0.5) * 3.5,
            Math.random() < 0.25 ? '#ffffff' : sparkColor,
            0.22 + Math.random() * 0.1,
            sparkSize,
            13.0,
            -0.25
          );
        });
      }
      if ((!k.onRoad || k.onMud) && !isBattle && k.grounded && k.speed > 6.5) {
        const dustCol = k.onMud ? '#7a4a24' : this.circuit.biome === 'alpine' ? '#e2eef8' : this.circuit.groundAccent;
        [-0.78, 0.78].forEach((sideOffset) => {
          if (Math.random() < 0.62) {
            this.spawnDustParticle(
              k.x - fx * 1.15 + rx * sideOffset,
              k.y + 0.24,
              k.z - fz * 1.15 + rz * sideOffset,
              -fx * 2.2 + (Math.random() - 0.5) * 2.0,
              1.1 + Math.random() * 1.6,
              -fz * 2.2 + (Math.random() - 0.5) * 2.0,
              dustCol,
              0.46 + Math.random() * 0.26,
              0.52 + Math.random() * 0.28
            );
          }
        });
      }

      if (ev.boosted && k.isHuman) {
        this.audio.playBoost(ev.boostTier);
        if (ev.boostTier === 3) {
          this.setEventBanner(k.playerSlot, 'ULTRA-TURBO !');
        } else if (ev.trick) {
          this.audio.playTrick();
          this.setEventBanner(k.playerSlot, 'FIGURE !');
        }
        if (vIdx >= 0) this.traumas[vIdx] = Math.max(this.traumas[vIdx], 0.28);
        this.suspVel[i] = Math.max(this.suspVel[i], 0.9);
        this.spawnImpactVfx(k.x - fx * 1.4, k.y + 0.48, k.z - fz * 1.4, '#ffaa22', '#f1f5f9', 10, 3);
      }

      if (ev.landed) {
        this.suspVel[i] -= 2.2;
        for (let d = 0; d < 6; d++) {
          const a = (d / 6) * Math.PI * 2;
          this.spawnDustParticle(
            k.x + Math.cos(a) * 0.6,
            k.y + 0.16,
            k.z + Math.sin(a) * 0.6,
            Math.cos(a) * 3.0,
            0.8 + Math.random() * 1.0,
            Math.sin(a) * 3.0,
            k.onRoad ? '#e2e8f0' : this.circuit.groundAccent,
            0.42,
            0.54
          );
        }
      }

      if (ev.lapCompleted && k.isHuman && !ev.finished) {
        this.audio.playLap();
        const isFinalLap = k.lap === this.totalLaps;
        if (isFinalLap && !this.finalLapMusicPlayed && this.localSlots.includes(k.playerSlot)) {
          this.finalLapMusicPlayed = true;
          this.audio.triggerFinalLap();
        }
        this.setLapBanner(k.playerSlot, isFinalLap ? 'DERNIER TOUR !' : `TOUR ${k.lap}/${this.totalLaps}`);
      }

      // Item boxes with double-slot grant (primary + secondary reserve!)
      const boxRadiusSq = 2.8 * 2.8;
      for (const box of this.sceneAssets.itemBoxes) {
        if (box.respawnTimer > 0) continue;
        const dx = k.x - box.sample.x;
        const dz = k.z - box.sample.z;
        if (dx * dx + dz * dz < boxRadiusSq && Math.abs(k.y - box.sample.y) < 3.2) {
          box.respawnTimer = 4.2;
          box.mesh.visible = false;
          if (this.mode === 'time-trial') {
            const granted = grantItemToKart(k, 'mushroom');
            if (granted) {
              k.itemRouletteTimer = 0.2;
              if (k.isHuman) {
                this.audio.playItemPickup();
                this.setEventBanner(k.playerSlot, 'CHAMPIGNON !');
              }
            }
            this.burstParticles(box.sample.x, box.sample.y + 1.4, box.sample.z, '#ff6b35', 12, 5.5);
          } else {
            const rolled = rollWeightedItem(
              k.rank,
              this.rng(),
              isBattle ? this.battleVariant : undefined
            );
            const granted = grantItemToKart(k, rolled);
            if (granted && k.isHuman) this.audio.playItemPickup();
            this.burstParticles(box.sample.x, box.sample.y + 1.4, box.sample.z, '#00f5ff', 12, 5.5);
          }
        }
      }

      // Coins (20-coin speed bonus cap on track, uncapped in Chasse aux pièces!)
      const coinRadius = k.magnetTimer > 0 ? 11.5 : 2.35;
      const coinRadiusSq = coinRadius * coinRadius;
      for (const coin of this.sceneAssets.coinMeshes) {
        if (coin.respawnTimer > 0) continue;
        const dx = k.x - coin.sample.x;
        const dz = k.z - coin.sample.z;
        if (dx * dx + dz * dz < coinRadiusSq && Math.abs(k.y - coin.sample.y) < 3.2) {
          coin.respawnTimer = isBattle ? 6.0 : 10.0;
          coin.mesh.visible = false;
          k.coins = isBattle && this.battleVariant === 'coins' ? k.coins + 1 : Math.min(MAX_RACE_COINS, k.coins + 1);
          if (k.isHuman) this.audio.playCoin();
          this.burstParticles(coin.sample.x, coin.sample.y + 0.9, coin.sample.z, '#ffe600', 8, 4.0);
        }
      }
    }

    // Mass-weighted elastic kart collisions + immediate post-pack guardrail re-clamp!
    const hits = resolveKartCollisions(this.karts);
    if (!isBattle) {
      this.elapsedTrackTime += dt;
      for (const k of this.karts) {
        if (!k.modeLockedByCannon && !k.secretBonusActive && k.vehicleMode !== 'glide') {
          clampKartInsideGuardrail(k, this.samples, this.circuit);
        }
      }
    }
    if (hits.length > 0) {
      for (const h of hits) {
        const ka = this.karts[h.a];
        const kb = this.karts[h.b];
        this.spawnImpactVfx(
          (ka.x + kb.x) * 0.5,
          (ka.y + kb.y) * 0.5 + 0.72,
          (ka.z + kb.z) * 0.5,
          '#ffd166',
          this.circuit.groundAccent,
          Math.max(8, Math.round(12 * h.strength)),
          4
        );
        if (isBattle && this.battleVariant === 'shine') {
          if (this.shineHolderId === ka.id && this.shinePickupCooldown <= 0) {
            this.shineHolderId = kb.id;
            this.shinePickupCooldown = 1.4;
          } else if (this.shineHolderId === kb.id && this.shinePickupCooldown <= 0) {
            this.shineHolderId = ka.id;
            this.shinePickupCooldown = 1.4;
          }
        }
        if (isBattle && this.battleVariant === 'coins') {
          if (ka.starTimer > 0 && kb.coins > 0) {
            kb.coins -= 1;
            ka.coins += 1;
          } else if (kb.starTimer > 0 && ka.coins > 0) {
            ka.coins -= 1;
            kb.coins += 1;
          }
        }
        if (ka.isHuman || kb.isHuman) {
          this.audio.playImpact(h.strength);
          const va = this.localSlots.indexOf(ka.playerSlot);
          const vb = this.localSlots.indexOf(kb.playerSlot);
          if (va >= 0) {
            this.traumas[va] = Math.max(this.traumas[va], 0.42 * h.strength);
            this.suspVel[h.a] -= 1.2 * h.strength;
          }
          if (vb >= 0) {
            this.traumas[vb] = Math.max(this.traumas[vb], 0.42 * h.strength);
            this.suspVel[h.b] -= 1.2 * h.strength;
          }
        }
      }
    }

    if (syncConnected && this.syncClient) {
      for (const ki of this.localKartIndices) {
        const lk = this.karts[ki];
        if (!lk) continue;
        this.syncClient.send({
          type: 'kart:state',
          roomCode: this.syncClient.getRoomCode(),
          senderId: this.syncClient.getLocalPeerId(),
          seq: this.syncClient.nextSeq(),
          playerSlot: lk.playerSlot,
          x: Number(lk.x.toFixed(2)),
          y: Number(lk.y.toFixed(2)),
          z: Number(lk.z.toFixed(2)),
          heading: Number(lk.heading.toFixed(3)),
          speed: Number(lk.speed.toFixed(2)),
          drifting: lk.drifting,
          driftTier: lk.driftTier,
          boosting: lk.boostTimer > 0,
          wheelieAngle: Number(lk.wheelieAngle.toFixed(3)),
          trickAnimTimer: Number(lk.trickAnimTimer.toFixed(3)),
          fallen: lk.fallen,
          lap: lk.lap,
          coins: lk.coins,
          battleBalloons: lk.battleBalloons,
          item: lk.item,
          finishedAt: lk.finishedAt !== null ? Number(lk.finishedAt.toFixed(2)) : null,
          starActive: lk.starTimer > 0,
          bulletActive: lk.bulletTimer > 0,
          frozen: lk.freezeTimer > 0,
          spinning: lk.spinoutTimer > 0,
          battleScore: lk.battleScore,
          shineHoldSec: Number(lk.shineHoldSec.toFixed(2)),
        });
      }
      if (isBattle && this.syncClient.getSnapshot().role === 'host') {
        this.battleStateSyncTimer += dt;
        if (this.battleStateSyncTimer >= 0.2) {
          this.battleStateSyncTimer = 0;
          const holderKart = this.karts.find((k) => k.id === this.shineHolderId);
          this.syncClient.send({
            type: 'battle:state',
            roomCode: this.syncClient.getRoomCode(),
            senderId: this.syncClient.getLocalPeerId(),
            seq: this.syncClient.nextSeq(),
            shineHolderSlot: holderKart ? holderKart.playerSlot : null,
            shineX: Number(this.shinePos.x.toFixed(2)),
            shineZ: Number(this.shinePos.z.toFixed(2)),
            battleTimeLeft: Number(this.battleTimeLeft.toFixed(1)),
          });
        }
      }
    }

    this.stepHazards(dt, isBattle);
    if (isBattle) {
      sortKartsForBattle(this.karts, this.battleVariant);
      if (this.battleExtras) {
        this.battleExtras.shineMesh.visible = this.battleVariant === 'shine';
        if (this.battleVariant === 'shine') {
          const holder = this.karts.find((k) => k.id === this.shineHolderId);
          const sx = holder ? holder.x : this.shinePos.x;
          const sy = holder ? holder.y + 3.4 : 2.4 + Math.sin(now * 0.005) * 0.35;
          const sz = holder ? holder.z : this.shinePos.z;
          this.battleExtras.shineMesh.position.set(sx, sy, sz);
          this.battleExtras.shineMesh.rotation.y += dt * 2.4;
        }
      }
    } else {
      sortKartsByRank(this.karts);
    }

    // Ghost recording & playback in Time Trial
    if (this.mode === 'time-trial') {
      this.ghostSampleTimer += dt;
      if (this.ghostSampleTimer >= 0.14) {
        this.ghostSampleTimer = 0;
        this.ghostRecording.push({
          t: Number(this.raceTime.toFixed(2)),
          x: Number(primaryKart.x.toFixed(2)),
          y: Number(primaryKart.y.toFixed(2)),
          z: Number(primaryKart.z.toFixed(2)),
          heading: Number(primaryKart.heading.toFixed(3)),
        });
      }
      if (this.ghostRig && this.ghostPlayback.length > 1) {
        let g = this.ghostPlayback[this.ghostPlayback.length - 1];
        for (let i = 0; i < this.ghostPlayback.length; i++) {
          if (this.ghostPlayback[i].t >= this.raceTime) {
            g = this.ghostPlayback[i];
            break;
          }
        }
        this.ghostRig.root.position.set(g.x, g.y, g.z);
        const ghostNear = findNearestTrackSample(this.samples, g.x, g.z);
        const ghostBank = ghostNear.distXZ <= this.circuit.roadHalfWidth + 0.9
          ? getTrackBankAngle(ghostNear.sample)
          : 0;
        this.ghostRig.root.rotation.set(0, g.heading, ghostBank, 'YXZ');
      }
    }

    // Finish condition
    if (isBattle) {
      const aliveCount = this.karts.filter((k) => k.battleBalloons > 0).length;
      const shineWinner = this.battleVariant === 'shine' && this.karts.some((k) => k.shineHoldSec >= 20);
      if (this.battleTimeLeft <= 0 || shineWinner || (this.battleVariant === 'balloon' && aliveCount <= 1)) {
        this.finishRace();
        return;
      }
    } else {
      const requiredHumanSlots = [...this.localSlots, ...this.remoteHumanSlots];
      const finishedHumanSlots = new Set(
        this.karts.filter((kart) => kart.finishedAt !== null).map((kart) => kart.playerSlot)
      );
      const raceFinished = hasRaceReachedFinishThreshold(
        requiredHumanSlots,
        finishedHumanSlots,
        syncConnected
      );
      if (raceFinished) {
        this.finishRace();
        return;
      }
    }
  }

  private applyProjectileHit(
    target: KartPhysicsState,
    ownerId: number,
    kind: ProjectileKind,
    label: string,
    isBattle: boolean,
    authoritative = false
  ): boolean {
    // Automatic rear-guard parry (Mario Kart World style!)
    if (!authoritative && isRearGuardItem(target.item)) {
      advanceKartItemQueue(target);
      if (target.isHuman) {
        this.audio.playParry();
        this.setEventBanner(target.playerSlot, 'BLOQUÉ !');
      }
      this.burstParticles(target.x, target.y + 0.9, target.z, '#4ade80', 12, 5.5);
      return false;
    }
    if (!authoritative && target.shieldTimer > 0 && target.starTimer <= 0 && target.bulletTimer <= 0) {
      target.shieldTimer = 0;
      return false;
    }
    if (!authoritative && (target.starTimer > 0 || target.bulletTimer > 0 || target.invulnTimer > 0)) {
      return false;
    }

    const attacker = this.karts.find((k) => k.id === ownerId);
    if (attacker && attacker.id !== target.id) {
      attacker.itemsHitCount += 1;
      attacker.battleScore += 1;
    }
    target.hitsTakenCount += 1;

    const isBanana = label === 'BANANE !';
    const isShell = !isBanana && (kind === 'green-shell' || kind === 'red-shell' || kind === 'blue-shell');

    if (kind === 'ice-orb') {
      target.freezeTimer = 2.0;
      target.activeMalusLabel = 'GELÉ !';
    } else {
      target.spinoutTimer = kind === 'blue-shell' || kind === 'bob-omb' ? 1.6 : 1.25;
      if (kind === 'blue-shell' || kind === 'bob-omb') {
        target.vy = Math.max(target.vy, 9.5);
        target.grounded = false;
      } else if (isShell) {
        // Punchy shell-hit hop & squash feedback on victim
        target.vy = Math.max(target.vy, 6.0);
        target.grounded = false;
        target.squashY = 1.28;
      }
    }

    // Distinct visual impact effect when hitting someone with a shell!
    if (isShell) {
      const fxColor = kind === 'blue-shell' ? '#38bdf8' : kind === 'red-shell' ? '#fb7185' : '#4ade80';
      const fxAccent = kind === 'blue-shell' ? '#e0f2fe' : kind === 'red-shell' ? '#fde047' : '#fef08a';
      this.spawnShockwave(target.x, target.y + 0.55, target.z, fxColor, kind === 'blue-shell' ? 13.5 : 8.5);
      this.spawnImpactVfx(target.x, target.y + 0.9, target.z, fxColor, fxAccent, 18, 6);
    }

    if (isBattle) {
      if (this.battleVariant === 'balloon' && target.battleBalloons > 0) {
        target.battleBalloons -= 1;
        this.audio.playBalloonPop();
      } else if (this.battleVariant === 'coins' && target.coins > 0) {
        const lost = Math.min(3, target.coins);
        target.coins -= lost;
        if (attacker && attacker.id !== target.id) attacker.coins += lost;
      } else if (this.battleVariant === 'shine' && this.shineHolderId === target.id) {
        this.shineHolderId = null;
        this.shinePickupCooldown = 1.2;
      }
    }

    // Attacker notification & hit-confirm feedback (local human only)
    if (attacker && attacker.id !== target.id && attacker.isHuman && this.localSlots.includes(attacker.playerSlot)) {
      const targetName = target.name.toUpperCase();
      if (isBanana) {
        this.audio.playHitConfirm(true);
        this.setEventBanner(attacker.playerSlot, `BANANE · ${targetName} !`, 2.2);
      } else if (isShell) {
        this.audio.playHitConfirm(false);
        this.setEventBanner(attacker.playerSlot, `TOUCHÉ · ${targetName} !`, 1.75);
        const aIdx = this.localSlots.indexOf(attacker.playerSlot);
        if (aIdx >= 0) this.traumas[aIdx] = Math.max(this.traumas[aIdx], 0.18);
      }
    }

    if (target.isHuman) {
      this.audio.playSpinout();
      this.setEventBanner(target.playerSlot, label);
      const vIdx = this.localSlots.indexOf(target.playerSlot);
      if (vIdx >= 0) this.traumas[vIdx] = Math.max(this.traumas[vIdx], kind === 'bob-omb' || kind === 'blue-shell' ? 0.85 : 0.6);
    }
    return true;
  }

  private applyProjectileHitAndSync(
    target: KartPhysicsState,
    ownerId: number,
    kind: ProjectileKind,
    label: string,
    isBattle: boolean,
    sourceEventId: string | undefined,
    item: ItemType
  ): void {
    const applied = this.applyProjectileHit(target, ownerId, kind, label, isBattle);
    const owner = this.karts.find((kart) => kart.id === ownerId);
    if (
      !applied ||
      !sourceEventId ||
      !owner ||
      !this.syncClient?.getSnapshot().supportsAuthoritativeItemHits
    ) {
      return;
    }
    this.syncClient.sendReliable(
      {
        type: 'item:hit',
        roomCode: this.syncClient.getRoomCode(),
        senderId: this.syncClient.getLocalPeerId(),
        seq: this.syncClient.nextSeq(),
        eventId: `${sourceEventId}:${target.playerSlot}`,
        sourceEventId,
        ownerSlot: owner.playerSlot,
        targetSlot: target.playerSlot,
        item,
        x: Number(target.x.toFixed(2)),
        y: Number(target.y.toFixed(2)),
        z: Number(target.z.toFixed(2)),
      },
      3,
      120
    );
  }

  private stepHazards(dt: number, isBattle: boolean): void {
    const wallLimit = this.circuit.roadHalfWidth + 3.2;

    for (let i = this.greenShells.length - 1; i >= 0; i--) {
      const sh = this.greenShells[i];
      sh.life -= dt;
      sh.bounceCooldown = Math.max(0, sh.bounceCooldown - dt);

      // Homing steering for red-shell & blue-shell
      if ((sh.kind === 'red-shell' || sh.kind === 'blue-shell') && sh.targetId !== undefined) {
        const tgt = this.karts.find((k) => k.id === sh.targetId);
        if (tgt) {
          const desired = Math.atan2(-(tgt.x - sh.x), -(tgt.z - sh.z));
          const diff = normalizeAngleDiff(desired - sh.heading);
          sh.heading += Math.max(-5.2 * dt, Math.min(5.2 * dt, diff));
        }
      }

      sh.x += -Math.sin(sh.heading) * sh.speed * dt;
      sh.z += -Math.cos(sh.heading) * sh.speed * dt;

      if (sh.kind === 'bob-omb') {
        sh.vy -= 22 * dt;
        sh.y = Math.max(0.55, sh.y + sh.vy * dt);
        if (sh.y <= 0.56) {
          sh.vy *= -0.45;
          sh.speed *= 0.84;
        }
      } else if (isBattle) {
        const r = Math.hypot(sh.x, sh.z);
        if (r > BATTLE_ARENA_RADIUS - 1.5) {
          if (sh.bouncesLeft > 0) {
            sh.bouncesLeft -= 1;
            const nx = -sh.x / r;
            const nz = -sh.z / r;
            const vx = -Math.sin(sh.heading);
            const vz = -Math.cos(sh.heading);
            const dot = vx * nx + vz * nz;
            sh.heading = Math.atan2(-(vx - 2 * dot * nx), -(vz - 2 * dot * nz));
          } else {
            sh.life = 0;
          }
        }
        sh.y = 0.55;
      } else {
        const near = findNearestTrackSample(this.samples, sh.x, sh.z, sh.sampleHintIdx);
        sh.sampleHintIdx = near.index;
        if (Math.abs(near.signedLateral) > wallLimit && sh.bounceCooldown <= 0) {
          if (sh.bouncesLeft > 0) {
            sh.bouncesLeft -= 1;
            sh.bounceCooldown = 0.12;
            const sign = near.signedLateral >= 0 ? 1 : -1;
            sh.x = near.sample.x + near.sample.rx * sign * (wallLimit - 0.35);
            sh.z = near.sample.z + near.sample.rz * sign * (wallLimit - 0.35);
            const vx = -Math.sin(sh.heading);
            const vz = -Math.cos(sh.heading);
            const nx = -near.sample.rx * sign;
            const nz = -near.sample.rz * sign;
            const dot = vx * nx + vz * nz;
            sh.heading = Math.atan2(-(vx - 2 * dot * nx), -(vz - 2 * dot * nz));
            this.burstParticles(sh.x, getTrackSurfaceHeight(near.sample, near.signedLateral, this.circuit.roadHalfWidth) + 0.62, sh.z, sh.kind === 'ice-orb' ? '#67e8f9' : '#4ade80', 8, 5);
            this.audio.playShellBounce();
          } else {
            sh.life = 0;
          }
        }
        sh.y = getTrackSurfaceHeight(near.sample, near.signedLateral, this.circuit.roadHalfWidth) + 0.55;
      }

      sh.mesh.position.set(sh.x, sh.y, sh.z);
      sh.mesh.rotation.y += dt * (sh.kind === 'bob-omb' ? 4 : 14);

      let consumed = sh.life <= 0;
      if (sh.kind === 'bob-omb' && sh.life <= 0) {
        // Detonate Bob-omb AoE blast!
        this.audio.playExplosion();
        this.spawnShockwave(sh.x, sh.y, sh.z, '#ff6d00', 14);
        this.spawnImpactVfx(sh.x, sh.y + 0.85, sh.z, '#ff8c1a', '#64748b', 22, 10);
        for (const k of this.karts) {
          if (!sh.remoteVisualOnly && Math.hypot(k.x - sh.x, k.z - sh.z) < 12.5) {
            this.applyProjectileHitAndSync(
              k,
              sh.ownerId,
              'bob-omb',
              'EXPLOSION !',
              isBattle,
              sh.eventId,
              'bob-omb'
            );
          }
        }
      } else if (!consumed) {
        for (const k of this.karts) {
          const grace = sh.kind === 'bob-omb' ? 1.8 : 8.2;
          if (k.id === sh.ownerId && sh.life > grace) continue;
          if (Math.hypot(k.x - sh.x, k.z - sh.z) < 2.45) {
            consumed = true;
            if (sh.kind === 'bob-omb' || sh.kind === 'blue-shell') {
              this.audio.playExplosion();
              this.spawnShockwave(sh.x, sh.y, sh.z, sh.kind === 'blue-shell' ? '#38bdf8' : '#ff6d00', 14);
              this.spawnImpactVfx(
                sh.x,
                sh.y + 0.7,
                sh.z,
                sh.kind === 'blue-shell' ? '#60a5fa' : '#ff8c1a',
                sh.kind === 'blue-shell' ? '#dbeafe' : '#64748b',
                20,
                9
              );
              for (const other of this.karts) {
                if (!sh.remoteVisualOnly && Math.hypot(other.x - sh.x, other.z - sh.z) < 10.5) {
                  this.applyProjectileHitAndSync(
                    other,
                    sh.ownerId,
                    sh.kind,
                    sh.kind === 'blue-shell' ? 'CARAPACE BLEUE !' : 'EXPLOSION !',
                    isBattle,
                    sh.eventId,
                    sh.kind === 'blue-shell' ? 'blue-shell' : 'bob-omb'
                  );
                }
              }
            } else {
              const pCol = sh.kind === 'ice-orb' ? '#67e8f9' : sh.kind === 'red-shell' ? '#f87171' : '#4ade80';
              this.spawnImpactVfx(sh.x, sh.y + 0.45, sh.z, pCol, '#e2e8f0', 14, 5);
              const label = sh.kind === 'ice-orb' ? 'GELÉ !' : sh.kind === 'red-shell' ? 'CARAPACE ROUGE !' : 'CARAPACE !';
              if (!sh.remoteVisualOnly) {
                this.applyProjectileHitAndSync(
                  k,
                  sh.ownerId,
                  sh.kind,
                  label,
                  isBattle,
                  sh.eventId,
                  sh.kind === 'ice-orb' ? 'ice-flower' : sh.kind === 'green-shell' ? 'shell' : sh.kind
                );
              }
            }
            break;
          }
        }
      }
      if (consumed) {
        this.scene.remove(sh.mesh);
        this.greenShells.splice(i, 1);
      }
    }

    for (let i = this.bananaHazards.length - 1; i >= 0; i--) {
      const ban = this.bananaHazards[i];
      ban.life -= dt;
      // Handle forward-lobbed bananas in a parabolic arc until landing on track
      if (ban.vy !== undefined && (ban.vx || ban.vz || ban.vy !== 0)) {
        ban.vy -= 28 * dt;
        ban.x += (ban.vx ?? 0) * dt;
        ban.y += ban.vy * dt;
        ban.z += (ban.vz ?? 0) * dt;
        let groundY = 0.08;
        if (!isBattle) {
          const nearBan = findNearestTrackSample(this.samples, ban.x, ban.z, ban.sampleHintIdx);
          ban.sampleHintIdx = nearBan.index;
          groundY = getTrackSurfaceHeight(nearBan.sample, nearBan.signedLateral, this.circuit.roadHalfWidth);
        }
        if (ban.y <= groundY) {
          ban.y = groundY;
          ban.vx = 0;
          ban.vy = 0;
          ban.vz = 0;
        }
        ban.mesh.position.set(ban.x, ban.y, ban.z);
      }
      ban.mesh.rotation.y += dt * 1.1;
      let consumed = ban.life <= 0;
      if (!consumed) {
        for (const k of this.karts) {
          if (k.id === ban.ownerId && ban.life > 43.2) continue;
          if (k.grounded && Math.hypot(k.x - ban.x, k.z - ban.z) < 2.2) {
            consumed = true;
            this.spawnImpactVfx(ban.x, ban.y + 0.45, ban.z, '#facc15', '#fef08a', 10, 4);
            if (!ban.remoteVisualOnly) {
              this.applyProjectileHitAndSync(k, ban.ownerId, 'green-shell', 'BANANE !', isBattle, ban.eventId, 'banana');
            }
            break;
          }
        }
      }
      if (consumed) {
        this.scene.remove(ban.mesh);
        this.bananaHazards.splice(i, 1);
      }
    }
  }

  private updateShockwaves(dt: number): void {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      const p = 1 - sw.life / sw.maxLife;
      const sc = 1 + p * sw.maxScale;
      sw.mesh.scale.set(sc, sc, 1);
      (sw.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - p);
      if (sw.life <= 0) {
        this.scene.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        (sw.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
      }
    }
  }

  private animatePickups(dt: number, now: number): void {
    for (const box of this.sceneAssets.itemBoxes) {
      if (box.respawnTimer > 0) {
        box.respawnTimer -= dt;
        if (box.respawnTimer <= 0) box.mesh.visible = true;
      } else {
        box.mesh.rotation.y += dt * 1.9;
        const cube = box.mesh.children[0];
        if (cube) cube.rotation.x += dt * 0.9;
        box.mesh.position.y = box.sample.y + 1.65 + Math.sin(now * 0.0042 + box.t * 25) * 0.28;
      }
    }
    for (const coin of this.sceneAssets.coinMeshes) {
      if (coin.respawnTimer > 0) {
        coin.respawnTimer -= dt;
        if (coin.respawnTimer <= 0) coin.mesh.visible = true;
      } else {
        coin.mesh.rotation.y += dt * 2.8;
        coin.mesh.position.y = coin.sample.y + 0.95 + Math.sin(now * 0.0045 + coin.t * 40) * 0.16;
      }
    }
  }

  private updateParticles(dt: number): void {
    // 1) Additive glow/flame/spark pool (colors uploaded only when a new particle spawns!)
    let anyAdd = false;
    const pos = this.particlePosAttr.array as Float32Array;
    const sz = this.particleSizeAttr.array as Float32Array;
    const al = this.particleAlphaAttr.array as Float32Array;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyAdd = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        pos[i * 3 + 1] = -999;
        sz[i] = 0;
        al[i] = 0;
      } else {
        p.vy -= p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const frac = p.life / p.maxLife;
        pos[i * 3] = p.x;
        pos[i * 3 + 1] = p.y;
        pos[i * 3 + 2] = p.z;
        sz[i] = Math.max(0.06, p.size * (1 + (1 - frac) * p.grow));
        al[i] = Math.min(0.95, frac * frac * 1.15);
      }
    }
    if (anyAdd || this.particleColDirty) {
      this.particlePosAttr.needsUpdate = true;
      this.particleSizeAttr.needsUpdate = true;
      this.particleAlphaAttr.needsUpdate = true;
    }
    if (this.particleColDirty) {
      this.particleColAttr.needsUpdate = true;
      this.particleColDirty = false;
    }

    // 2) Soft alpha-blended dust/smoke pool (colors uploaded only on spawn!)
    let anyDust = false;
    const dPos = this.dustPosAttr.array as Float32Array;
    const dSz = this.dustSizeAttr.array as Float32Array;
    const dAl = this.dustAlphaAttr.array as Float32Array;
    for (let i = 0; i < MAX_DUST_PARTICLES; i++) {
      const p = this.dustParticles[i];
      if (!p.active) continue;
      anyDust = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        dPos[i * 3 + 1] = -999;
        dSz[i] = 0;
        dAl[i] = 0;
      } else {
        const drag = 1 - Math.min(0.9, dt * 2.2);
        p.vx *= drag;
        p.vz *= drag;
        p.vy += 0.65 * dt; // soft gentle billow lift
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const frac = p.life / p.maxLife;
        dPos[i * 3] = p.x;
        dPos[i * 3 + 1] = p.y;
        dPos[i * 3 + 2] = p.z;
        dSz[i] = p.size * (0.65 + (1 - frac) * 1.15);
        dAl[i] = Math.min(0.54, frac * 0.62);
      }
    }
    if (anyDust || this.dustColDirty) {
      this.dustPosAttr.needsUpdate = true;
      this.dustSizeAttr.needsUpdate = true;
      this.dustAlphaAttr.needsUpdate = true;
    }
    if (this.dustColDirty) {
      this.dustColAttr.needsUpdate = true;
      this.dustColDirty = false;
    }
  }

  private emitExhaustFlames(rig: KartRig, k: KartPhysicsState, i: number, now: number): void {
    const fx = -Math.sin(k.heading);
    const fz = -Math.cos(k.heading);
    const isStar = k.starTimer > 0;
    const isBullet = k.bulletTimer > 0;
    if (isStar) {
      _tmpColor.setHSL(((now * 0.0005 + i * 0.2) % 1), 1.0, 0.58);
    } else if (isBullet) {
      _tmpColor.set('#38bdf8');
    } else {
      _tmpColor.set('#ff6d00');
    }
    const midCol = isBullet ? '#bae6fd' : '#ffd23f';

    const anchors = [rig.exhaustLeft, rig.exhaustRight];
    for (const anchor of anchors) {
      if (!anchor) continue;
      anchor.getWorldPosition(_tmpExPos);
      // Hot white nozzle core particle
      this.spawnParticle(
        _tmpExPos.x,
        _tmpExPos.y,
        _tmpExPos.z,
        -fx * (9.5 + Math.random() * 4.5) + (Math.random() - 0.5) * 0.9,
        0.15 + (Math.random() - 0.5) * 0.6,
        -fz * (9.5 + Math.random() * 4.5) + (Math.random() - 0.5) * 0.9,
        '#fffbe0',
        0.13 + Math.random() * 0.05,
        0.58 + Math.random() * 0.18,
        -0.5,
        0.25
      );
      // Golden-orange gradient flame tail particle (zero string allocation during Star Power!)
      if (Math.random() < 0.45) {
        this.spawnParticle(
          _tmpExPos.x - fx * 0.18,
          _tmpExPos.y,
          _tmpExPos.z - fz * 0.18,
          -fx * (14.5 + Math.random() * 6.5) + (Math.random() - 0.5) * 1.6,
          0.35 + (Math.random() - 0.5) * 1.0,
          -fz * (14.5 + Math.random() * 6.5) + (Math.random() - 0.5) * 1.6,
          midCol,
          0.19 + Math.random() * 0.08,
          0.68 + Math.random() * 0.28,
          -0.8,
          0.55
        );
      } else {
        this.spawnParticleColor(
          _tmpExPos.x - fx * 0.18,
          _tmpExPos.y,
          _tmpExPos.z - fz * 0.18,
          -fx * (14.5 + Math.random() * 6.5) + (Math.random() - 0.5) * 1.6,
          0.35 + (Math.random() - 0.5) * 1.0,
          -fz * (14.5 + Math.random() * 6.5) + (Math.random() - 0.5) * 1.6,
          _tmpColor,
          0.19 + Math.random() * 0.08,
          0.68 + Math.random() * 0.28,
          -0.8,
          0.55
        );
      }
      // Backward shooting hot sparks
      if (Math.random() < 0.68) {
        this.spawnParticle(
          _tmpExPos.x - fx * 0.22,
          _tmpExPos.y,
          _tmpExPos.z - fz * 0.22,
          -fx * (20 + Math.random() * 10) + (Math.random() - 0.5) * 4.2,
          1.2 + Math.random() * 2.4,
          -fz * (20 + Math.random() * 10) + (Math.random() - 0.5) * 4.2,
          '#ffffff',
          0.24 + Math.random() * 0.14,
          0.18 + Math.random() * 0.08,
          6.5,
          -0.2
        );
      }
    }
  }

  private updateVisualRigs(dt: number, now: number): void {
    const isBattle = this.mode === 'battle' && this.phase === 'racing';
    for (let i = 0; i < this.karts.length; i++) {
      const k = this.karts[i];
      const rig = this.rigs[i];
      rig.root.position.set(k.x, k.y, k.z);
      // Physics already resolves the nearest road sample and stores its t on every fixed step.
      // Reuse it for visuals instead of scanning 77 track samples again per kart and render frame.
      const roadSample =
        !isBattle && this.samples.length > 0
          ? interpolateTrackSampleAtT(this.samples, k.trackT)
          : undefined;
      const roadDx = roadSample ? k.x - roadSample.x : 0;
      const roadDz = roadSample ? k.z - roadSample.z : 0;
      const roadSignedLateral = roadSample
        ? roadDx * roadSample.rx + roadDz * roadSample.rz
        : 0;
      // Bank the complete rig (including wheels) with the nearby road surface.
      // Steering/drift lean remains a separate body-only animation below.
      const maxRoadDistance = this.circuit.roadHalfWidth + 1.0;
      const roadBankAngle =
        roadSample && k.grounded && roadDx * roadDx + roadDz * roadDz <= maxRoadDistance * maxRoadDistance
          ? getTrackBankAngle(roadSample)
          : 0;
      rig.root.rotation.set(0, k.heading, roadBankAngle, 'YXZ');

      const sScale = k.shrinkTimer > 0 ? 0.62 : 1.0;
      rig.root.scale.setScalar(sScale);

      if (k.starTimer > 0) {
        rig.bodyMat.emissive.setHSL(((now * 0.004 + i * 0.2) % 1), 1.0, 0.5);
        rig.bodyMat.emissiveIntensity = 0.72;
      } else {
        rig.bodyMat.emissive.setHex(0x000000);
        rig.bodyMat.emissiveIntensity = 0;
      }

      rig.root.visible =
        k.invulnTimer > 0 && k.starTimer <= 0 && k.bulletTimer <= 0
          ? Math.floor(now / 85) % 2 === 0
          : true;

      if (rig.nameTag) {
        rig.nameTag.visible = this.phase === 'racing' && this.countdownTimer <= 0;
      }

      // Damped vertical spring suspension bounce + gentle road/off-road rumble!
      const speedRatio = Math.min(1, Math.abs(k.speed) / 36);
      if (k.grounded) {
        const bumpFreq = k.onRoad ? 0.018 : 0.036;
        const bumpAmp = k.onRoad ? 0.018 : 0.068;
        const targetOffset = Math.sin(now * bumpFreq + i * 1.9) * bumpAmp * speedRatio;
        const force = (targetOffset - this.suspOffset[i]) * 85 - this.suspVel[i] * 11;
        this.suspVel[i] += force * dt;
        this.suspOffset[i] += this.suspVel[i] * dt;
        this.suspOffset[i] = Math.max(-0.18, Math.min(0.18, this.suspOffset[i]));
      } else {
        this.suspOffset[i] *= 0.92;
      }
      this.prevGrounded[i] = k.grounded;

      const hoverWave = rig.hoverHeight > 0 ? Math.sin(now * 0.007 + i) * 0.09 : 0;
      rig.bodyTilt.position.y = rig.wheelBaseY + hoverWave + this.suspOffset[i];

      // 360-degree mid-air trick flip + subtle lateral corner roll & acceleration pitch
      const trickFlip = k.trickAnimTimer > 0 ? (1 - k.trickAnimTimer / 0.52) * Math.PI * 2 : 0;
      const boostSquat = k.boostTimer > 0 ? -0.055 : 0;
      const extraCornerRoll = k.visualSteer * speedRatio * (rig.category === 'moto' ? 0.16 : 0.06);
      rig.bodyTilt.rotation.x = k.pitch + k.wheelieAngle + boostSquat + trickFlip;
      rig.bodyTilt.rotation.z = k.roll + extraCornerRoll + k.antigravBank;
      const squishY = k.squishTimer > 0 ? 0.38 : 1.0;
      const squishXZ = k.squishTimer > 0 ? 1.24 : 1.0;
      rig.bodyTilt.scale.set(squishXZ, squishY, squishXZ);

      const groundY = isBattle
        ? 0
        : roadSample
        ? getTrackSurfaceHeight(roadSample, roadSignedLateral, this.circuit.roadHalfWidth)
        : k.y;
      rig.shadowDisc.position.y = Math.max(-3, -Math.max(0, k.y - groundY) + 0.05);

      rig.frontWheels.forEach((fw) => {
        fw.rotation.y = k.visualSteer;
      });
      rig.allWheelMeshes.forEach((w) => {
        w.rotation.x = -k.wheelSpin;
      });

      // Articulated steering wheel / moto fork+handlebars + pilot torso lean & arm tracking!
      if (rig.steeringPivot) {
        if (rig.steeringAxis === 'y') {
          rig.steeringPivot.rotation.y = k.visualSteer * 0.95;
        } else {
          rig.steeringPivot.rotation.z = k.visualSteer * 1.45;
        }
      }
      rig.driverGroup.rotation.z = k.visualSteer * (rig.category === 'moto' ? 0.24 : 0.16) * (0.4 + speedRatio * 0.6);
      if (rig.armLeftPivot && rig.armRightPivot) {
        const armYaw = k.visualSteer * (rig.category === 'moto' || rig.category === 'quad' ? 0.34 : 0.18);
        rig.armLeftPivot.rotation.y = armYaw;
        rig.armRightPivot.rotation.y = armYaw;
        if (rig.category !== 'moto' && rig.category !== 'quad') {
          rig.armLeftPivot.rotation.x = k.visualSteer * 0.12;
          rig.armRightPivot.rotation.x = -k.visualSteer * 0.12;
        }
      }
      if (rig.scarfTail) {
        const waveFreq = 0.012 + speedRatio * 0.022;
        const waveAmp = 0.08 + speedRatio * 0.24;
        rig.scarfTail.rotation.x = Math.sin(now * waveFreq + i * 1.7) * waveAmp + speedRatio * 0.16;
        rig.scarfTail.rotation.y = Math.cos(now * waveFreq * 0.8 + i) * waveAmp * 0.8 - k.visualSteer * 0.35;
      }

      // Layered additive particle exhaust flames + nozzle glow + asphalt under-exhaust orange bounce glow!
      const showFlame = k.boostTimer > 0 || k.starTimer > 0 || k.bulletTimer > 0;
      rig.exhaustGlowLeft.visible = showFlame;
      rig.exhaustGlowRight.visible = showFlame;
      rig.exhaustGroundGlow.visible = showFlame;
      if (showFlame) {
        const gs = 0.82 + Math.sin(now * 0.055 + i) * 0.24;
        rig.exhaustGlowLeft.scale.set(gs, gs, 1);
        rig.exhaustGlowRight.scale.set(gs * 0.96, gs * 0.96, 1);
        if (k.starTimer > 0) {
          rig.exhaustGlowMat.color.setHSL((now * 0.005 + i * 0.2) % 1, 1.0, 0.62);
          rig.exhaustGroundGlowMat.color.setHSL((now * 0.005 + i * 0.2) % 1, 1.0, 0.58);
        } else if (k.bulletTimer > 0) {
          rig.exhaustGlowMat.color.set('#38bdf8');
          rig.exhaustGroundGlowMat.color.set('#00e5ff');
        } else {
          rig.exhaustGlowMat.color.set('#ffaa33');
          rig.exhaustGroundGlowMat.color.set('#ff7b1c');
        }
        rig.exhaustGroundGlowMat.opacity = 0.42 + Math.sin(now * 0.048 + i) * 0.14;
        rig.exhaustGroundGlow.scale.setScalar(0.95 + Math.sin(now * 0.04 + i) * 0.12);
        if (this.phase === 'racing' || this.phase === 'title') {
          this.emitExhaustFlames(rig, k, i, now);
        }
      }

      rig.shieldDome.visible = k.shieldTimer > 0;
      if (k.shieldTimer > 0) rig.shieldDome.rotation.y += dt * 3.0;

      rig.magnetRing.visible = k.magnetTimer > 0;
      if (k.magnetTimer > 0) {
        const s = 0.92 + Math.sin(now * 0.012) * 0.14;
        rig.magnetRing.scale.set(s, s, 1);
      }

      rig.curseRing.visible = k.slowMalusTimer > 0 || k.shrinkTimer > 0;
      if (rig.curseRing.visible) {
        rig.curseRing.rotation.z += dt * 5;
        rig.curseRing.position.y = 2.25 + Math.sin(now * 0.015) * 0.2;
      }

      // Automatic trailing rear-guard item visuals
      rig.rearBanana.visible = k.item === 'banana';
      rig.rearGreenShell.visible = k.item === 'shell';
      rig.rearRedShell.visible = k.item === 'red-shell';

      // Status cube / Bullet Bill shell / Battle balloons
      rig.iceCube.visible = k.freezeTimer > 0;
      rig.bulletShell.visible = k.bulletTimer > 0;
      rig.balloonMeshes.forEach((bm, bi) => {
        bm.visible = isBattle && this.battleVariant === 'balloon' && bi < k.battleBalloons;
        if (bm.visible) bm.position.y = 2.3 + (bi === 1 ? 0.24 : 0) + Math.sin(now * 0.005 + bi * 1.4) * 0.1;
      });

      if (k.drifting && k.driftTier > 0) {
        rig.driftGlowMat.opacity = 0.95;
        rig.driftGlowMat.color.set(
          k.driftTier === 3 ? '#e879f9' : k.driftTier === 2 ? '#ff8800' : '#00e5ff'
        );
      } else if (k.boostTimer > 0 || k.starTimer > 0) {
        rig.driftGlowMat.opacity = 0.9;
        rig.driftGlowMat.color.set('#ffd60a');
      } else {
        rig.driftGlowMat.opacity = 0;
      }
    }
  }

  private updateCamera(
    k: KartPhysicsState,
    pos: THREE.Vector3,
    look: THREE.Vector3,
    cam: THREE.PerspectiveCamera,
    trauma: number,
    dt: number,
    orbitFinish: boolean,
    camIdx = 0
  ): void {
    if (orbitFinish) {
      const r = 10.2;
      _tmpCamPos.set(
        k.x + Math.sin(this.attractAngle) * r,
        k.y + 4.2,
        k.z + Math.cos(this.attractAngle) * r
      );
      _tmpLook.set(k.x, k.y + 1.2, k.z);
    } else {
      // Dynamic low-angle Mario Kart 8 Deluxe chase camera!
      const isSplit = this.localKartIndices.length >= 2;
      // Portrait phones need a closer chase camera: the same world-space distance
      // makes the kart occupy too few pixels on a tall, narrow viewport.
      const isPortrait = cam.aspect < 0.8;
      const mobileScale = isPortrait ? 0.82 : 1;
      const back = ((this.cameraMode === 'close' ? 7.8 : this.cameraMode === 'high' ? 14.0 : 10.6) + (isSplit ? 0.8 : 0)) * mobileScale;
      const height = ((this.cameraMode === 'close' ? 3.55 : this.cameraMode === 'high' ? 9.2 : 4.4) + (isSplit ? 0.55 : 0)) * (isPortrait ? 0.9 : 1);
      const boostExtra = k.bulletTimer > 0 || k.vehicleMode === 'cannon' ? 0.75 : k.boostTimer > 0 || k.starTimer > 0 ? 0.35 : 0;
      const camYaw = k.heading + (k.drifting ? k.driftDir * 0.15 : 0);

      _tmpCamPos.set(
        k.x + Math.sin(camYaw) * (back + boostExtra),
        k.y + height,
        k.z + Math.cos(camYaw) * (back + boostExtra)
      );
      _tmpLook.set(
        k.x - Math.sin(k.heading) * 8.6,
        k.y + 1.35,
        k.z - Math.cos(k.heading) * 8.6
      );
    }

    const damp = 1 - Math.exp(-8.8 * dt);
    pos.lerp(_tmpCamPos, damp);
    look.lerp(_tmpLook, 1 - Math.exp(-11.5 * dt));

    const shake = trauma * trauma * 0.42;
    // Use smooth, deterministic camera motion instead of per-frame random jitter.
    const shakeTime = this.raceTime;
    const shakeX =
      Math.sin(shakeTime * 31.7 + camIdx * 2.7) * shake * 0.42 +
      Math.sin(shakeTime * 17.3 + camIdx * 1.1) * shake * 0.16;
    const shakeY =
      Math.sin(shakeTime * 27.1 + camIdx * 3.9) * shake * 0.36 +
      Math.sin(shakeTime * 13.9 + camIdx * 0.8) * shake * 0.14;
    cam.position.set(pos.x + shakeX, pos.y + shakeY, pos.z);
    const flipFaceToFace =
      !orbitFinish &&
      this.localKartIndices.length === 2 &&
      camIdx === 1 &&
      this.careerSnapshot.splitOrientation === 'face-to-face';
    cam.up.set(0, flipFaceToFace ? -1 : 1, 0);
    cam.lookAt(look);

    // Subtle heroic Dutch tilt (caméra inclinée) during sharp drifts & high-speed cornering!
    const targetRoll = orbitFinish
      ? 0
      : k.drifting
      ? k.driftDir * 0.088
      : k.steerAngle * Math.min(1, k.speed / 28) * 0.036;
    const prevRoll = this.camRoll[camIdx] ?? 0;
    const nextRoll = prevRoll + (targetRoll - prevRoll) * (1 - Math.exp(-7.5 * dt));
    this.camRoll[camIdx] = nextRoll;
    // Assign an absolute roll angle. Adding the angle every frame caused cumulative camera banking.
    cam.rotation.z = flipFaceToFace ? -nextRoll : nextRoll;

    // Wide dynamic FOV surging dramatically on high speed, glide, boosts, Star Power, Cannon & Bullet Bill!
    const isWarp = k.bulletTimer > 0 || k.vehicleMode === 'cannon';
    const isSuper = k.boostTimer > 0 || k.starTimer > 0;
    const isGlide = k.vehicleMode === 'glide';
    // Keep speed sensation without the extreme zoom-out that made the kart
    // nearly disappear on mobile during boosts and high-speed sections.
    const portraitFovOffset = cam.aspect < 0.8 ? -3 : 0;
    const targetFov = isWarp
      ? 79 + portraitFovOffset
      : isSuper
      ? 73 + portraitFovOffset
      : isGlide
      ? 68 + Math.min(5, Math.max(0, k.speed - 30) * 0.14) + portraitFovOffset
      : 57 + Math.min(9, Math.max(0, k.speed) * 0.18) + portraitFovOffset;
    const fovRate = isWarp || isSuper ? 8.0 : 6.5;
    const nextFov = cam.fov + (targetFov - cam.fov) * (1 - Math.exp(-fovRate * dt));
    if (Math.abs(nextFov - cam.fov) > 0.05) {
      cam.fov = nextFov;
      cam.updateProjectionMatrix();
    }
  }

  private renderViewports(): void {
    const w = this.container.clientWidth || 1280;
    const h = this.container.clientHeight || 720;
    const count = this.phase === 'title' || this.phase === 'finished' ? 1 : Math.min(4, this.localKartIndices.length);

    if (count <= 1) {
      this.renderer.setScissorTest(false);
      const nextAspect = w / Math.max(1, h);
      if (Math.abs(this.cams[0].aspect - nextAspect) > 0.001) {
        this.cams[0].aspect = nextAspect;
        this.cams[0].updateProjectionMatrix();
      }
      this.renderer.setViewport(0, 0, w, h);
      this.renderer.render(this.scene, this.cams[0]);
      return;
    }

    this.renderer.setScissorTest(true);
    const halfW = Math.floor(w / 2);
    const halfH = Math.floor(h / 2);

    const renderRect = (camIdx: number, x: number, y: number, rw: number, rh: number) => {
      const cam = this.cams[camIdx];
      const nextAspect = rw / Math.max(1, rh);
      if (Math.abs(cam.aspect - nextAspect) > 0.001) {
        cam.aspect = nextAspect;
        cam.updateProjectionMatrix();
      }
      this.renderer.setViewport(x, y, rw, rh);
      this.renderer.setScissor(x, y, rw, rh);
      this.renderer.render(this.scene, cam);
    };

    if (count === 2) {
      // Top = second local player, Bottom = first local player
      renderRect(1, 0, halfH, w, h - halfH);
      renderRect(0, 0, 0, w, halfH);
    } else if (count === 3) {
      // Top full width = player 0, Bottom left = player 1, Bottom right = player 2
      renderRect(0, 0, halfH, w, h - halfH);
      renderRect(1, 0, 0, halfW, halfH);
      renderRect(2, halfW, 0, w - halfW, halfH);
    } else {
      // 2x2 quad grid
      renderRect(0, 0, halfH, halfW, h - halfH);
      renderRect(1, halfW, halfH, w - halfW, h - halfH);
      renderRect(2, 0, 0, halfW, halfH);
      renderRect(3, halfW, 0, w - halfW, halfH);
    }
  }

  private finishRace(): void {
    this.phase = 'finished';
    this.audio.silenceLoops();
    const isBattle = this.mode === 'battle';
    const sorted = isBattle
      ? sortKartsForBattle(this.karts, this.battleVariant)
      : sortKartsByRank(this.karts);
    const primarySlot = this.localSlots[0] ?? 0;
    const won = sorted[0]?.playerSlot === primarySlot;
    this.audio.playFinish(won);
    this.audio.scheduleMenuAfterFinish(1500);

    this.finishTimer = 0;
    this.finishConfettiTimer = 0.08;
    const pKart = this.karts[this.localKartIndices[0]] ?? this.karts[0];
    this.spawnConfettiBurst(pKart.x, pKart.y + 2.6, pKart.z, '#f5a623', 18);
    this.spawnConfettiBurst(pKart.x, pKart.y + 2.6, pKart.z, '#22d3ee', 14);
    this.spawnConfettiBurst(pKart.x, pKart.y + 2.6, pKart.z, '#f472b6', 12);

    const entries: RaceResultEntry[] = sorted.map((k, idx) => ({
      id: k.id,
      name: k.name,
      isHuman: k.isHuman,
      playerSlot: k.playerSlot,
      paintHex: k.paintHex,
      characterName: getCharacterById(k.characterId).name,
      vehicleName: getKartById(k.kartId).name,
      rank: idx + 1,
      finishTimeSec: k.finishedAt !== null ? Number(k.finishedAt.toFixed(2)) : null,
      bestLapSec: k.bestLapSec !== null ? Number(k.bestLapSec.toFixed(2)) : null,
      gpPointsEarned: GP_POINTS[idx] ?? 1,
      coinsCollected: k.coins,
      battleScore: isBattle ? (this.battleVariant === 'shine' ? Math.round(k.shineHoldSec) : k.battleScore) : undefined,
      battleBalloonsLeft: isBattle ? k.battleBalloons : undefined,
    }));

    if (this.syncClient?.getSnapshot().connected) {
      for (const ki of this.localKartIndices) {
        const lk = this.karts[ki];
        if (!lk || lk.finishedAt === null) continue;
        this.syncClient.sendReliable(
          {
            type: 'race:finish',
            roomCode: this.syncClient.getRoomCode(),
            senderId: this.syncClient.getLocalPeerId(),
            seq: this.syncClient.nextSeq(),
            playerSlot: lk.playerSlot,
            finishTimeSec: Number(lk.finishedAt.toFixed(2)),
            battleScore: isBattle ? lk.battleScore : undefined,
            battleBalloons: isBattle ? lk.battleBalloons : undefined,
          },
          2,
          140
        );
      }
    }

    this.pushHudSnapshot();
    this.callbacks.onRaceFinished(entries, this.ghostRecording);
  }

  private spawnConfettiBurst(x: number, y: number, z: number, colorHex: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 6.5;
      this.spawnParticle(
        x + (Math.random() - 0.5) * 1.6,
        y + Math.random() * 0.8,
        z + (Math.random() - 0.5) * 1.6,
        Math.cos(a) * spd,
        4.5 + Math.random() * 6.5,
        Math.sin(a) * spd,
        colorHex,
        0.9 + Math.random() * 0.9,
        0.48 + Math.random() * 0.35,
        8.5,
        -0.12
      );
    }
  }

  showGrandPrixPodium(
    topStandings: { name: string; paintHex: string; points: number; isHuman: boolean }[]
  ): void {
    if (!this.scene || topStandings.length === 0) return;
    if (this.podiumGroup) {
      this.scene.remove(this.podiumGroup);
      this.podiumGroup = null;
    }

    const stage = new THREE.Group();
    const stageY = 220;
    stage.position.set(0, stageY, 0);

    // Rich celebratory backdrop dome so sky never leaks stray track edges
    const backdrop = new THREE.Mesh(
      new THREE.SphereGeometry(48, 24, 16),
      new THREE.MeshBasicMaterial({ color: '#0d1a33', side: THREE.BackSide })
    );
    stage.add(backdrop);

    // Stage floor & glowing concentric victory rings
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(18, 19, 0.6, 36),
      new THREE.MeshStandardMaterial({ color: '#142038', roughness: 0.32, metalness: 0.45 })
    );
    floor.position.y = -0.3;
    stage.add(floor);

    const ringOuter = new THREE.Mesh(
      new THREE.RingGeometry(8.8, 9.25, 48),
      new THREE.MeshBasicMaterial({ color: '#f5a623', side: THREE.DoubleSide })
    );
    ringOuter.rotation.x = -Math.PI / 2;
    ringOuter.position.y = 0.02;
    stage.add(ringOuter);

    const ringInner = new THREE.Mesh(
      new THREE.RingGeometry(6.1, 6.38, 48),
      new THREE.MeshBasicMaterial({ color: '#22d3ee', side: THREE.DoubleSide })
    );
    ringInner.rotation.x = -Math.PI / 2;
    ringInner.position.y = 0.02;
    stage.add(ringInner);

    // Dedicated warm key light + cool fill light for glossy karts on podium
    const hemi = new THREE.HemisphereLight('#c7e6ff', '#1e293b', 1.35);
    stage.add(hemi);
    const key = new THREE.DirectionalLight('#fff2cc', 2.0);
    key.position.set(6, 12, 10);
    stage.add(key);
    const rim = new THREE.DirectionalLight('#38bdf8', 1.1);
    rim.position.set(-8, 7, -8);
    stage.add(rim);

    // Checkered celebratory arch behind the 3 pedestals
    const pillarGeo = new THREE.CylinderGeometry(0.32, 0.38, 8.2, 12);
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35, metalness: 0.3 });
    const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
    leftPillar.position.set(-7.6, 4.1, -3.5);
    const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
    rightPillar.position.set(7.6, 4.1, -3.5);
    const archMesh = new THREE.Mesh(
      new THREE.TorusGeometry(7.6, 0.38, 12, 36, Math.PI),
      new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.28, metalness: 0.65 })
    );
    archMesh.position.set(0, 7.6, -3.5);
    stage.add(leftPillar, rightPillar, archMesh);

    // Checkered banner flags hanging beneath arch
    const flagColors = ['#fbbf24', '#22d3ee', '#f472b6', '#4ade80', '#ffffff'];
    for (let f = 0; f < 9; f++) {
      const ang = Math.PI * (0.14 + (f / 8) * 0.72);
      const pennant = new THREE.Mesh(
        new THREE.ConeGeometry(0.45, 1.05, 4),
        new THREE.MeshBasicMaterial({ color: flagColors[f % flagColors.length] })
      );
      pennant.rotation.x = Math.PI;
      pennant.position.set(Math.cos(ang) * 7.2, 7.6 + Math.sin(ang) * 7.2 - 0.55, -3.5);
      stage.add(pennant);
    }

    // 3 sculpted pedestals: 1st center (gold), 2nd left (silver), 3rd right (bronze)
    const slots = [
      { rank: 1, x: 0, h: 2.35, r: 2.05, body: '#1f2937', trim: '#fbbf24', yaw: 0 },
      { rank: 2, x: -4.45, h: 1.55, r: 1.85, body: '#1e293b', trim: '#cbd5e1', yaw: 0.28 },
      { rank: 3, x: 4.45, h: 1.05, r: 1.85, body: '#27201b', trim: '#d97706', yaw: -0.28 },
    ];

    const podiumRigs: { rig: KartRig; baseY: number; phase: number; rank: number }[] = [];

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(slot.r, slot.r + 0.16, slot.h, 28),
        new THREE.MeshStandardMaterial({ color: slot.body, roughness: 0.35, metalness: 0.45 })
      );
      ped.position.set(slot.x, slot.h * 0.5, 0);
      stage.add(ped);

      const topTrim = new THREE.Mesh(
        new THREE.TorusGeometry(slot.r, 0.08, 10, 32),
        new THREE.MeshStandardMaterial({ color: slot.trim, roughness: 0.22, metalness: 0.85, emissive: slot.trim, emissiveIntensity: 0.25 })
      );
      topTrim.rotation.x = Math.PI / 2;
      topTrim.position.set(slot.x, slot.h, 0);
      stage.add(topTrim);

      const standing = topStandings[i];
      if (!standing) continue;

      const matched =
        this.karts.find((k) => k.name === standing.name) ?? this.karts[i] ?? this.karts[0];
      if (matched) {
        const paint = getCharacterPaint(matched.characterId);
        const rig = buildCompositeKartRig(matched.kartId, matched.characterId, {
          ...paint,
          hex: standing.paintHex || matched.paintHex,
        });
        rig.root.position.set(slot.x, slot.h + 0.04, 0);
        rig.root.rotation.y = Math.PI + slot.yaw; // Face forward toward camera!
        stage.add(rig.root);
        podiumRigs.push({ rig, baseY: slot.h + 0.04, phase: i * 1.4, rank: slot.rank });
      }
    }

    // Floating rotating golden Trophy Cup above 1st place
    const trophy = new THREE.Group();
    const goldMat = new THREE.MeshStandardMaterial({
      color: '#ffd54f',
      roughness: 0.18,
      metalness: 0.92,
      emissive: '#f59e0b',
      emissiveIntensity: 0.22,
    });
    const tBase = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.22, 20), goldMat);
    const tStem = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.45, 16), goldMat);
    tStem.position.y = 0.34;
    const tCup = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.26, 0.72, 20), goldMat);
    tCup.position.y = 0.9;
    const tHandleGeo = new THREE.TorusGeometry(0.24, 0.055, 8, 18, Math.PI * 1.25);
    const tL = new THREE.Mesh(tHandleGeo, goldMat);
    tL.position.set(-0.48, 0.92, 0);
    tL.rotation.z = Math.PI * 0.4;
    const tR = new THREE.Mesh(tHandleGeo, goldMat);
    tR.position.set(0.48, 0.92, 0);
    tR.rotation.y = Math.PI;
    tR.rotation.z = Math.PI * 0.4;
    trophy.add(tBase, tStem, tCup, tL, tR);
    trophy.position.set(0, 4.95, 0);
    stage.add(trophy);

    this.scene.fog = null;
    this.scene.background = new THREE.Color('#0d1a33');
    this.scene.add(stage);
    this.podiumGroup = stage;
    this.podiumTrophy = trophy;
    this.podiumRigs = podiumRigs;
    this.podiumActive = true;
    this.phase = 'finished';
    this.finishTimer = 0;
    this.finishConfettiTimer = 0.05;

    // Snap camera immediately onto the podium stage
    this.camPos[0].set(0, stageY + 4.1, 15.2);
    this.camLook[0].set(0, stageY + 2.0, 0);
    this.cams[0].position.copy(this.camPos[0]);
    this.cams[0].lookAt(this.camLook[0]);
  }

  getP1Stats() {
    const p1 = this.karts[this.localKartIndices[0]] ?? this.karts[0];
    return {
      ultraDrifts: p1?.ultraDriftsCount ?? 0,
      coins: p1?.coins ?? 0,
      rank: p1?.rank ?? 1,
      medal:
        p1?.finishedAt !== null && p1?.finishedAt !== undefined
          ? evaluateMedal(p1.finishedAt, this.circuit, this.engineClass)
          : ('none' as const),
    };
  }

  private makeHud(k: KartPhysicsState): PlayerHudSnapshot {
    const isBattle = this.mode === 'battle' && this.phase === 'racing';
    const countdownVal =
      this.countdownTimer > 0
        ? Math.min(3, Math.ceil(this.countdownTimer))
        : this.raceTime < 0.7 && this.phase === 'racing'
        ? 0
        : null;
    const countdownHint =
      this.countdownTimer > 3.05
        ? 'Départ synchronisé…'
        : this.countdownTimer > 2.05
        ? 'Attendez « 2 » pour pousser ↑ !'
        : this.countdownTimer > 0.85
        ? 'POUSSEZ ↑ MAINTENANT !'
        : null;
    const banner = this.lapBanners[k.playerSlot];
    const event = this.eventBanners[k.playerSlot];
    return {
      playerSlot: k.playerSlot,
      name: k.name,
      paintHex: k.paintHex,
      rank: k.rank,
      totalRacers: this.karts.length,
      lap: Math.min(this.totalLaps, k.lap),
      totalLaps: this.totalLaps,
      speedKmh: Math.max(0, Math.round(k.speed * 3.85)),
      coins: k.coins,
      maxCoins: MAX_RACE_COINS,
      item: k.item,
      itemCharges:
        k.item === 'mega-turbo'
          ? k.megaTurboCharges
          : k.item === 'ice-flower'
          ? k.iceCharges
          : k.item
          ? 1
          : 0,
      itemSpinning: k.itemRouletteTimer > 0,
      rearGuardActive: isRearGuardItem(k.item),
      driftTier: k.driftTier,
      driftPct: Math.min(1, k.driftCharge / 2.3),
      boosting: k.boostTimer > 0,
      shielded: k.shieldTimer > 0,
      starActive: k.starTimer > 0,
      bulletActive: k.bulletTimer > 0,
      frozen: k.freezeTimer > 0,
      magnetActive: k.magnetTimer > 0,
      malusLabel: k.activeMalusLabel,
      wrongWay: k.wrongWay,
      fallen: k.fallen,
      recovering: k.recoverTimer > 0,
      slipstream: k.slipstreamCharge > 0.65,
      bestLapSec: k.bestLapSec,
      lapTimeSec: Math.max(0, this.raceTime - k.lapStartTime),
      raceTimeSec: this.raceTime,
      lapBanner: banner?.text ?? null,
      eventBanner: event?.text ?? null,
      countdown: countdownVal,
      countdownHint,
      battleVariant: isBattle ? this.battleVariant : undefined,
      battleTimeLeft: isBattle ? Math.ceil(this.battleTimeLeft) : undefined,
      battleBalloons: isBattle ? k.battleBalloons : undefined,
      battleScore: isBattle ? k.battleScore : undefined,
      hasShine: isBattle && this.shineHolderId === k.id,
      shineCountdown: isBattle ? Math.max(0, Math.ceil(20 - k.shineHoldSec)) : undefined,
      vehicleMode: k.vehicleMode,
      squished: k.squishTimer > 0,
      burning: k.burnTimer > 0,
      moduleHint: getVehicleModeHudLabel(k.vehicleMode),
    };
  }

  private pushHudSnapshot(): void {
    if (this.karts.length === 0) return;
    const huds = this.localKartIndices
      .map((ki) => this.karts[ki])
      .filter((k): k is KartPhysicsState => Boolean(k))
      .map((k) => this.makeHud(k));

    this.localSlotsSet.clear();
    for (let i = 0; i < this.localSlots.length; i++) {
      this.localSlotsSet.add(this.localSlots[i]);
    }
    const primarySlot = this.localSlots[0] ?? 0;
    const hudKey = huds
      .map((h) => `${h.rank}:${h.lap}:${h.speedKmh}:${h.coins}:${h.item}:${h.itemCharges}:${h.driftTier}:${Math.round(h.driftPct * 20)}:${h.countdown}:${h.eventBanner}:${h.lapBanner}:${h.wrongWay}:${h.fallen}:${h.starActive}:${h.bulletActive}:${h.frozen}:${h.boosting}:${h.slipstream}:${h.vehicleMode}:${h.squished}:${h.burning}:${h.battleTimeLeft}:${h.battleBalloons}:${Math.floor(h.raceTimeSec * 10)}`)
      .join('|');
    if (hudKey === this.lastHudKey) return;
    this.lastHudKey = hudKey;
    const minimapRacers: MinimapRacer[] = this.karts.map((k) => {
      const pt = this.toMap(k.x, k.z);
      const isGlobalHuman = k.playerSlot < this.globalHumanCount || this.localSlotsSet.has(k.playerSlot);
      return {
        id: k.id,
        x: pt.x,
        y: pt.y,
        color: k.paintHex,
        isLocal: this.localSlotsSet.has(k.playerSlot),
        isPrimary: k.playerSlot === primarySlot,
        isHuman: isGlobalHuman,
        humanLabel: isGlobalHuman ? `J${k.playerSlot + 1}` : undefined,
      };
    });
    this.callbacks.onHudUpdate(huds, minimapRacers);
  }

  dispose(): void {
    this.disposed = true;
    if (this.syncUnsub) {
      this.syncUnsub();
      this.syncUnsub = null;
    }
    this.syncClient = null;
    clearTimeout(this.frameId);
    cancelAnimationFrame(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointerdown', this.handleFirstGesture);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleWindowBlur);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.audio.dispose();
    disposeTrackModulesVisuals(this.modulesVisualRig);
    this.modulesVisualRig = null;
    if (this.scene) {
      this.greenShells.forEach((s) => this.scene.remove(s.mesh));
      this.bananaHazards.forEach((b) => this.scene.remove(b.mesh));
      disposeSceneHierarchy(this.scene);
    }
    this.sharedShellDomeGeo.dispose();
    this.sharedShellRimGeo.dispose();
    this.sharedShellStripeGeo.dispose();
    this.sharedShellDomeMat.dispose();
    this.sharedRedShellMat.dispose();
    this.sharedBlueShellMat.dispose();
    this.sharedShellRimMat.dispose();
    this.sharedShellStripeMat.dispose();
    this.sharedRedStripeMat.dispose();
    this.sharedBlueStripeMat.dispose();
    this.sharedBananaFlapGeo.dispose();
    this.sharedBananaCoreGeo.dispose();
    this.sharedBananaStemGeo.dispose();
    this.sharedBananaPeelMat.dispose();
    this.sharedBananaStemMat.dispose();
    this.sharedBombGeo.dispose();
    this.sharedBombMat.dispose();
    this.sharedBombFuseMat.dispose();
    this.sharedIceOrbGeo.dispose();
    this.sharedIceOrbMat.dispose();
    this.particleTex?.dispose();
    this.dustTex?.dispose();
    this.envTex.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
