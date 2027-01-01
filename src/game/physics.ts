import { ENGINE_CLASSES, getKartById, MAX_RACE_COINS } from './catalog';
import {
  computeCombinedStats,
  computeTrackHeading,
  findNearestTrackSample,
  getCircuitDropZones,
  getTrackSurfaceHeight,
  interpolateTrackSampleAtT,
  isTInZone,
  normalizeAngleDiff,
  sampleTrackAtT,
  type TrackSample,
} from './trackMath';
import {
  getSafeAiLateralTarget,
  isChunkActiveForSafeRecovery,
  isSecretPathOpen,
  stepCannonFlight,
} from './trackModules';
import type {
  BattleVariant,
  CircuitDef,
  ControlInput,
  EngineClass,
  ItemType,
  KartPhysicsState,
  MedalTier,
  StartBoostResult,
  StatBlock,
} from './types';

export interface StepEvents {
  boosted: boolean;
  boostTier: number;
  jumped: boolean;
  landed: boolean;
  trick: boolean;
  lapCompleted: boolean;
  finished: boolean;
  driftStarted: boolean;
  wrongWay: boolean;
  wallHit: number;      // >0 strength on guardrail bounce
  fellOffTrack: boolean;
  recovered: boolean;
}

export const DRIFT_TIER_THRESHOLDS = [0, 0.52, 1.28, 2.3] as const;

export function hasRaceReachedFinishThreshold(
  requiredSlots: readonly number[],
  finishedSlots: ReadonlySet<number>,
  finishAtPenultimate = true
): boolean {
  if (requiredSlots.length === 0) return false;
  const finishedCount = requiredSlots.filter((slot) => finishedSlots.has(slot)).length;
  const requiredFinishers =
    finishAtPenultimate && requiredSlots.length > 1 ? requiredSlots.length - 1 : requiredSlots.length;
  return finishedCount >= requiredFinishers;
}

export function completeKartLap(kart: KartPhysicsState, totalLaps: number, raceTime: number): boolean {
  if (kart.finishedAt !== null) return false;
  const lapDuration = raceTime - kart.lapStartTime;
  if (lapDuration > 8) {
    kart.bestLapSec = kart.bestLapSec === null ? lapDuration : Math.min(kart.bestLapSec, lapDuration);
  }
  kart.lapStartTime = raceTime;
  kart.lap += 1;
  if (kart.lap > totalLaps) {
    kart.finishedAt = raceTime;
    kart.lap = totalLaps;
  }
  return true;
}

export function getDriftTier(chargeSec: number): 0 | 1 | 2 | 3 {
  if (chargeSec >= DRIFT_TIER_THRESHOLDS[3]) return 3;
  if (chargeSec >= DRIFT_TIER_THRESHOLDS[2]) return 2;
  if (chargeSec >= DRIFT_TIER_THRESHOLDS[1]) return 1;
  return 0;
}

export function getDriftReleaseBoost(tier: 0 | 1 | 2 | 3): { duration: number; strength: number } {
  switch (tier) {
    case 3:
      return { duration: 2.0, strength: 17.5 };
    case 2:
      return { duration: 1.32, strength: 13.5 };
    case 1:
      return { duration: 0.78, strength: 9.6 };
    default:
      return { duration: 0, strength: 0 };
  }
}

export function computeBaseTopSpeedFromStats(stats: StatBlock, engineClass: EngineClass, coins: number): number {
  const cls = ENGINE_CLASSES[engineClass];
  const statBonus = (stats.topSpeed - 6) * 1.15;
  const coinBonus = Math.min(MAX_RACE_COINS, Math.max(0, coins)) * 0.28;
  return (36.5 + statBonus + coinBonus) * cls.speedMult;
}

export function computeAccelerationFromStats(stats: StatBlock, engineClass: EngineClass): number {
  const cls = ENGINE_CLASSES[engineClass];
  return (19.5 + (stats.accel - 6) * 1.55) * cls.accelMult;
}

export function computeHandlingFromStats(stats: StatBlock): number {
  return 1.56 + (stats.handling - 6) * 0.105;
}

function applySteerCurve(raw: number): number {
  const clamped = Math.max(-1, Math.min(1, raw));
  if (Math.abs(clamped) < 0.03) return 0;
  return Math.sign(clamped) * Math.pow(Math.abs(clamped), 1.38);
}

export function computeDriftRateFromStats(stats: StatBlock): number {
  return 0.9 + (stats.drift - 6) * 0.085;
}

/**
 * Evaluates Mario Kart-style start boost timing during the 3-2-1-GO countdown.
 * Pressing throttle just after "2" (countdown remaining ~0.95..2.02s) grants a full turbo!
 * Holding throttle from the very beginning ("3") stalls the engine at GO.
 */
export function evaluateStartBoost(
  firstThrottleAtCountdown: number | null,
  throttleHeldAtGo: boolean
): StartBoostResult {
  if (!throttleHeldAtGo || firstThrottleAtCountdown === null) return 'none';
  if (firstThrottleAtCountdown > 2.35) return 'stall';
  if (firstThrottleAtCountdown >= 0.88 && firstThrottleAtCountdown <= 2.1) return 'turbo';
  if (firstThrottleAtCountdown >= 0.15) return 'mini';
  return 'none';
}

export function isRearGuardItem(item: ItemType | null): boolean {
  return item === 'banana' || item === 'shell' || item === 'red-shell';
}

export function grantItemToKart(kart: KartPhysicsState, newItem: ItemType): boolean {
  if (!kart.item) {
    kart.item = newItem;
    kart.megaTurboCharges = newItem === 'mega-turbo' ? 3 : 0;
    kart.iceCharges = newItem === 'ice-flower' ? 3 : 0;
    kart.itemRouletteTimer = 0.65;
    return true;
  }
  return false;
}

export function advanceKartItemQueue(kart: KartPhysicsState): void {
  kart.item = null;
  kart.megaTurboCharges = 0;
  kart.iceCharges = 0;
}

export function rollWeightedItem(
  rank: number,
  randomValue = Math.random(),
  battleVariant?: BattleVariant
): ItemType {
  const r = Math.max(0, Math.min(0.9999, randomValue));
  if (battleVariant === 'bob-omb') return 'bob-omb';
  if (battleVariant) {
    if (r < 0.18) return 'red-shell';
    if (r < 0.34) return 'shell';
    if (r < 0.46) return 'bob-omb';
    if (r < 0.56) return 'banana';
    if (r < 0.66) return 'ice-flower';
    if (r < 0.76) return 'feather';
    if (r < 0.84) return 'star';
    if (r < 0.9) return 'mushroom';
    if (r < 0.95) return 'shield';
    return 'emp';
  }

  if (rank === 1) {
    if (r < 0.28) return 'banana';
    if (r < 0.5) return 'shell';
    if (r < 0.62) return 'feather';
    if (r < 0.74) return 'ice-flower';
    if (r < 0.86) return 'shield';
    if (r < 0.94) return 'magnet';
    if (r < 0.98) return 'mushroom';
    return 'bob-omb';
  }

  if (rank <= 3) {
    if (r < 0.16) return 'mushroom';
    if (r < 0.3) return 'red-shell';
    if (r < 0.42) return 'shell';
    if (r < 0.52) return 'ice-flower';
    if (r < 0.61) return 'banana';
    if (r < 0.69) return 'bob-omb';
    if (r < 0.76) return 'feather';
    if (r < 0.82) return 'kamek';
    if (r < 0.88) return 'magnet';
    if (r < 0.94) return 'shield';
    return 'emp';
  }

  if (r < 0.13) return 'mushroom';
  if (r < 0.24) return 'mega-turbo';
  if (r < 0.36) return 'star';
  if (r < 0.47) return 'bullet-bill';
  if (r < 0.58) return 'blue-shell';
  if (r < 0.68) return 'red-shell';
  if (r < 0.76) return 'kamek';
  if (r < 0.83) return 'bob-omb';
  if (r < 0.89) return 'emp';
  if (r < 0.94) return 'curse';
  if (r < 0.97) return 'shield';
  return 'magnet';
}

export function evaluateMedal(timeSec: number, circuit: CircuitDef, engineClass: EngineClass): MedalTier {
  const scale =
    engineClass === '50cc'
      ? 1.28
      : engineClass === '100cc'
      ? 1.12
      : engineClass === '200cc'
      ? 0.9
      : 1.0;
  if (timeSec <= circuit.platinumTimeSec * scale) return 'platinum';
  if (timeSec <= circuit.goldTimeSec * scale) return 'gold';
  if (timeSec <= circuit.silverTimeSec * scale) return 'silver';
  if (timeSec <= circuit.bronzeTimeSec * scale) return 'bronze';
  return 'none';
}

export function dampScalar(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function createInitialKartState(params: {
  id: number;
  name: string;
  isHuman: boolean;
  playerSlot: number;
  characterId: string;
  personality: KartPhysicsState['personality'];
  kartId: string;
  paintHex: string;
  accentHex: string;
  startSample: TrackSample;
  row: number;
  colOffset: number;
}): KartPhysicsState {
  const { startSample, row, colOffset } = params;
  const heading = computeTrackHeading(startSample);
  // Keep a visible gap between rows so long kart bodies do not overlap on the starting grid.
  const rowOffset = row * 6.6 + 3.3;
  const x = startSample.x - startSample.tx * rowOffset + startSample.rx * colOffset;
  const z = startSample.z - startSample.tz * rowOffset + startSample.rz * colOffset;
  const kartDef = getKartById(params.kartId);
  const stats = computeCombinedStats(params.kartId, params.characterId);

  return {
    id: params.id,
    name: params.name,
    isHuman: params.isHuman,
    playerSlot: params.playerSlot,
    characterId: params.characterId,
    personality: params.personality,
    kartId: params.kartId,
    category: kartDef.category,
    paintHex: params.paintHex,
    accentHex: params.accentHex,
    stats,
    x,
    y: startSample.y,
    z,
    vy: 0,
    grounded: true,
    pitch: 0,
    roll: 0,
    heading,
    steerAngle: 0,
    visualSteer: 0,
    speed: 0,
    lateralSpeed: 0,
    lap: 1,
    lapStartTime: 0,
    bestLapSec: null,
    checkpoint: 0,
    trackT: 0.99,
    distFromCenter: Math.abs(colOffset),
    progress: -0.01 * (row + 1),
    onRoad: true,
    onIce: false,
    onMud: false,
    wrongWay: false,
    wrongWayTimer: 0,
    fallen: false,
    recoverTimer: 0,
    invulnTimer: 0,
    obstacleCooldown: 0,
    drifting: false,
    driftDir: 0,
    driftCharge: 0,
    driftTier: 0,
    turnHoldTimer: 0,
    boostTimer: 0,
    boostStrength: 0,
    spinoutTimer: 0,
    shieldTimer: 0,
    magnetTimer: 0,
    starTimer: 0,
    bulletTimer: 0,
    freezeTimer: 0,
    shrinkTimer: 0,
    stallTimer: 0,
    trickAnimTimer: 0,
    wheelieAngle: 0,
    slowMalusTimer: 0,
    smokeMalusTimer: 0,
    activeMalusLabel: null,
    megaTurboCharges: 0,
    iceCharges: 0,
    slipstreamCharge: 0,
    item: null,
    itemRouletteTimer: 0,
    coins: 0,
    battleBalloons: 3,
    battleScore: 0,
    shineHoldSec: 0,
    rank: params.id + 1,
    finishedAt: null,
    laneOffset: ((params.id % 3) - 1) * 2.2,
    aiLaneTimer: 1.5 + params.id * 0.7,
    aiItemDelay: 2.0,
    aiStuckTimer: 0,
    aiRecoverTimer: 0,
    aiRecoverSide: 0,
    trickDoneInAir: false,
    lastPadHitTime: -10,
    lastSafeX: x,
    lastSafeY: startSample.y,
    lastSafeZ: z,
    lastSafeHeading: heading,
    lastSafeT: 0.99,
    wheelSpin: 0,
    squashY: 1,
    ultraDriftsCount: 0,
    itemsHitCount: 0,
    hitsTakenCount: 0,
    vehicleMode: 'standard',
    modeLockedByCannon: false,
    cannonId: null,
    cannonProgress: 0,
    cannonDuration: 1,
    cannonStartX: x,
    cannonStartY: startSample.y,
    cannonStartZ: z,
    cannonCtrlX: x,
    cannonCtrlY: startSample.y,
    cannonCtrlZ: z,
    cannonEndX: x,
    cannonEndY: startSample.y,
    cannonEndZ: z,
    cannonEndHeading: heading,
    cannonExitMode: 'standard',
    cannonExitSpeed: 40,
    glidePitch: 0,
    glideBaseLift: 4.5,
    glideMinFall: 1.5,
    glideMaxFall: 9.5,
    glidePitchSens: 1.8,
    glideAltCap: 24,
    glideStartT: 0,
    squishTimer: 0,
    burnTimer: 0,
    bumperCooldown: 0,
    postSanctionInvuln: 0,
    padCooldown: 0,
    antigravBank: 0,
    secretBonusActive: false,
  };
}

/**
 * Cleanly lifts and resets a fallen or stuck kart back onto the center of the track
 * facing the forward tangent, clearing spinout/drift and granting brief invulnerability.
 */
export function recoverKartToTrack(
  kart: KartPhysicsState,
  samples: TrackSample[],
  circuit?: CircuitDef,
  leaderLap = 1
): void {
  const nearest = findNearestTrackSample(samples, kart.x, kart.z, Math.floor(kart.trackT * samples.length));
  // Search outward from the nearest point for a surface that is neither a bridge gap
  // nor a collapsed track chunk. Prefer the centreline, then a safe lateral shoulder.
  let safeSample = interpolateTrackSampleAtT(samples, nearest.t);
  let safeLat = 0;
  if (circuit) {
    const dropZones = getCircuitDropZones(circuit);
    const lateralCandidates = [0, circuit.roadHalfWidth * 0.55, -circuit.roadHalfWidth * 0.55];
    let foundSafePoint = false;

    for (let step = 0; step <= 50 && !foundSafePoint; step++) {
      const distance = step * 0.01;
      const offsets = step === 0 ? [0] : [distance, -distance];
      for (const offset of offsets) {
        const candidate = interpolateTrackSampleAtT(samples, nearest.t + offset);
        if (isTInZone(candidate.t, dropZones)) continue;
        for (const lateral of lateralCandidates) {
          if (!isChunkActiveForSafeRecovery(circuit, candidate.t, lateral, leaderLap)) continue;
          safeSample = candidate;
          safeLat = lateral;
          foundSafePoint = true;
          break;
        }
        if (foundSafePoint) break;
      }
    }
  }

  kart.x = safeSample.x + safeSample.rx * safeLat;
  kart.y = (circuit
    ? getTrackSurfaceHeight(safeSample, safeLat, circuit.roadHalfWidth)
    : safeSample.y + 0.08) + 1.8;
  kart.z = safeSample.z + safeSample.rz * safeLat;
  kart.trackT = safeSample.t;
  kart.distFromCenter = Math.abs(safeLat);
  kart.onRoad = true;
  kart.onIce = safeSample.isIce && kart.category !== 'hover';
  kart.onMud = safeSample.isMud && kart.category !== 'hover';
  kart.progress = (kart.lap - 1) + safeSample.t;
  kart.vy = 0;
  kart.heading = computeTrackHeading(safeSample);
  kart.speed = Math.max(8, kart.speed * 0.35);
  kart.lateralSpeed = 0;
  kart.drifting = false;
  kart.driftDir = 0;
  kart.driftCharge = 0;
  kart.driftTier = 0;
  kart.turnHoldTimer = 0;
  kart.spinoutTimer = 0;
  kart.burnTimer = 0;
  kart.squishTimer = 0;
  kart.modeLockedByCannon = false;
  kart.cannonId = null;
  if (kart.vehicleMode === 'cannon' || kart.vehicleMode === 'glide') {
    kart.vehicleMode = 'standard';
  }
  kart.glidePitch = 0;
  kart.wheelieAngle = 0;
  kart.fallen = false;
  kart.grounded = false;
  kart.recoverTimer = 0.75;
  kart.invulnTimer = 2.0;
  kart.obstacleCooldown = 0.25;
  kart.wrongWay = false;
  kart.wrongWayTimer = 0;
  kart.lastSafeX = kart.x;
  kart.lastSafeY = circuit
    ? getTrackSurfaceHeight(safeSample, safeLat, circuit.roadHalfWidth)
    : safeSample.y + 0.08;
  kart.lastSafeZ = kart.z;
  kart.lastSafeHeading = kart.heading;
  kart.lastSafeT = safeSample.t;
}

/**
 * Requires a sustained, clearly reversed heading before showing the wrong-way warning.
 * Launches, tight corners and brief spin-outs can momentarily oppose the road tangent.
 */
export function updateWrongWayState(
  kart: KartPhysicsState,
  trackSample: TrackSample,
  raceTime: number,
  dt: number,
  onRoad: boolean
): boolean {
  const horizontalTangentLength = Math.hypot(trackSample.tx, trackSample.tz) || 1;
  const forwardX = -Math.sin(kart.heading);
  const forwardZ = -Math.cos(kart.heading);
  const forwardDot =
    (forwardX * trackSample.tx + forwardZ * trackSample.tz) / horizontalTangentLength;
  const clearlyReversed =
    raceTime >= 4 &&
    kart.speed > 8 &&
    kart.grounded &&
    !kart.fallen &&
    onRoad &&
    kart.spinoutTimer <= 0.05 &&
    kart.freezeTimer <= 0 &&
    forwardDot < -0.72;

  kart.wrongWayTimer = clearlyReversed
    ? Math.min(1, (kart.wrongWayTimer ?? 0) + dt)
    : Math.max(0, (kart.wrongWayTimer ?? 0) - dt * 2.5);
  kart.wrongWay = kart.wrongWayTimer >= 0.55;
  return kart.wrongWay;
}

export function stepKartPhysics(
  kart: KartPhysicsState,
  input: ControlInput,
  samples: TrackSample[],
  circuit: CircuitDef,
  engineClass: EngineClass,
  totalLaps: number,
  raceTime: number,
  dt: number,
  sampleHintIdx?: number,
  smartSteering = false
): StepEvents {
  const events: StepEvents = {
    boosted: false,
    boostTier: 0,
    jumped: false,
    landed: false,
    trick: false,
    lapCompleted: false,
    finished: false,
    driftStarted: false,
    wrongWay: false,
    wallHit: 0,
    fellOffTrack: false,
    recovered: false,
  };

  // Active manual recovery ("Remonter sur la route")
  if (input.recoverJustPressed && kart.recoverTimer <= 0) {
    recoverKartToTrack(kart, samples, circuit, Math.max(1, kart.lap));
    events.recovered = true;
    return events;
  }

  // Kinematic Cannon flight overrides standard driving controls and ignores collisions until exit
  if (kart.modeLockedByCannon && kart.vehicleMode === 'cannon') {
    const res = stepCannonFlight(kart, dt);
    const nearNow = findNearestTrackSample(samples, kart.x, kart.z, sampleHintIdx);
    kart.trackT = nearNow.t;
    kart.distFromCenter = nearNow.distXZ;
    kart.progress = (kart.lap - 1) + nearNow.t;
    if (res.completed) {
      events.jumped = res.exitMode === 'glide';
    }
    return events;
  }

  if (kart.recoverTimer > 0) kart.recoverTimer = Math.max(0, kart.recoverTimer - dt);
  if (kart.invulnTimer > 0) kart.invulnTimer = Math.max(0, kart.invulnTimer - dt);
  if (kart.obstacleCooldown > 0) kart.obstacleCooldown = Math.max(0, kart.obstacleCooldown - dt);
  if (kart.magnetTimer > 0) kart.magnetTimer = Math.max(0, kart.magnetTimer - dt);
  if (kart.shieldTimer > 0) kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);
  if (kart.starTimer > 0) kart.starTimer = Math.max(0, kart.starTimer - dt);
  if (kart.bulletTimer > 0) kart.bulletTimer = Math.max(0, kart.bulletTimer - dt);
  if (kart.freezeTimer > 0) kart.freezeTimer = Math.max(0, kart.freezeTimer - dt);
  if (kart.shrinkTimer > 0) kart.shrinkTimer = Math.max(0, kart.shrinkTimer - dt);
  if (kart.stallTimer > 0) kart.stallTimer = Math.max(0, kart.stallTimer - dt);
  if (kart.trickAnimTimer > 0) kart.trickAnimTimer = Math.max(0, kart.trickAnimTimer - dt);
  if (kart.itemRouletteTimer > 0) kart.itemRouletteTimer = Math.max(0, kart.itemRouletteTimer - dt);

  if (kart.slowMalusTimer > 0) {
    kart.slowMalusTimer = Math.max(0, kart.slowMalusTimer - dt);
    if (kart.slowMalusTimer <= 0 && kart.smokeMalusTimer <= 0 && kart.freezeTimer <= 0 && kart.shrinkTimer <= 0) {
      kart.activeMalusLabel = null;
    }
  }
  if (kart.smokeMalusTimer > 0) {
    kart.smokeMalusTimer = Math.max(0, kart.smokeMalusTimer - dt);
    if (kart.slowMalusTimer <= 0 && kart.smokeMalusTimer <= 0 && kart.freezeTimer <= 0 && kart.shrinkTimer <= 0) {
      kart.activeMalusLabel = null;
    }
  }
  if (kart.freezeTimer <= 0 && kart.shrinkTimer <= 0 && kart.slowMalusTimer <= 0 && kart.smokeMalusTimer <= 0) {
    kart.activeMalusLabel = null;
  }

  // Locate nearest track segment
  const nearest = findNearestTrackSample(samples, kart.x, kart.z, sampleHintIdx);
  const trackHalfW = circuit.roadHalfWidth;
  const trackGrip = Math.max(0.82, Math.min(1.12, circuit.gripMultiplier));
  kart.trackT = nearest.t;
  kart.distFromCenter = nearest.distXZ;
  kart.onRoad = nearest.distXZ <= trackHalfW + 0.9;
  kart.onIce = nearest.sample.isIce && kart.onRoad && kart.category !== 'hover';
  kart.onMud = nearest.sample.isMud && kart.onRoad && kart.category !== 'hover';

  const rawSteerInput =
    input.steerAnalog !== undefined && Math.abs(input.steerAnalog) > 0.02
      ? Math.max(-1, Math.min(1, input.steerAnalog))
      : (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const steerInput = applySteerCurve(rawSteerInput);

  // Bullet Bill autopilot rocket follows track centerline smoothly at high speed
  if (kart.bulletTimer > 0) {
    const ahead = interpolateTrackSampleAtT(samples, nearest.t + 0.025);
    const desiredHeading = Math.atan2(-(ahead.x - kart.x), -(ahead.z - kart.z));
    const diff = normalizeAngleDiff(desiredHeading - kart.heading);
    kart.heading += diff * Math.min(1, dt * 8.5);
    kart.speed = dampScalar(kart.speed, computeBaseTopSpeedFromStats(kart.stats, engineClass, kart.coins) + 28, 7.5, dt);
    kart.lateralSpeed = 0;
    kart.drifting = false;
    kart.turnHoldTimer = 0;
    kart.spinoutTimer = 0;
    kart.freezeTimer = 0;
    kart.slowMalusTimer = 0;
    kart.y = dampScalar(kart.y, getTrackSurfaceHeight(nearest.sample, nearest.signedLateral, trackHalfW) + 0.55, 14, dt);
    kart.grounded = true;
    kart.invulnTimer = Math.max(kart.invulnTimer, 0.25);
  } else {
    // Recover spinout / freeze / stall
    if (kart.spinoutTimer > 0 || kart.freezeTimer > 0) {
      if (kart.spinoutTimer > 0) {
        kart.spinoutTimer = Math.max(0, kart.spinoutTimer - dt);
        kart.heading += dt * 11.5;
      }
      kart.speed = dampScalar(kart.speed, 0, kart.freezeTimer > 0 ? 3.0 : 4.2, dt);
      kart.drifting = false;
      kart.driftDir = 0;
      kart.driftCharge = 0;
      kart.driftTier = 0;
      kart.turnHoldTimer = 0;
    }

    // Record last safe spot whenever driving cleanly on asphalt
    const nearestRoadY = getTrackSurfaceHeight(nearest.sample, nearest.signedLateral, trackHalfW);
    if (kart.onRoad && kart.grounded && kart.distFromCenter < trackHalfW - 1.2 && kart.y >= nearestRoadY - 0.8) {
      kart.lastSafeX = kart.x;
      kart.lastSafeY = nearestRoadY;
      kart.lastSafeZ = kart.z;
      kart.lastSafeHeading = kart.heading;
      kart.lastSafeT = nearest.t;
    }

    // Steering & Automatic Drift logic (smooth analog curve + forgiving auto corner drift)
    kart.steerAngle = dampScalar(kart.steerAngle, steerInput, Math.abs(steerInput) > 0.05 ? 11.5 : 16.0, dt);
    const baseHandle = computeHandlingFromStats(kart.stats) * trackGrip;

    if (kart.spinoutTimer <= 0 && kart.freezeTimer <= 0 && kart.stallTimer <= 0) {
      // Optional hop/trick jump on keyboard Space/Shift
      if (input.driftJustPressed && kart.category !== 'moto' && kart.grounded && kart.speed > 10.0 && !kart.drifting && !kart.fallen) {
        kart.vy = Math.max(kart.vy, 5.4);
        kart.grounded = false;
        kart.squashY = 1.15;
        events.jumped = true;
      }

      // Automatic drift only engages on firm, sustained turns at high speed so normal steering stays silky smooth
      if (kart.grounded && kart.speed > 20.0 && !kart.drifting && Math.abs(steerInput) > 0.78) {
        kart.turnHoldTimer += dt;
      } else if (Math.abs(steerInput) < 0.55 || !kart.grounded || kart.speed <= 16) {
        kart.turnHoldTimer = 0;
      }

      const wantAutoDrift = kart.turnHoldTimer >= 0.36 && Math.abs(steerInput) > 0.78;
      if (kart.grounded && (input.drift || wantAutoDrift) && kart.speed > 13.0 && !kart.drifting && Math.abs(steerInput) > 0.25) {
        kart.drifting = true;
        kart.driftDir = steerInput > 0 ? 1 : -1;
        kart.driftCharge = 0;
        kart.driftTier = 0;
        events.driftStarted = true;
      }

      if (kart.drifting) {
        const sameTurnHeld = Math.sign(steerInput) === kart.driftDir && Math.abs(steerInput) > 0.22;
        const stillDrifting = kart.speed > 9.0 && kart.grounded && (input.drift || sameTurnHeld);
        if (stillDrifting) {
          const inwardBonus = sameTurnHeld
            ? 0.92 + Math.abs(steerInput) * 0.62
            : Math.abs(steerInput) < 0.2
            ? 0.85
            : 0.45;
          const chargeRate = computeDriftRateFromStats(kart.stats);
          kart.driftCharge += dt * inwardBonus * chargeRate;
          kart.driftTier = getDriftTier(kart.driftCharge);

          const arcMag = 0.64 + 0.68 * Math.max(0.15, Math.abs(kart.steerAngle));
          kart.heading += kart.driftDir * arcMag * baseHandle * 0.72 * dt;
          kart.visualSteer = dampScalar(kart.visualSteer, kart.driftDir * 0.48 + kart.steerAngle * 0.2, 10, dt);
        } else {
          if (kart.driftTier > 0) {
            const boost = getDriftReleaseBoost(kart.driftTier);
            kart.boostTimer = Math.max(kart.boostTimer, boost.duration);
            kart.boostStrength = Math.max(kart.boostStrength, boost.strength);
            events.boosted = true;
            events.boostTier = kart.driftTier;
            if (kart.driftTier === 3) kart.ultraDriftsCount += 1;
          }
          kart.drifting = false;
          kart.driftDir = 0;
          kart.driftCharge = 0;
          kart.driftTier = 0;
          kart.turnHoldTimer = 0;
        }
      } else {
        const speedFactor = Math.min(1, Math.abs(kart.speed) / 14);
        const revSign = kart.speed < -0.5 ? -1 : 1;
        const gripTurn = kart.onIce ? 0.66 : kart.smokeMalusTimer > 0 ? 0.8 : 1.0;
        kart.heading += kart.steerAngle * baseHandle * speedFactor * revSign * gripTurn * dt;
        kart.visualSteer = dampScalar(kart.visualSteer, kart.steerAngle * 0.44, 14, dt);
      }

      // Smart Steering (Aide au braquage): gently guides kart inward near road edges
      if (smartSteering && kart.distFromCenter > trackHalfW * 0.62 && kart.speed > 6 && !kart.fallen) {
        const ahead = interpolateTrackSampleAtT(samples, nearest.t + 0.02);
        const safeHeading = Math.atan2(-(ahead.x - kart.x), -(ahead.z - kart.z));
        const edgeRatio = Math.min(1, (kart.distFromCenter - trackHalfW * 0.62) / (trackHalfW * 0.45));
        const steerDiff = normalizeAngleDiff(safeHeading - kart.heading);
        kart.heading += steerDiff * edgeRatio * 4.4 * dt;
      }

      // Mid-air trick boost with 360 flip animation
      if (!kart.grounded && !kart.trickDoneInAir && input.driftJustPressed && kart.vy > -7) {
        kart.trickDoneInAir = true;
        kart.trickAnimTimer = 0.52;
        kart.boostTimer = Math.max(kart.boostTimer, 1.05);
        kart.boostStrength = Math.max(kart.boostStrength, 11.8);
        events.trick = true;
        events.boosted = true;
        events.boostTier = 1;
      }

      // Top speed & Acceleration incorporating vehicle+character stats, 20-coin cap, star, shrink, mud, malus, boost
      let topSpeed = computeBaseTopSpeedFromStats(kart.stats, engineClass, kart.coins);
      const accel = computeAccelerationFromStats(kart.stats, engineClass);
      const invincible = kart.starTimer > 0;

      if (!invincible && !kart.onRoad && !kart.secretBonusActive && kart.boostTimer <= 0 && kart.grounded) {
        const offroadStatBonus = (kart.stats.offroad - 5) * 0.048;
        const drag = Math.min(0.96, Math.max(0.45, circuit.offroadDrag + offroadStatBonus));
        topSpeed *= kart.category === 'hover' ? 0.96 : drag;
      }
      if (!invincible && kart.onMud && kart.boostTimer <= 0) {
        topSpeed *= Math.min(0.92, 0.56 + kart.stats.offroad * 0.032);
      }
      if (!invincible && kart.slowMalusTimer > 0) {
        topSpeed *= 0.62;
      }
      if (!invincible && kart.shrinkTimer > 0) {
        topSpeed *= 0.72;
      }
      if (!invincible && kart.squishTimer > 0) {
        topSpeed *= 0.66;
      }
      if (!invincible && kart.burnTimer > 0) {
        topSpeed *= 0.48;
      }
      if (invincible) {
        topSpeed += 12.0;
      }
      if (kart.slipstreamCharge > 0.65) {
        topSpeed += 6.2;
      }
      if (kart.boostTimer > 0) {
        kart.boostTimer = Math.max(0, kart.boostTimer - dt);
        topSpeed += kart.boostStrength;
      } else {
        kart.boostStrength = 0;
      }

      const throttleMag =
        input.throttleAnalog !== undefined
          ? Math.max(0, Math.min(1, input.throttleAnalog))
          : input.throttle
          ? 1
          : 0;

      if (input.brake) {
        if (throttleMag > 0.05) {
          // Holding both controls is a controlled stop, never an unintended reverse.
          kart.speed = Math.max(0, kart.speed - accel * 2.15 * dt);
        } else if (kart.speed > 1.0) {
          kart.speed = Math.max(0, kart.speed - accel * 1.8 * dt);
        } else {
          kart.speed = Math.max(-13, kart.speed - accel * 0.68 * dt);
        }
      } else if (throttleMag > 0.05) {
        const effTopSpeed = topSpeed * (0.3 + 0.7 * throttleMag);
        const effAccel =
          (kart.boostTimer > 0 || invincible ? accel * 2.1 : kart.onIce ? accel * 0.78 : accel) *
          (0.42 + 0.58 * throttleMag);
        if (kart.speed < effTopSpeed) {
          kart.speed = Math.min(effTopSpeed, kart.speed + effAccel * dt);
        } else {
          kart.speed = dampScalar(kart.speed, effTopSpeed, 3.2, dt);
        }
      } else {
        // Smooth coasting inertia when releasing the joystick
        kart.speed = dampScalar(kart.speed, 0, kart.onIce ? 0.45 : 0.92, dt);
      }
    } else if (kart.stallTimer > 0) {
      kart.speed = dampScalar(kart.speed, 0, 5.0, dt);
    }
  }

  // Velocity integration
  const fx = -Math.sin(kart.heading);
  const fz = -Math.cos(kart.heading);
  const rx = -fz;
  const rz = fx;
  const driftSlip = 0.075 + (10 - kart.stats.handling) * 0.004;
  const targetLat = kart.drifting ? -kart.driftDir * kart.speed * driftSlip : 0;
  const lateralGripResponse = kart.onIce ? 2.6 : kart.onMud ? 7.2 : kart.drifting ? 8.0 : 12.5;
  kart.lateralSpeed = dampScalar(kart.lateralSpeed, targetLat, lateralGripResponse * (kart.onIce ? 1 : trackGrip), dt);

  kart.x += (fx * kart.speed + rx * kart.lateralSpeed) * dt;
  kart.z += (fz * kart.speed + rz * kart.lateralSpeed) * dt;

  // Guardrail Containment (single source of truth shared with sceneBuilder.ts)
  // Visual guardrail center sits at trackHalfW + OFFROAD_RAIL_OFFSET (9.2m wide off-road shoulder!).
  // Wide vehicles (buggy/quad/bolide) have wheel outer edges ~1.55m from kart center, so clamp at +7.4m!
  let afterNear = findNearestTrackSample(samples, kart.x, kart.z, nearest.index);
  const wallLimit = trackHalfW + GUARDRAIL_WALL_PAD;

  const insideDropZone = isTInZone(afterNear.t, getCircuitDropZones(circuit));
  if (afterNear.distXZ > wallLimit && !insideDropZone) {
    const sign = afterNear.signedLateral >= 0 ? 1 : -1;
    kart.x = afterNear.sample.x + afterNear.sample.rx * sign * wallLimit;
    kart.z = afterNear.sample.z + afterNear.sample.rz * sign * wallLimit;
    // Grounding must use the post-collision position, not the pre-clamp lateral offset.
    afterNear = findNearestTrackSample(samples, kart.x, kart.z, afterNear.index);
    // Slide cleanly along guardrail tangent with a soft inward bounce so karts never stick or clip
    const tangentHeading = computeTrackHeading(afterNear.sample);
    const diff = normalizeAngleDiff(tangentHeading - kart.heading);
    const outwardDot = fx * (afterNear.sample.rx * sign) + fz * (afterNear.sample.rz * sign);
    kart.heading += diff * (outwardDot > 0.25 ? 0.52 : 0.34);
    kart.lateralSpeed = -sign * Math.max(2.6, Math.abs(kart.lateralSpeed) * 0.45);
    if (outwardDot > 0.18 && Math.abs(kart.speed) > 9 && kart.obstacleCooldown <= 0) {
      events.wallHit = Math.min(1, Math.abs(kart.speed) / 36);
      kart.speed *= 0.9;
      kart.obstacleCooldown = 0.26;
    } else if (outwardDot > 0.05) {
      kart.speed *= 0.985;
    }
  }

  // AI anti-stuck safety escalation: if a bot stays wedged at low speed for >3.2s, lift cleanly onto road center
  if (!kart.isHuman && !kart.fallen && kart.spinoutTimer <= 0 && kart.freezeTimer <= 0) {
    const pinnedLow = Math.abs(kart.speed) < 3.6 && (afterNear.distXZ > trackHalfW * 0.85 || input.throttle);
    if (pinnedLow) {
      kart.aiStuckTimer += dt;
      if (kart.aiStuckTimer > 1.05 && kart.aiRecoverTimer <= 0) {
        kart.aiRecoverTimer = 0.85;
        kart.aiRecoverSide = afterNear.signedLateral >= 0 ? 1 : -1;
      }
      if (kart.aiStuckTimer > 3.2) {
        recoverKartToTrack(kart, samples);
        kart.aiStuckTimer = 0;
        kart.aiRecoverTimer = 0;
        events.recovered = true;
      }
    } else if (Math.abs(kart.speed) > 8.5) {
      kart.aiStuckTimer = Math.max(0, kart.aiStuckTimer - dt * 2.2);
    }
  }

  // Vertical elevation, off-road dunes/bumps, jumps, falling & auto-recovery
  const onRoadAfter = afterNear.distXZ <= trackHalfW + 1.0;
  const onDropZone = isTInZone(afterNear.t, getCircuitDropZones(circuit));
  const edgeSide = afterNear.signedLateral >= 0 ? 1 : -1;
  const roadSurfaceY = getTrackSurfaceHeight(afterNear.sample, afterNear.signedLateral, trackHalfW);
  const roadEdgeY = getTrackSurfaceHeight(afterNear.sample, edgeSide * trackHalfW, trackHalfW);
  // A kart that reaches the bridge break below the actual banked deck falls instead of snapping to road.
  if (onDropZone && !kart.fallen && kart.y <= roadSurfaceY + 0.65) {
    kart.fallen = true;
    kart.grounded = false;
    kart.vy = Math.min(0, kart.vy);
    events.fellOffTrack = true;
  }
  const offroadBump = onRoadAfter
    ? 0
    : sampleOffroadHeightOffset(afterNear.distXZ, trackHalfW, afterNear.sample, edgeSide, circuit.biome);
  const groundY = kart.fallen || onDropZone
    ? -8.0 // open bridge deck: fall below the track and let the recovery system take over
    : onRoadAfter
    ? roadSurfaceY
    : roadEdgeY + offroadBump;

  // Jump ramp detection
  if (kart.grounded && kart.speed > 14 && !kart.fallen) {
    for (const rt of circuit.rampTs) {
      const rampSample = sampleTrackAtT(samples, rt);
      if (Math.hypot(kart.x - rampSample.x, kart.z - rampSample.z) < 5.2 && raceTime - kart.lastPadHitTime > 0.7) {
        kart.vy = 11.2 + Math.min(5.5, kart.speed * 0.12);
        kart.grounded = false;
        kart.trickDoneInAir = false;
        // Motorcycle launch from a proper ramp automatically chains a 360° stunt and a trick boost.
        if (kart.category === 'moto') {
          kart.trickDoneInAir = true;
          kart.trickAnimTimer = 0.52;
          kart.boostTimer = Math.max(kart.boostTimer, 1.05);
          kart.boostStrength = Math.max(kart.boostStrength, 11.8);
          events.trick = true;
          events.boosted = true;
          events.boostTier = 1;
        }
        kart.lastPadHitTime = raceTime;
        events.jumped = true;
      }
    }
  }

  if (!kart.grounded) {
    if (kart.vehicleMode === 'glide') {
      // 3-axis glide flight: pitchAnalog (+1 dive = faster, -1 pull up = longer air time)
      const pitchInput = input.pitchAnalog !== undefined
        ? Math.max(-1, Math.min(1, input.pitchAnalog))
        : 0;
      kart.glidePitch = dampScalar(kart.glidePitch, pitchInput * 0.42, 6.0, dt);
      const diveFactor = Math.max(0, pitchInput);
      const climbFactor = Math.max(0, -pitchInput);
      const targetFall = -(kart.glideMinFall + (kart.glideMaxFall - kart.glideMinFall) * (0.28 + diveFactor * 0.72 - climbFactor * 0.24));
      kart.vy = dampScalar(kart.vy, targetFall, 3.2, dt);
      if (diveFactor > 0.1) {
        kart.speed = Math.min(62, kart.speed + diveFactor * 9.5 * dt);
      } else if (climbFactor > 0.1) {
        kart.speed = Math.max(24, kart.speed - climbFactor * 4.0 * dt);
      }
      // Enforce glide altitude cap relative to road deck
      const maxAlt = roadSurfaceY + (kart.glideAltCap || 24);
      if (kart.y > maxAlt) {
        kart.y = maxAlt;
        kart.vy = Math.min(kart.vy, -1.0);
      }
      kart.pitch = dampScalar(kart.pitch, -kart.glidePitch, 8.0, dt);
    } else if (kart.vehicleMode === 'submerged') {
      // Reduced gravity & longer floaty vertical inertia underwater
      kart.vy -= 14.8 * dt;
    } else {
      kart.vy -= 26.5 * dt;
    }
    kart.y += kart.vy * dt;
    if (kart.y <= groundY) {
      if (kart.fallen) {
        recoverKartToTrack(kart, samples, circuit, Math.max(1, kart.lap));
        events.recovered = true;
      } else {
        kart.y = groundY;
        if (kart.vy < -5) {
          kart.squashY = 0.76;
          events.landed = true;
        }
        kart.vy = 0;
        kart.grounded = true;
        kart.trickDoneInAir = false;
        if (kart.vehicleMode === 'glide') {
          kart.vehicleMode = 'standard';
          kart.glidePitch = 0;
          kart.pitch = 0;
        }
      }
    }
  } else {
    // Grounded vehicles follow the exact banked surface; a damped target lag lets the chassis sink into rises.
    kart.y = kart.vehicleMode === 'submerged'
      ? dampScalar(kart.y, groundY, 14, dt)
      : groundY;
    kart.vy = 0;
    if (kart.vehicleMode === 'glide') {
      kart.vehicleMode = 'standard';
      kart.glidePitch = 0;
    }
  }

  // Safety auto-recovery if kart drops too far below track or wanders way off bounds
  if (kart.y < groundY - 5.5 || afterNear.distXZ > trackHalfW + 18) {
    recoverKartToTrack(kart, samples, circuit, Math.max(1, kart.lap));
    events.recovered = true;
  }

  // Track obstacle collisions (barrels, boulders, cones) with tangential deflection & cooldown
  for (const obs of circuit.obstacles) {
    const os = sampleTrackAtT(samples, obs.t);
    const ox = os.x + os.rx * obs.lateralOffset;
    const oz = os.z + os.rz * obs.lateralOffset;
    const radius = obs.kind === 'boulder' ? 2.15 : obs.kind === 'barrel' ? 1.45 : 1.05;
    const minSep = radius + 1.25;
    const dx = kart.x - ox;
    const dz = kart.z - oz;
    const d = Math.hypot(dx, dz);
    const obstacleDeckY = getTrackSurfaceHeight(os, obs.lateralOffset, trackHalfW);
    if (d < minSep && Math.abs(kart.y - obstacleDeckY) < 2.2) {
      if (kart.shieldTimer > 0 || kart.starTimer > 0) {
        // Shield or Star plows right through!
        continue;
      }
      const nx = d > 0.01 ? dx / d : os.rx;
      const nz = d > 0.01 ? dz / d : os.rz;
      // Compute tangential slide around center so dead-center hits never wedge
      const sideSign = dx * os.rx + dz * os.rz >= 0 ? 1 : -1;
      const tx = os.rx * sideSign;
      const tz = os.rz * sideSign;
      kart.x = ox + nx * (minSep + 0.08) + tx * 0.14;
      kart.z = oz + nz * (minSep + 0.08) + tz * 0.14;

      const movingInto = fx * kart.speed * nx + fz * kart.speed * nz < -0.5;
      if (movingInto && kart.obstacleCooldown <= 0) {
        kart.obstacleCooldown = 0.4;
        if (obs.kind === 'cone') {
          kart.speed *= 0.92;
        } else {
          kart.speed *= 0.68;
          events.wallHit = Math.max(events.wallHit, 0.72);
          // Steer subtly around the obstacle along the track tangent
          const tangentHeading = computeTrackHeading(os);
          kart.heading += normalizeAngleDiff(tangentHeading - kart.heading) * 0.25;
          if (obs.kind === 'boulder' && kart.stats.weight < 7 && kart.invulnTimer <= 0) {
            kart.spinoutTimer = Math.max(kart.spinoutTimer, 0.55);
          }
        }
      }
    }
  }

  // Boost pads
  for (const bt of circuit.boostTs) {
    const bp = sampleTrackAtT(samples, bt);
    if (Math.hypot(kart.x - bp.x, kart.z - bp.z) < 4.8 && kart.boostTimer < 0.35 && raceTime - kart.lastPadHitTime > 0.45) {
      kart.boostTimer = 1.55;
      kart.boostStrength = 15.2;
      kart.lastPadHitTime = raceTime;
      events.boosted = true;
      events.boostTier = 2;
    }
  }

  // A steady throttle + held drift/hop button lifts the front wheel of motorcycles.
  const wantsWheelie =
    kart.category === 'moto' &&
    kart.grounded &&
    input.drift &&
    (input.throttle || (input.throttleAnalog ?? 0) > 0.2) &&
    Math.abs(steerInput) < 0.28 &&
    kart.speed > 11 &&
    !kart.fallen;
  kart.wheelieAngle = dampScalar(kart.wheelieAngle, wantsWheelie ? 0.31 : 0, wantsWheelie ? 8.5 : 11, dt);

  // Visual pitch, roll, wheel spin & squash recovery; motorcycles lean, but stay readable.
  const leanMult = kart.category === 'moto' ? 1.8 : 1.0;
  const targetPitch = kart.grounded
    ? afterNear.sample.ty * Math.max(0, Math.min(1, kart.speed / 28)) * 0.7
    : Math.max(-0.4, Math.min(0.45, kart.vy * 0.035));
  const targetRoll = kart.drifting
    ? kart.driftDir * 0.14 * leanMult
    : steerInput * Math.min(1, kart.speed / 28) * 0.09 * leanMult;
  kart.pitch = dampScalar(kart.pitch, targetPitch, 10, dt);
  kart.roll = dampScalar(kart.roll, targetRoll, 10, dt);
  kart.wheelSpin += kart.speed * dt * 2.2;
  kart.squashY = dampScalar(kart.squashY, 1, 14, dt);

  // Require sustained reverse travel on the road; brief heading changes are not enough.
  events.wrongWay = updateWrongWayState(
    kart,
    afterNear.sample,
    raceTime,
    dt,
    afterNear.distXZ <= trackHalfW + 1
  );

  // Checkpoint & Lap progression
  const q = Math.floor(afterNear.t * 4);
  if (q === (kart.checkpoint + 1) % 4) {
    kart.checkpoint = q;
    if (q === 0) {
      events.lapCompleted = completeKartLap(kart, totalLaps, raceTime);
      events.finished = events.lapCompleted && kart.finishedAt !== null;
    }
  }

  const effectiveT = kart.checkpoint === 0 && afterNear.t > 0.85 ? afterNear.t - 1 : afterNear.t;
  kart.progress = (kart.lap - 1) + effectiveT;

  return events;
}

export const OFFROAD_RAIL_OFFSET = 9.2;
export const GUARDRAIL_WALL_PAD = 7.4;

/**
 * Shared procedural dune/bump height offset across the wide (+9.2m) off-road shoulder band
 * so visual terrain undulations and kart wheel height stay cleanly aligned.
 */
export function sampleOffroadHeightOffset(
  distFromCenter: number,
  roadHalfW: number,
  sample: TrackSample,
  side: -1 | 1,
  biome: CircuitDef['biome']
): number {
  const out = distFromCenter - roadHalfW;
  if (out <= 0.6) return 0;
  const tOut = Math.max(0, Math.min(1, (out - 0.6) / (OFFROAD_RAIL_OFFSET - 0.8)));
  const envelope = Math.sin(tOut * Math.PI);
  const amp = biome === 'desert' || biome === 'canyon' || biome === 'beach' ? 0.95 : biome === 'stadium' || biome === 'city' ? 0.18 : 0.62;
  const wave =
    Math.sin(sample.t * Math.PI * 2 * 18 + side * 1.4) * 0.55 +
    Math.sin(sample.t * Math.PI * 2 * 37 - side * 2.1 + tOut * 2.8) * 0.45;
  // Start at exactly road-edge height, then ease into the berm instead of a sudden 14cm drop.
  return -0.14 * Math.sin(tOut * Math.PI * 0.5) + Math.max(-0.22, wave * amp * envelope);
}

export function buildAiControlInput(
  kart: KartPhysicsState,
  samples: TrackSample[],
  engineClass: EngineClass,
  rubberBandOffset: number,
  dt: number,
  circuit?: CircuitDef,
  leaderLap = 1
): ControlInput {
  const cls = ENGINE_CLASSES[engineClass];
  kart.aiLaneTimer -= dt;
  if (kart.aiLaneTimer <= 0) {
    kart.aiLaneTimer = 2.0 + Math.random() * 2.5;
    kart.laneOffset = (Math.random() - 0.5) * 6.8;
  }

  if (kart.aiRecoverTimer > 0) {
    kart.aiRecoverTimer = Math.max(0, kart.aiRecoverTimer - dt);
    const steerInward = kart.aiRecoverSide >= 0 ? 1 : -1;
    return {
      throttle: false,
      brake: true,
      left: steerInward < 0,
      right: steerInward > 0,
      steerAnalog: steerInward * 0.9,
      drift: false,
      useItem: false,
      itemJustPressed: false,
      driftJustPressed: false,
    };
  }

  const near = findNearestTrackSample(samples, kart.x, kart.z, Math.floor(kart.trackT * samples.length));
  const roadHalfWidth = circuit?.roadHalfWidth ?? 11.8;
  const offCenterRatio = near.distXZ / roadHalfWidth;
  const rawLane = offCenterRatio > 0.68 ? 0 : Math.max(-5.8, Math.min(5.8, kart.laneOffset));

  // Shortcuts are deliberate route choices: the AI only commits when their entry condition is met.
  const hasBoost = kart.boostTimer > 0 || kart.starTimer > 0 || kart.bulletTimer > 0 || kart.secretBonusActive;
  let desiredLane = rawLane;
  const shortcut = circuit?.modules?.secretPaths?.find((sp) => {
    const distanceToEntry = ((sp.startT - near.t) % 1 + 1) % 1;
    const currentlyOnPath = near.t >= sp.startT && near.t <= sp.endT;
    return isSecretPathOpen(sp, leaderLap, hasBoost) && (currentlyOnPath || distanceToEntry < 0.052);
  });
  if (shortcut) {
    const sideSign = shortcut.side === 'left' ? -1 : 1;
    desiredLane = sideSign * (roadHalfWidth + shortcut.width * 0.46);
  }

  const speedLookAhead = 0.018 + Math.max(0, Math.min(48, kart.speed)) * 0.00028;
  const lookAhead = Math.max(0.018, Math.min(0.035, speedLookAhead));
  const targetSample = interpolateTrackSampleAtT(samples, near.t + lookAhead);
  const farSample = interpolateTrackSampleAtT(samples, near.t + lookAhead * 2.25);
  const safeLane = circuit
    ? getSafeAiLateralTarget(circuit, targetSample.t, desiredLane, leaderLap)
    : desiredLane;

  const tx = targetSample.x + targetSample.rx * safeLane;
  const tz = targetSample.z + targetSample.rz * safeLane;
  const desiredHeading = Math.atan2(-(tx - kart.x), -(tz - kart.z));
  const diff = normalizeAngleDiff(desiredHeading - kart.heading);

  const cornerAngle = Math.abs(
    normalizeAngleDiff(computeTrackHeading(farSample) - computeTrackHeading(targetSample))
  );
  const cornerDemand = Math.max(0, Math.min(1, (cornerAngle - 0.16) / 0.68));
  const baseTopSpeed = computeBaseTopSpeedFromStats(kart.stats, engineClass, kart.coins);
  // Corner braking is based on vehicle capability only; catch-up pacing belongs to throttle.
  const cornerSpeedLimit = baseTopSpeed * (1 - cornerDemand * 0.24);
  const brake = cornerDemand > 0.24 && kart.speed > cornerSpeedLimit + 1.4;
  const throttle =
    !brake &&
    (rubberBandOffset > -0.25 || kart.speed < 29 * cls.aiSkill);

  const driftThreshold =
    kart.personality === 'drift'
      ? 0.24
      : kart.personality === 'aggressive'
      ? 0.38
      : kart.personality === 'turbo'
      ? 0.34
      : kart.personality === 'opportunist'
      ? 0.5
      : 0.58;
  const driftMinSpeed = kart.personality === 'drift' ? 18 : 22;
  const shouldDrift =
    cornerDemand > driftThreshold &&
    kart.speed > driftMinSpeed &&
    offCenterRatio < 0.9;

  let itemJustPressed = false;
  if (kart.item && kart.itemRouletteTimer <= 0) {
    kart.aiItemDelay -= dt;
    if (kart.aiItemDelay <= 0) {
      itemJustPressed = true;
      kart.aiItemDelay = 1.6 + Math.random() * 2.0;
    }
  }

  const steeringGain = offCenterRatio > 0.72 ? 2.8 : 2.1;
  const steerAnalog = Math.max(-1, Math.min(1, diff * steeringGain));

  return {
    throttle,
    brake,
    left: diff > 0.055,
    right: diff < -0.055,
    steerAnalog,
    drift: shouldDrift,
    useItem: itemJustPressed,
    itemJustPressed,
    driftJustPressed: false,
  };
}

/**
 * Kart-to-kart collision resolver:
 * - Bullet Bill stays on its line and blasts rivals out of the way.
 * - Star/Shield collisions remain dominant and deterministic.
 * - Ordinary contact uses a soft normal impulse and inverse-mass positional separation,
 *   so heavier vehicles are more stable without becoming immovable walls.
 */
function applyLateralSwerve(
  kart: KartPhysicsState,
  dirX: number,
  dirZ: number,
  impulse: number
): void {
  const rx = Math.cos(kart.heading);
  const rz = -Math.sin(kart.heading);
  const dotRight = dirX * rx + dirZ * rz;
  const sideSign = dotRight >= 0 ? 1 : -1;
  // Blend with existing lateralSpeed so rapid grazes smoothly widen the swerve instead of jittering.
  const target = sideSign * Math.max(Math.abs(kart.lateralSpeed), impulse);
  kart.lateralSpeed = Math.abs(dotRight) < 0.25 ? target : kart.lateralSpeed * 0.25 + target * 0.75;
}

function launchByBulletBill(rocket: KartPhysicsState, victim: KartPhysicsState, dx: number, dz: number): void {
  const rfx = -Math.sin(rocket.heading);
  const rfz = -Math.cos(rocket.heading);
  const rrx = -rfz;
  const rrz = rfx;

  const lat = dx * rrx + dz * rrz;
  const sideSign = Math.abs(lat) < 0.05 ? (victim.id % 2 === 0 ? 1 : -1) : lat > 0 ? 1 : -1;
  const clearLat = 4.45;
  const targetLat = sideSign * Math.max(Math.abs(lat) + 1.25, clearLat);
  const deltaLat = targetLat - lat;

  victim.x += rrx * deltaLat;
  victim.z += rrz * deltaLat;
  applyLateralSwerve(victim, rrx * sideSign, rrz * sideSign, 18.5);

  const newlySpun = victim.spinoutTimer <= 0.35;
  victim.shieldTimer = 0;
  victim.spinoutTimer = Math.max(victim.spinoutTimer, 1.35);
  victim.vy = Math.max(victim.vy, 7.2);
  victim.grounded = false;
  victim.squashY = 1.24;
  if (newlySpun) {
    victim.hitsTakenCount += 1;
    rocket.itemsHitCount += 1;
  }
}

function getKartWorldVelocity(kart: KartPhysicsState): { x: number; z: number } {
  const forwardX = -Math.sin(kart.heading);
  const forwardZ = -Math.cos(kart.heading);
  const rightX = Math.cos(kart.heading);
  const rightZ = -Math.sin(kart.heading);
  return {
    x: forwardX * kart.speed + rightX * kart.lateralSpeed,
    z: forwardZ * kart.speed + rightZ * kart.lateralSpeed,
  };
}

function setKartWorldVelocity(kart: KartPhysicsState, x: number, z: number): void {
  const forwardX = -Math.sin(kart.heading);
  const forwardZ = -Math.cos(kart.heading);
  const rightX = Math.cos(kart.heading);
  const rightZ = -Math.sin(kart.heading);
  kart.speed = x * forwardX + z * forwardZ;
  kart.lateralSpeed = x * rightX + z * rightZ;
}

export function resolveKartCollisions(karts: KartPhysicsState[]): { a: number; b: number; strength: number }[] {
  const hits: { a: number; b: number; strength: number }[] = [];
  const normalMinDist = 2.4;
  const bulletMinDist = 3.6;

  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i];
      const b = karts[j];
      const aBullet = a.bulletTimer > 0;
      const bBullet = b.bulletTimer > 0;
      const hasBullet = aBullet || bBullet;

      const maxVert = hasBullet ? 3.2 : 2.4;
      if (Math.abs(a.y - b.y) > maxVert) continue;

      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz);
      const minDist = hasBullet ? bulletMinDist : normalMinDist;
      if (dist >= minDist) continue;

      // Bullet Bill vs another kart: rocket never slows down, never deviates, knocks every rival aside!
      if (aBullet && !bBullet) {
        launchByBulletBill(a, b, dx, dz);
        hits.push({ a: i, b: j, strength: 1.0 });
        continue;
      }
      if (bBullet && !aBullet) {
        launchByBulletBill(b, a, -dx, -dz);
        hits.push({ a: i, b: j, strength: 1.0 });
        continue;
      }
      if (aBullet && bBullet) {
        // Two Bullet Bills pass straight through each other without slowing or spinning.
        continue;
      }

      // Compute clean outward normal even if karts overlap dead-center.
      let nx: number;
      let nz: number;
      if (dist > 0.001) {
        nx = dx / dist;
        nz = dz / dist;
      } else {
        nx = Math.cos(a.heading);
        nz = -Math.sin(a.heading);
      }

      const overlap = minDist - dist;
      const speedDiff = Math.abs(a.speed - b.speed) + 4;
      const collisionBaseStrength = Math.min(1, speedDiff / 24);

      const aInvinc = a.shieldTimer > 0 || a.starTimer > 0;
      const bInvinc = b.shieldTimer > 0 || b.starTimer > 0;

      // Star / Shield kart stays on its line with zero slowdown and pushes only the rival.
      if (aInvinc && !bInvinc) {
        const sep = overlap * 1.15 + 0.4;
        b.x += nx * sep;
        b.z += nz * sep;
        applyLateralSwerve(b, nx, nz, 12.0);
        if (b.spinoutTimer <= 0 && b.invulnTimer <= 0) {
          b.spinoutTimer = 1.05;
          b.hitsTakenCount += 1;
          a.itemsHitCount += 1;
        }
        hits.push({ a: i, b: j, strength: Math.max(collisionBaseStrength, 0.7) });
        continue;
      }
      if (bInvinc && !aInvinc) {
        const sep = overlap * 1.15 + 0.4;
        a.x -= nx * sep;
        a.z -= nz * sep;
        applyLateralSwerve(a, -nx, -nz, 12.0);
        if (a.spinoutTimer <= 0 && a.invulnTimer <= 0) {
          a.spinoutTimer = 1.05;
          a.hitsTakenCount += 1;
          b.itemsHitCount += 1;
        }
        hits.push({ a: i, b: j, strength: Math.max(collisionBaseStrength, 0.7) });
        continue;
      }

      // Rewarding antigravity interaction: kart bump triggers a Spin-Boost turbo instead of punishment!
      if ((a.vehicleMode === 'antigrav' || b.vehicleMode === 'antigrav') && !a.modeLockedByCannon && !b.modeLockedByCannon) {
        if (a.bumperCooldown <= 0 && b.bumperCooldown <= 0) {
          a.boostTimer = Math.max(a.boostTimer, 0.75);
          a.boostStrength = Math.max(a.boostStrength, 11.5);
          b.boostTimer = Math.max(b.boostTimer, 0.75);
          b.boostStrength = Math.max(b.boostStrength, 11.5);
          a.bumperCooldown = 0.45;
          b.bumperCooldown = 0.45;
          a.squashY = 1.15;
          b.squashY = 1.15;
        }
        const halfSep = overlap * 0.56;
        a.x -= nx * halfSep;
        a.z -= nz * halfSep;
        b.x += nx * halfSep;
        b.z += nz * halfSep;
        applyLateralSwerve(a, -nx, -nz, 3.2);
        applyLateralSwerve(b, nx, nz, 3.2);
        hits.push({ a: i, b: j, strength: Math.max(collisionBaseStrength, 0.55) });
        continue;
      }

      // Resolve ordinary contact like a soft, mass-weighted collision.
      // Both karts share the positional correction; the lighter vehicle receives the larger share.
      const massA = Math.max(1, a.stats.weight);
      const massB = Math.max(1, b.stats.weight);
      const invMassA = 1 / massA;
      const invMassB = 1 / massB;
      const invMassSum = invMassA + invMassB;
      // Resolve the full overlap in one pass so touching karts do not retrigger impact VFX every frame.
      const correction = overlap + 0.06;
      a.x -= nx * correction * (invMassA / invMassSum);
      a.z -= nz * correction * (invMassA / invMassSum);
      b.x += nx * correction * (invMassB / invMassSum);
      b.z += nz * correction * (invMassB / invMassSum);

      // Only remove velocity when the karts are actually closing into one another.
      // This avoids the old artificial shove when they are merely travelling side by side.
      const velocityA = getKartWorldVelocity(a);
      const velocityB = getKartWorldVelocity(b);
      const relativeNormalSpeed =
        (velocityB.x - velocityA.x) * nx + (velocityB.z - velocityA.z) * nz;
      let impulse = 0;
      if (relativeNormalSpeed < -0.35) {
        impulse = Math.min(22, (-(1 + 0.18) * relativeNormalSpeed) / invMassSum);
        velocityA.x -= nx * impulse * invMassA;
        velocityA.z -= nz * impulse * invMassA;
        velocityB.x += nx * impulse * invMassB;
        velocityB.z += nz * impulse * invMassB;
        setKartWorldVelocity(a, velocityA.x, velocityA.z);
        setKartWorldVelocity(b, velocityB.x, velocityB.z);

        if (impulse > 14) {
          if (a.invulnTimer <= 0) a.spinoutTimer = Math.max(a.spinoutTimer, 0.24);
          if (b.invulnTimer <= 0) b.spinoutTimer = Math.max(b.spinoutTimer, 0.24);
        }
      }

      const strength = Math.max(
        0.25,
        Math.min(1, Math.max((overlap / minDist) * 0.55, impulse / 23))
      );
      hits.push({ a: i, b: j, strength });
    }
  }
  return hits;
}

/**
 * Re-clamps a kart strictly inside the inner guardrail clearance after pack kart-to-kart pushes.
 * Prevents wide vehicles or pack hits from visually embedding wheels into kerbs/barriers.
 */
export function clampKartInsideGuardrail(
  kart: KartPhysicsState,
  samples: TrackSample[],
  circuit: CircuitDef
): boolean {
  if (kart.fallen || samples.length === 0) return false;
  let near = findNearestTrackSample(samples, kart.x, kart.z, Math.floor(kart.trackT * samples.length));
  const wallLimit = circuit.roadHalfWidth + GUARDRAIL_WALL_PAD;
  const clamped = near.distXZ > wallLimit;

  if (clamped) {
    const sign = near.signedLateral >= 0 ? 1 : -1;
    kart.x = near.sample.x + near.sample.rx * sign * wallLimit;
    kart.z = near.sample.z + near.sample.rz * sign * wallLimit;
    kart.lateralSpeed = -sign * Math.max(2.0, Math.abs(kart.lateralSpeed) * 0.4);
    // Re-sample after positional correction; the old sample belonged to the pre-clamp point.
    near = findNearestTrackSample(samples, kart.x, kart.z, near.index);
  }

  // Collision resolution can move a grounded kart after its vertical physics step.
  // Refresh track-relative state and contact height immediately so the model cannot sink
  // into a banked road or remain suspended over an off-road shoulder for an extra frame.
  kart.trackT = near.t;
  kart.distFromCenter = near.distXZ;
  kart.onRoad = near.distXZ <= circuit.roadHalfWidth + 0.9;
  kart.onIce = near.sample.isIce && kart.onRoad && kart.category !== 'hover';
  kart.onMud = near.sample.isMud && kart.onRoad && kart.category !== 'hover';

  if (
    kart.grounded &&
    kart.vehicleMode !== 'submerged' &&
    kart.vehicleMode !== 'glide' &&
    kart.vehicleMode !== 'cannon'
  ) {
    const edgeSide = near.signedLateral >= 0 ? 1 : -1;
    const onRoadAfter = near.distXZ <= circuit.roadHalfWidth + 1.0;
    const groundY = onRoadAfter
      ? getTrackSurfaceHeight(near.sample, near.signedLateral, circuit.roadHalfWidth)
      : getTrackSurfaceHeight(near.sample, edgeSide * circuit.roadHalfWidth, circuit.roadHalfWidth) +
        sampleOffroadHeightOffset(near.distXZ, circuit.roadHalfWidth, near.sample, edgeSide, circuit.biome);
    kart.y = groundY;
    kart.vy = 0;
  }

  return clamped;
}

export function sortKartsByRank(karts: KartPhysicsState[]): KartPhysicsState[] {
  const sorted = [...karts].sort((a, b) => {
    if (a.finishedAt !== null && b.finishedAt !== null) return a.finishedAt - b.finishedAt;
    if (a.finishedAt !== null) return -1;
    if (b.finishedAt !== null) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((k, idx) => {
    k.rank = idx + 1;
  });
  return sorted;
}

export const BATTLE_ARENA_RADIUS = 56;

/**
 * Free-roaming arcade physics step for Battle Arena mode (Bataille).
 * Bounds karts inside the circular/octagonal stadium with bounce walls, ramps, jump tricks, and status effects.
 */
export function stepKartBattlePhysics(
  kart: KartPhysicsState,
  input: ControlInput,
  engineClass: EngineClass,
  dt: number
): StepEvents {
  const events: StepEvents = {
    boosted: false,
    boostTier: 0,
    jumped: false,
    landed: false,
    trick: false,
    lapCompleted: false,
    finished: false,
    driftStarted: false,
    wrongWay: false,
    wallHit: 0,
    fellOffTrack: false,
    recovered: false,
  };

  if (kart.recoverTimer > 0) kart.recoverTimer = Math.max(0, kart.recoverTimer - dt);
  if (kart.invulnTimer > 0) kart.invulnTimer = Math.max(0, kart.invulnTimer - dt);
  if (kart.magnetTimer > 0) kart.magnetTimer = Math.max(0, kart.magnetTimer - dt);
  if (kart.shieldTimer > 0) kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);
  if (kart.starTimer > 0) kart.starTimer = Math.max(0, kart.starTimer - dt);
  if (kart.bulletTimer > 0) kart.bulletTimer = Math.max(0, kart.bulletTimer - dt);
  if (kart.freezeTimer > 0) kart.freezeTimer = Math.max(0, kart.freezeTimer - dt);
  if (kart.shrinkTimer > 0) kart.shrinkTimer = Math.max(0, kart.shrinkTimer - dt);
  if (kart.trickAnimTimer > 0) kart.trickAnimTimer = Math.max(0, kart.trickAnimTimer - dt);
  if (kart.itemRouletteTimer > 0) kart.itemRouletteTimer = Math.max(0, kart.itemRouletteTimer - dt);
  if (kart.slowMalusTimer > 0) kart.slowMalusTimer = Math.max(0, kart.slowMalusTimer - dt);

  if (kart.freezeTimer <= 0 && kart.shrinkTimer <= 0 && kart.slowMalusTimer <= 0) {
    kart.activeMalusLabel = null;
  }

  if (kart.spinoutTimer > 0 || kart.freezeTimer > 0) {
    if (kart.spinoutTimer > 0) {
      kart.spinoutTimer = Math.max(0, kart.spinoutTimer - dt);
      kart.heading += dt * 11.5;
    }
    kart.speed = dampScalar(kart.speed, 0, 4.0, dt);
    kart.drifting = false;
    kart.turnHoldTimer = 0;
  } else {
    const rawSteerInput =
      input.steerAnalog !== undefined && Math.abs(input.steerAnalog) > 0.02
        ? Math.max(-1, Math.min(1, input.steerAnalog))
        : (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const steerInput = applySteerCurve(rawSteerInput);
    kart.steerAngle = dampScalar(kart.steerAngle, steerInput, Math.abs(steerInput) > 0.05 ? 9.5 : 15.0, dt);
    const baseHandle = computeHandlingFromStats(kart.stats) * 1.1;

    if (input.driftJustPressed && kart.grounded && kart.speed > 8) {
      kart.vy = Math.max(kart.vy, 5.4);
      kart.grounded = false;
      kart.squashY = 1.15;
      events.jumped = true;
    }

    if (kart.grounded && kart.speed > 15 && !kart.drifting && Math.abs(steerInput) > 0.78) {
      kart.turnHoldTimer += dt;
    } else if (Math.abs(steerInput) < 0.55 || !kart.grounded || kart.speed <= 12) {
      kart.turnHoldTimer = 0;
    }

    const wantAutoDrift = kart.turnHoldTimer >= 0.36 && Math.abs(steerInput) > 0.78;
    if (kart.grounded && (input.drift || wantAutoDrift) && kart.speed > 11 && !kart.drifting && Math.abs(steerInput) > 0.25) {
      kart.drifting = true;
      kart.driftDir = steerInput > 0 ? 1 : -1;
      kart.driftCharge = 0;
      kart.driftTier = 0;
      events.driftStarted = true;
    }

    if (kart.drifting) {
      const sameTurnHeld = Math.sign(steerInput) === kart.driftDir && Math.abs(steerInput) > 0.22;
      if (kart.speed > 7 && kart.grounded && (input.drift || sameTurnHeld)) {
        kart.driftCharge += dt * (sameTurnHeld ? 0.95 + Math.abs(steerInput) * 0.6 : 0.85);
        kart.driftTier = getDriftTier(kart.driftCharge);
        kart.heading += kart.driftDir * (0.8 + Math.abs(kart.steerAngle) * 0.56) * baseHandle * 0.68 * dt;
        kart.visualSteer = dampScalar(kart.visualSteer, kart.driftDir * 0.48, 10, dt);
      } else {
        if (kart.driftTier > 0) {
          const b = getDriftReleaseBoost(kart.driftTier);
          kart.boostTimer = Math.max(kart.boostTimer, b.duration);
          kart.boostStrength = Math.max(kart.boostStrength, b.strength);
          events.boosted = true;
          events.boostTier = kart.driftTier;
        }
        kart.drifting = false;
        kart.driftDir = 0;
        kart.driftCharge = 0;
        kart.driftTier = 0;
        kart.turnHoldTimer = 0;
      }
    } else {
      const speedFactor = Math.min(1, Math.abs(kart.speed) / 12);
      const revSign = kart.speed < -0.5 ? -1 : 1;
      kart.heading += kart.steerAngle * baseHandle * speedFactor * revSign * dt;
      kart.visualSteer = dampScalar(kart.visualSteer, kart.steerAngle * 0.42, 13, dt);
    }

    let topSpeed = computeBaseTopSpeedFromStats(kart.stats, engineClass, kart.coins) * 0.9;
    const accel = computeAccelerationFromStats(kart.stats, engineClass) * 1.15;
    if (kart.starTimer > 0) topSpeed += 12;
    if (kart.shrinkTimer > 0) topSpeed *= 0.72;
    if (kart.boostTimer > 0) {
      kart.boostTimer = Math.max(0, kart.boostTimer - dt);
      topSpeed += kart.boostStrength;
    } else {
      kart.boostStrength = 0;
    }

    const throttleMag =
      input.throttleAnalog !== undefined
        ? Math.max(0, Math.min(1, input.throttleAnalog))
        : input.throttle
        ? 1
        : 0;
    if (throttleMag > 0.05) {
      const effTop = topSpeed * (0.3 + 0.7 * throttleMag);
      const effAccel = accel * (0.42 + 0.58 * throttleMag);
      kart.speed = kart.speed < effTop ? Math.min(effTop, kart.speed + effAccel * dt) : dampScalar(kart.speed, effTop, 3.2, dt);
    } else if (input.brake) {
      kart.speed = kart.speed > 1 ? Math.max(0, kart.speed - accel * 1.9 * dt) : Math.max(-14, kart.speed - accel * 0.8 * dt);
    } else {
      kart.speed = dampScalar(kart.speed, 0, 1.1, dt);
    }
  }

  const fx = -Math.sin(kart.heading);
  const fz = -Math.cos(kart.heading);
  kart.x += fx * kart.speed * dt;
  kart.z += fz * kart.speed * dt;

  // Arena circular perimeter bounce
  const r = Math.hypot(kart.x, kart.z);
  const maxR = BATTLE_ARENA_RADIUS - 2.2;
  if (r > maxR) {
    const nx = kart.x / r;
    const nz = kart.z / r;
    kart.x = nx * maxR;
    kart.z = nz * maxR;
    const dot = fx * -nx + fz * -nz;
    if (dot < 0) {
      const rfx = fx - 2 * dot * -nx;
      const rfz = fz - 2 * dot * -nz;
      kart.heading = Math.atan2(-rfx, -rfz);
      kart.speed *= 0.72;
      events.wallHit = 0.6;
    }
  }

  if (!kart.grounded) {
    kart.vy -= 26.5 * dt;
    kart.y += kart.vy * dt;
    if (kart.y <= 0) {
      kart.y = 0;
      if (kart.vy < -5) {
        kart.squashY = 0.78;
        events.landed = true;
      }
      kart.vy = 0;
      kart.grounded = true;
      kart.trickDoneInAir = false;
    }
  } else {
    kart.y = dampScalar(kart.y, 0, 22, dt);
  }

  kart.wheelSpin += kart.speed * dt * 2.2;
  kart.squashY = dampScalar(kart.squashY, 1, 14, dt);
  kart.pitch = dampScalar(kart.pitch, kart.grounded ? 0 : Math.max(-0.38, Math.min(0.42, kart.vy * 0.03)), 10, dt);
  kart.roll = dampScalar(kart.roll, kart.drifting ? kart.driftDir * 0.14 : kart.steerAngle * 0.08, 10, dt);
  return events;
}

export function sortKartsForBattle(karts: KartPhysicsState[], variant: BattleVariant): KartPhysicsState[] {
  const sorted = [...karts].sort((a, b) => {
    if (variant === 'balloon') {
      if (b.battleBalloons !== a.battleBalloons) return b.battleBalloons - a.battleBalloons;
      return b.battleScore - a.battleScore;
    }
    if (variant === 'coins') {
      return b.coins - a.coins;
    }
    if (variant === 'shine') {
      return b.shineHoldSec - a.shineHoldSec;
    }
    return b.battleScore - a.battleScore;
  });
  sorted.forEach((k, idx) => {
    k.rank = idx + 1;
  });
  return sorted;
}
