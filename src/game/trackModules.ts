import { getTrackSurfaceHeight, sampleTrackAtT, type TrackSample } from './trackMath';
import type {
  BumperDef,
  CannonDef,
  CircuitDef,
  ConveyorDef,
  CrusherTrapDef,
  ElasticPadDef,
  GeyserDef,
  GlideLaunchDef,
  KartPhysicsState,
  RollingSphereDef,
  SanctionType,
  SecretPathDef,
  TrackChunkDef,
  TrafficConvoyDef,
  VehicleMode,
  ZoneVolumeDef,
} from './types';

/**
 * Deterministic sanction taxonomy shared across all dynamic obstacles.
 * Every trap selects a sanction from this table instead of applying arbitrary stops.
 */
export interface SanctionSpec {
  type: SanctionType;
  durationSec: number;
  postInvulnSec: number;
  speedCapMult: number;
  verticalPop: number;
  label: string;
}

export const SANCTION_TABLE: Record<SanctionType, SanctionSpec> = {
  bounce: {
    type: 'bounce',
    durationSec: 0.25,
    postInvulnSec: 0.35,
    speedCapMult: 0.92,
    verticalPop: 2.2,
    label: 'REBOND !',
  },
  squish: {
    type: 'squish',
    durationSec: 2.4,
    postInvulnSec: 1.05,
    speedCapMult: 0.66,
    verticalPop: 0,
    label: 'ÉCRASÉ !',
  },
  burn: {
    type: 'burn',
    durationSec: 1.15,
    postInvulnSec: 1.25,
    speedCapMult: 0.48,
    verticalPop: 7.4,
    label: 'BRÛLURE !',
  },
  fall: {
    type: 'fall',
    durationSec: 1.2,
    postInvulnSec: 1.8,
    speedCapMult: 0.0,
    verticalPop: 0,
    label: 'HORS PISTE !',
  },
};

/** Explicit preemption priority for vehicle states (higher wins). */
export const VEHICLE_MODE_PRIORITY: Record<VehicleMode, number> = {
  standard: 0,
  submerged: 1,
  antigrav: 2,
  glide: 3,
  cannon: 4,
};

export function resolveVehicleModePriority(candidates: VehicleMode[]): VehicleMode {
  let best: VehicleMode = 'standard';
  for (const c of candidates) {
    if (VEHICLE_MODE_PRIORITY[c] > VEHICLE_MODE_PRIORITY[best]) {
      best = c;
    }
  }
  return best;
}

export function isTInRange(t: number, startT: number, endT: number): boolean {
  const nt = ((t % 1) + 1) % 1;
  const s = ((startT % 1) + 1) % 1;
  const e = ((endT % 1) + 1) % 1;
  if (s <= e) return nt >= s && nt <= e;
  return nt >= s || nt <= e;
}

export function computeBeatClock(elapsedTrackTime: number, bpm = 120): { beatIndex: number; beatPhase: number; pulse: number } {
  const beatsPerSec = Math.max(0.5, bpm / 60);
  const raw = Math.max(0, elapsedTrackTime) * beatsPerSec;
  const beatIndex = Math.floor(raw);
  const beatPhase = raw - beatIndex;
  // Crisp pulse peaking right on the beat (phase 0)
  const pulse = Math.pow(Math.max(0, 1 - beatPhase * 2.4), 2);
  return { beatIndex, beatPhase, pulse };
}

export type ChunkPhase = 'intact' | 'warning' | 'collapsed';

export function getTrackChunkPhase(chunk: TrackChunkDef, leaderLap: number): ChunkPhase {
  if (leaderLap >= chunk.collapseAtLap) return 'collapsed';
  if (leaderLap >= chunk.warnAtLap) return 'warning';
  return 'intact';
}

export function isPointInChunk(chunk: TrackChunkDef, trackT: number, signedLateral: number, roadHalfWidth: number): boolean {
  if (!isTInRange(trackT, chunk.startT, chunk.endT)) return false;
  const half = roadHalfWidth * 0.42;
  if (chunk.side === 'left') return signedLateral < -half * 0.25 && signedLateral > -roadHalfWidth - 1.2;
  if (chunk.side === 'right') return signedLateral > half * 0.25 && signedLateral < roadHalfWidth + 1.2;
  return Math.abs(signedLateral) <= roadHalfWidth * 0.56;
}

export function isChunkActiveForSafeRecovery(
  circuit: CircuitDef,
  trackT: number,
  signedLateral: number,
  leaderLap: number
): boolean {
  const chunks = circuit.modules?.trackChunks;
  if (!chunks || chunks.length === 0) return true;
  for (const ch of chunks) {
    if (getTrackChunkPhase(ch, leaderLap) === 'collapsed' && isPointInChunk(ch, trackT, signedLateral, circuit.roadHalfWidth)) {
      return false;
    }
  }
  return true;
}

export function getSafeAiLateralTarget(
  circuit: CircuitDef,
  trackT: number,
  desiredLateral: number,
  leaderLap: number
): number {
  const chunks = circuit.modules?.trackChunks;
  if (!chunks || chunks.length === 0) return desiredLateral;
  const hw = circuit.roadHalfWidth;
  for (const ch of chunks) {
    if (getTrackChunkPhase(ch, leaderLap) === 'collapsed' && isTInRange(trackT, ch.startT, ch.endT)) {
      if (ch.side === 'left' && desiredLateral < 0) return Math.max(hw * 0.34, Math.abs(desiredLateral) * 0.72);
      if (ch.side === 'right' && desiredLateral > 0) return -Math.max(hw * 0.34, Math.abs(desiredLateral) * 0.72);
      if (ch.side === 'center' && Math.abs(desiredLateral) < hw * 0.55) {
        return desiredLateral >= 0 ? hw * 0.68 : -hw * 0.68;
      }
    }
  }
  return desiredLateral;
}

export function isSecretPathOpen(secret: SecretPathDef, leaderLap: number, hasBoost: boolean): boolean {
  if (secret.condition === 'open-on-lap') {
    return leaderLap >= (secret.openAtLap ?? 2);
  }
  if (secret.condition === 'boost') {
    return hasBoost;
  }
  return true;
}

export type CrusherPhase = 'idle' | 'slam' | 'hold' | 'rise';

export interface CrusherState {
  phase: CrusherPhase;
  heightNorm: number; // 1 = top idle, 0 = slammed on road
  telegraphAlpha: number; // 0..1 ground warning shadow
  shockwaveActive: boolean;
}

export function evaluateCrusherState(crusher: CrusherTrapDef, elapsedTrackTime: number, bpm = 120): CrusherState {
  const effectivePeriod = crusher.syncToBeat
    ? Math.max(1.8, (60 / Math.max(60, bpm)) * 6)
    : crusher.periodSec;
  const localT = (((elapsedTrackTime + crusher.phaseOffset) % effectivePeriod) + effectivePeriod) % effectivePeriod;
  const slamDur = 0.24;
  const teleStart = Math.max(0.1, effectivePeriod - crusher.telegraphSec - slamDur - crusher.holdSec - crusher.riseSec);
  const teleEnd = teleStart + crusher.telegraphSec;
  const slamEnd = teleEnd + slamDur;
  const holdEnd = slamEnd + crusher.holdSec;
  const riseEnd = Math.min(effectivePeriod, holdEnd + crusher.riseSec);

  if (localT < teleStart) {
    return { phase: 'idle', heightNorm: 1, telegraphAlpha: 0.12, shockwaveActive: false };
  }
  if (localT < teleEnd) {
    const p = (localT - teleStart) / Math.max(0.01, crusher.telegraphSec);
    return { phase: 'idle', heightNorm: 1 - p * 0.08, telegraphAlpha: 0.25 + p * 0.75, shockwaveActive: false };
  }
  if (localT < slamEnd) {
    const p = (localT - teleEnd) / slamDur;
    return { phase: 'slam', heightNorm: Math.max(0, 1 - p * p), telegraphAlpha: 1, shockwaveActive: p > 0.85 };
  }
  if (localT < holdEnd) {
    const p = (localT - slamEnd) / Math.max(0.01, crusher.holdSec);
    return { phase: 'hold', heightNorm: 0, telegraphAlpha: 0.8, shockwaveActive: p < 0.28 };
  }
  if (localT < riseEnd) {
    const p = (localT - holdEnd) / Math.max(0.01, riseEnd - holdEnd);
    return { phase: 'rise', heightNorm: p, telegraphAlpha: 0.15 * (1 - p), shockwaveActive: false };
  }
  return { phase: 'idle', heightNorm: 1, telegraphAlpha: 0.12, shockwaveActive: false };
}

export type GeyserPhase = 'rest' | 'telegraph' | 'active' | 'cooldown';

export interface GeyserState {
  phase: GeyserPhase;
  intensity: number; // 0..1 column height factor
  telegraph: number; // 0..1 pre-eruption bubbling/glow
}

export function evaluateGeyserState(geyser: GeyserDef, elapsedTrackTime: number, bpm = 120): GeyserState {
  const period = geyser.syncToBeat
    ? Math.max(2.0, (60 / Math.max(60, bpm)) * 8)
    : Math.max(1.2, geyser.periodSec);
  const localT = (((elapsedTrackTime + geyser.phaseOffset) % period) + period) % period;
  const teleEnd = geyser.telegraphSec;
  const activeEnd = teleEnd + geyser.activeSec;
  const coolEnd = Math.min(period, activeEnd + geyser.cooldownSec);

  if (localT < teleEnd) {
    const p = localT / Math.max(0.01, geyser.telegraphSec);
    return { phase: 'telegraph', intensity: p * 0.14, telegraph: 0.3 + p * 0.7 };
  }
  if (localT < activeEnd) {
    const p = (localT - teleEnd) / Math.max(0.01, geyser.activeSec);
    const ramp = p < 0.12 ? p / 0.12 : p > 0.88 ? (1 - p) / 0.12 : 1;
    return { phase: 'active', intensity: Math.max(0.2, ramp), telegraph: 1 };
  }
  if (localT < coolEnd) {
    const p = (localT - activeEnd) / Math.max(0.01, coolEnd - activeEnd);
    return { phase: 'cooldown', intensity: Math.max(0, 0.25 * (1 - p)), telegraph: 0.2 * (1 - p) };
  }
  return { phase: 'rest', intensity: 0, telegraph: 0 };
}

export interface WorldEntityPose {
  x: number;
  y: number;
  z: number;
  heading: number;
  t: number;
  lateral: number;
  warningActive?: boolean;
}

export function evaluateTrafficPose(
  convoy: TrafficConvoyDef,
  idx: number,
  elapsedTrackTime: number,
  samples: TrackSample[],
  roadHalfWidth = 0
): WorldEntityPose {
  const dir = convoy.direction ?? 1;
  if (convoy.mode === 'crossing') {
    const ct = convoy.crossT ?? 0.5;
    const span = convoy.crossSpan ?? 18;
    const s = sampleTrackAtT(samples, ct);
    const cycleLen = span * 2.6;
    const raw = (((elapsedTrackTime * convoy.speed + convoy.phaseOffset + (idx / Math.max(1, convoy.count)) * cycleLen) % cycleLen) + cycleLen) % cycleLen;
    const lat = raw - cycleLen * 0.5;
    const x = s.x + s.rx * lat;
    const z = s.z + s.rz * lat;
    const heading = Math.atan2(-s.rx, -s.rz);
    const warningActive = Math.abs(lat) < span * 0.92;
    return { x, y: roadHalfWidth > 0 ? getTrackSurfaceHeight(s, lat, roadHalfWidth) : s.y, z, heading, t: ct, lateral: lat, warningActive };
  }

  const spacing = 1 / Math.max(1, convoy.count);
  const t = (((convoy.phaseOffset + idx * spacing + elapsedTrackTime * convoy.speed * dir) % 1) + 1) % 1;
  const s = sampleTrackAtT(samples, t);
  const lat = convoy.lateralOffset;
  const headingBase = Math.atan2(-s.tx, -s.tz);
  const heading = dir === 1 ? headingBase : headingBase + Math.PI;
  return {
    x: s.x + s.rx * lat,
    y: roadHalfWidth > 0 ? getTrackSurfaceHeight(s, lat, roadHalfWidth) : s.y,
    z: s.z + s.rz * lat,
    heading,
    t,
    lateral: lat,
  };
}

export function evaluateSpherePose(
  sphere: RollingSphereDef,
  elapsedTrackTime: number,
  samples: TrackSample[],
  roadHalfWidth = 0
): WorldEntityPose {
  const s = sampleTrackAtT(samples, sphere.t);
  const u = elapsedTrackTime * sphere.speed * 0.16 + sphere.phaseOffset;
  // Smooth ping-pong for bounce, continuous sawtooth/wave for sweep
  const latNorm = sphere.mode === 'bounce'
    ? Math.sin(u * Math.PI)
    : Math.sin(u * Math.PI * 0.85);
  const lat = latNorm * sphere.lateralSpan;
  return {
    x: s.x + s.rx * lat,
    y: (roadHalfWidth > 0 ? getTrackSurfaceHeight(s, lat, roadHalfWidth) : s.y) + sphere.radius * 0.92,
    z: s.z + s.rz * lat,
    heading: Math.atan2(-s.rx, -s.rz),
    t: sphere.t,
    lateral: lat,
  };
}

export function evaluateBumperPose(
  bumper: BumperDef,
  elapsedTrackTime: number,
  samples: TrackSample[],
  roadHalfWidth = 0
): WorldEntityPose {
  const s = sampleTrackAtT(samples, bumper.t);
  const move = bumper.moveSpan
    ? Math.sin(elapsedTrackTime * (bumper.moveSpeed ?? 1.2) + (bumper.phaseOffset ?? 0)) * bumper.moveSpan
    : 0;
  const lat = bumper.lateralOffset + move;
  return {
    x: s.x + s.rx * lat,
    y: roadHalfWidth > 0 ? getTrackSurfaceHeight(s, lat, roadHalfWidth) : s.y,
    z: s.z + s.rz * lat,
    heading: Math.atan2(-s.tx, -s.tz),
    t: bumper.t,
    lateral: lat,
  };
}

export function findActiveZone(zones: ZoneVolumeDef[] | undefined, trackT: number): ZoneVolumeDef | null {
  if (!zones) return null;
  for (const z of zones) {
    if (isTInRange(trackT, z.startT, z.endT)) return z;
  }
  return null;
}

export function applySanctionToKart(
  kart: KartPhysicsState,
  sanction: SanctionType,
  labelOverride?: string
): boolean {
  // Cannon capture is immune to all external sanctions; Star/Bullet resist non-fall sanctions
  if (kart.vehicleMode === 'cannon') return false;
  if (sanction !== 'fall' && (kart.starTimer > 0 || kart.bulletTimer > 0 || kart.postSanctionInvuln > 0)) {
    return false;
  }
  const spec = SANCTION_TABLE[sanction];
  kart.postSanctionInvuln = Math.max(kart.postSanctionInvuln, spec.postInvulnSec);
  kart.activeMalusLabel = labelOverride ?? spec.label;

  if (sanction === 'squish') {
    kart.squishTimer = Math.max(kart.squishTimer, spec.durationSec);
    kart.squashY = 0.36;
    kart.hitsTakenCount += 1;
    // External crush cancels active glide immediately
    if (kart.vehicleMode === 'glide') kart.vehicleMode = 'standard';
    return true;
  }
  if (sanction === 'burn') {
    kart.burnTimer = Math.max(kart.burnTimer, spec.durationSec);
    kart.spinoutTimer = Math.max(kart.spinoutTimer, 0.95);
    kart.vy = Math.max(kart.vy, spec.verticalPop);
    kart.grounded = false;
    kart.speed *= spec.speedCapMult;
    kart.hitsTakenCount += 1;
    if (kart.vehicleMode === 'glide') kart.vehicleMode = 'standard';
    return true;
  }
  if (sanction === 'bounce') {
    kart.speed *= spec.speedCapMult;
    if (spec.verticalPop > 0) {
      kart.vy = Math.max(kart.vy, spec.verticalPop);
      kart.grounded = false;
    }
    return true;
  }
  return false;
}

export function initCannonLaunch(
  kart: KartPhysicsState,
  cannon: CannonDef,
  samples: TrackSample[],
  roadHalfWidth = 0
): void {
  const endS = sampleTrackAtT(samples, cannon.endT);
  const endX = endS.x + endS.rx * cannon.lateralOffset * 0.25;
  const endDeckY = roadHalfWidth > 0
    ? getTrackSurfaceHeight(endS, cannon.lateralOffset * 0.25, roadHalfWidth)
    : endS.y;
  const endY = endDeckY + (cannon.exitMode === 'glide' ? 6.5 : 0.8);
  const endZ = endS.z + endS.rz * cannon.lateralOffset * 0.25;

  kart.vehicleMode = 'cannon';
  kart.modeLockedByCannon = true;
  kart.cannonId = cannon.id;
  kart.cannonProgress = 0;
  kart.cannonDuration = Math.max(0.8, cannon.durationSec);
  kart.cannonStartX = kart.x;
  kart.cannonStartY = kart.y;
  kart.cannonStartZ = kart.z;
  kart.cannonCtrlX = (kart.x + endX) * 0.5;
  kart.cannonCtrlY = Math.max(kart.y, endY) + cannon.arcHeight;
  kart.cannonCtrlZ = (kart.z + endZ) * 0.5;
  kart.cannonEndX = endX;
  kart.cannonEndY = endY;
  kart.cannonEndZ = endZ;
  kart.cannonEndHeading = Math.atan2(-endS.tx, -endS.tz);
  kart.cannonExitMode = cannon.exitMode;
  kart.cannonExitSpeed = cannon.exitSpeed;
  kart.drifting = false;
  kart.spinoutTimer = 0;
  kart.freezeTimer = 0;
  kart.burnTimer = 0;
  kart.squishTimer = 0;
  kart.grounded = false;
  kart.invulnTimer = Math.max(kart.invulnTimer, cannon.durationSec + 0.6);
}

export function stepCannonFlight(kart: KartPhysicsState, dt: number): { completed: boolean; exitMode: 'standard' | 'glide' } {
  kart.cannonProgress = Math.min(1, kart.cannonProgress + dt / Math.max(0.25, kart.cannonDuration));
  const u = kart.cannonProgress;
  const inv = 1 - u;
  // Quadratic Bézier curve
  kart.x = inv * inv * kart.cannonStartX + 2 * inv * u * kart.cannonCtrlX + u * u * kart.cannonEndX;
  kart.y = inv * inv * kart.cannonStartY + 2 * inv * u * kart.cannonCtrlY + u * u * kart.cannonEndY;
  kart.z = inv * inv * kart.cannonStartZ + 2 * inv * u * kart.cannonCtrlZ + u * u * kart.cannonEndZ;
  // Tangent for heading & pitch
  const tx = 2 * inv * (kart.cannonCtrlX - kart.cannonStartX) + 2 * u * (kart.cannonEndX - kart.cannonCtrlX);
  const ty = 2 * inv * (kart.cannonCtrlY - kart.cannonStartY) + 2 * u * (kart.cannonEndY - kart.cannonCtrlY);
  const tz = 2 * inv * (kart.cannonCtrlZ - kart.cannonStartZ) + 2 * u * (kart.cannonEndZ - kart.cannonCtrlZ);
  kart.heading = Math.atan2(-tx, -tz);
  kart.pitch = Math.max(-0.7, Math.min(0.7, Math.atan2(ty, Math.max(0.1, Math.hypot(tx, tz)))));
  kart.speed = kart.cannonExitSpeed;

  if (u >= 1) {
    kart.modeLockedByCannon = false;
    kart.cannonId = null;
    kart.heading = kart.cannonEndHeading;
    kart.pitch = 0;
    kart.speed = kart.cannonExitSpeed;
    kart.vy = kart.cannonExitMode === 'glide' ? 6.2 : 1.0;
    kart.grounded = kart.cannonExitMode !== 'glide';
    kart.vehicleMode = kart.cannonExitMode;
    if (kart.cannonExitMode === 'glide') {
      kart.glideBaseLift = 4.6;
      kart.glideMinFall = 1.6;
      kart.glideMaxFall = 9.5;
      kart.glidePitchSens = 1.9;
      kart.glideAltCap = 24;
      kart.glideStartT = kart.trackT;
      kart.glidePitch = 0;
    }
    return { completed: true, exitMode: kart.cannonExitMode };
  }
  return { completed: false, exitMode: kart.cannonExitMode };
}

export function initGlideLaunch(kart: KartPhysicsState, launch: GlideLaunchDef): void {
  kart.vehicleMode = 'glide';
  kart.grounded = false;
  kart.vy = Math.max(kart.vy, launch.baseLift + 6.5);
  kart.speed = Math.max(kart.speed, launch.forwardBoost);
  kart.glideBaseLift = launch.baseLift;
  kart.glideMinFall = launch.minFallSpeed;
  kart.glideMaxFall = launch.maxFallSpeed;
  kart.glidePitchSens = launch.pitchSens;
  kart.glideAltCap = launch.altitudeCap;
  kart.glideStartT = launch.t;
  kart.glidePitch = -0.14;
  kart.drifting = false;
}

export interface ModuleStepEvents {
  enteredMode?: VehicleMode;
  bumperHit?: number;
  spinBoost?: boolean;
  elasticBounce?: boolean;
  cannonLaunch?: boolean;
  glideLaunch?: boolean;
  sanctionApplied?: SanctionType;
  tilePulse?: boolean;
  secretBonus?: boolean;
}

/**
 * Evaluates all modular track primitives overlaid onto the base spline physics for a single kart.
 * Keeps rolling physics intact while layering zones, traps, conveyors, pads, cannons, chunks, and secrets.
 */
export function applyTrackModulesToKart(
  kart: KartPhysicsState,
  circuit: CircuitDef,
  samples: TrackSample[],
  elapsedTrackTime: number,
  leaderLap: number,
  dt: number
): ModuleStepEvents {
  const events: ModuleStepEvents = {};
  const modules = circuit.modules;
  if (!modules || samples.length === 0) {
    if (!kart.modeLockedByCannon && kart.vehicleMode !== 'glide') {
      kart.vehicleMode = 'standard';
    }
    return events;
  }

  const bpm = circuit.beatBpm ?? 120;
  const near = sampleTrackAtT(samples, kart.trackT);
  const signedLateral = (kart.x - near.x) * near.rx + (kart.z - near.z) * near.rz;
  const kartSurfaceY = getTrackSurfaceHeight(near, signedLateral, circuit.roadHalfWidth);
  const prevMode = kart.vehicleMode;

  // Decrement local module timers
  if (kart.squishTimer > 0) kart.squishTimer = Math.max(0, kart.squishTimer - dt);
  if (kart.burnTimer > 0) kart.burnTimer = Math.max(0, kart.burnTimer - dt);
  if (kart.bumperCooldown > 0) kart.bumperCooldown = Math.max(0, kart.bumperCooldown - dt);
  if (kart.postSanctionInvuln > 0) kart.postSanctionInvuln = Math.max(0, kart.postSanctionInvuln - dt);
  if (kart.padCooldown > 0) kart.padCooldown = Math.max(0, kart.padCooldown - dt);
  if (kart.squishTimer <= 0 && kart.burnTimer <= 0 && kart.freezeTimer <= 0 && kart.slowMalusTimer <= 0) {
    kart.activeMalusLabel = null;
  }

  // If kart is locked in cannon flight, skip all other traps & zones
  if (kart.modeLockedByCannon) {
    return events;
  }

  // 1. Resolve vehicle mode priority hierarchy: cannon > glide > antigrav > submerged > standard
  const waterZone = findActiveZone(modules.waterZones, kart.trackT);
  const antigravZone = findActiveZone(modules.antigravZones, kart.trackT);
  const modeCandidates: VehicleMode[] = ['standard'];
  if (waterZone) modeCandidates.push('submerged');
  if (antigravZone) modeCandidates.push('antigrav');
  if (kart.vehicleMode === 'glide' && !kart.grounded) modeCandidates.push('glide');
  kart.vehicleMode = resolveVehicleModePriority(modeCandidates);
  if (kart.vehicleMode !== prevMode) {
    events.enteredMode = kart.vehicleMode;
  }

  // Smooth antigrav visual bank
  const targetBank = antigravZone ? antigravZone.bankAngle ?? 0.28 : 0;
  kart.antigravBank += (targetBank - kart.antigravBank) * Math.min(1, dt * 4.5);

  // Subtle submerged drag / speed ceiling
  if (waterZone && kart.vehicleMode === 'submerged') {
    const cap = waterZone.speedCapMult ?? 0.92;
    const drag = waterZone.dragFactor ?? 0.08;
    if (kart.boostTimer <= 0 && kart.starTimer <= 0 && kart.bulletTimer <= 0 && kart.speed > 40 * cap) {
      kart.speed *= 1 - drag * dt * 2.2;
    }
  }

  // Glide wind currents from active zones
  if (kart.vehicleMode === 'glide') {
    const activeWind = antigravZone ?? waterZone;
    const glideDef = modules.glideLaunches?.find((g) => Math.abs(g.t - kart.glideStartT) < 0.01);
    const windUp = glideDef?.windUp ?? activeWind?.windUp ?? 0;
    const windLat = glideDef?.windLateral ?? activeWind?.windLateral ?? 0;
    if (windUp !== 0) {
      kart.vy += windUp * dt;
    }
    if (windLat !== 0) {
      kart.x += near.rx * windLat * dt;
      kart.z += near.rz * windLat * dt;
    }
  }

  // 2. Check cannons (capture zone)
  if (modules.cannons) {
    for (const c of modules.cannons) {
      const cs = sampleTrackAtT(samples, c.startT);
      const cx = cs.x + cs.rx * c.lateralOffset;
      const cz = cs.z + cs.rz * c.lateralOffset;
      const cannonSurfaceY = getTrackSurfaceHeight(cs, c.lateralOffset, circuit.roadHalfWidth);
      if (Math.hypot(kart.x - cx, kart.z - cz) < c.radius && Math.abs(kart.y - cannonSurfaceY) < 3.4) {
        initCannonLaunch(kart, c, samples, circuit.roadHalfWidth);
        events.cannonLaunch = true;
        return events;
      }
    }
  }

  // 3. Check glide launch ramps
  if (modules.glideLaunches && kart.vehicleMode !== 'glide' && kart.padCooldown <= 0) {
    for (const gl of modules.glideLaunches) {
      const gs = sampleTrackAtT(samples, gl.t);
      const gx = gs.x + gs.rx * gl.lateralOffset;
      const gz = gs.z + gs.rz * gl.lateralOffset;
      const glideSurfaceY = getTrackSurfaceHeight(gs, gl.lateralOffset, circuit.roadHalfWidth);
      if (Math.hypot(kart.x - gx, kart.z - gz) < gl.width * 0.65 && Math.abs(kart.y - glideSurfaceY) < 2.8) {
        initGlideLaunch(kart, gl);
        kart.padCooldown = 0.6;
        events.glideLaunch = true;
        events.enteredMode = 'glide';
        break;
      }
    }
  }

  // 4. Elastic / rigid jump pads
  if (modules.elasticPads && kart.padCooldown <= 0) {
    for (const pad of modules.elasticPads) {
      const ps = sampleTrackAtT(samples, pad.t);
      const px = ps.x + ps.rx * pad.lateralOffset;
      const pz = ps.z + ps.rz * pad.lateralOffset;
      const padSurfaceY = getTrackSurfaceHeight(ps, pad.lateralOffset, circuit.roadHalfWidth);
      if (Math.hypot(kart.x - px, kart.z - pz) < pad.radius && Math.abs(kart.y - padSurfaceY) < 2.6) {
        if (pad.kind === 'elastic') {
          kart.vy = Math.max(kart.vy, pad.impulseY);
          kart.speed = Math.max(kart.speed, pad.impulseForward);
          kart.grounded = false;
          kart.squashY = 1.24;
          kart.padCooldown = 0.42;
          events.elasticBounce = true;
        }
        break;
      }
    }
  }

  // 5. Conveyors / crosswind belts (additive motor-independent velocity)
  if (modules.conveyors) {
    for (const cv of modules.conveyors) {
      if (
        isTInRange(kart.trackT, cv.startT, cv.endT) &&
        signedLateral >= cv.minLateral &&
        signedLateral <= cv.maxLateral &&
        Math.abs(kart.y - kartSurfaceY) < 2.6
      ) {
        kart.x += (near.tx * cv.forwardVel + near.rx * cv.lateralVel) * dt;
        kart.z += (near.tz * cv.forwardVel + near.rz * cv.lateralVel) * dt;
        if (cv.forwardVel > 0) {
          kart.speed = Math.max(kart.speed, Math.min(62, kart.speed + cv.forwardVel * dt * 0.45));
        }
      }
    }
  }

  // 6. Reactive rhythm tiles synced to beatClock
  if (modules.reactiveTiles) {
    const beat = computeBeatClock(elapsedTrackTime, bpm);
    for (const rt of modules.reactiveTiles) {
      if (isTInRange(kart.trackT, rt.startT, rt.endT) && kart.grounded && Math.abs(signedLateral) < circuit.roadHalfWidth) {
        if (beat.pulse > 0.85 && kart.padCooldown <= 0) {
          kart.vy = Math.max(kart.vy, rt.bounceAmp);
          kart.grounded = false;
          kart.squashY = 1.12;
          kart.padCooldown = 0.36;
          events.tilePulse = true;
        }
      }
    }
  }

  // 7. Track chunk degradation (collapsing slab drops kart into recovery)
  if (modules.trackChunks && !kart.fallen && kart.vehicleMode !== 'glide') {
    for (const ch of modules.trackChunks) {
      if (
        getTrackChunkPhase(ch, leaderLap) === 'collapsed' &&
        isPointInChunk(ch, kart.trackT, signedLateral, circuit.roadHalfWidth) &&
        kart.y <= kartSurfaceY + 1.2
      ) {
        kart.vy = -8.5;
        kart.grounded = false;
        kart.fallen = true;
        kart.recoverTimer = 1.15;
        kart.activeMalusLabel = SANCTION_TABLE.fall.label;
        events.sanctionApplied = 'fall';
        return events;
      }
    }
  }

  // 8. Secret paths (speed/shortcut boost feedback)
  const wasOnSecretPath = kart.secretBonusActive;
  kart.secretBonusActive = false;
  if (modules.secretPaths) {
    const hasBoost = kart.boostTimer > 0 || kart.starTimer > 0 || kart.bulletTimer > 0;
    for (const sp of modules.secretPaths) {
      const sideMatch = sp.side === 'left'
        ? signedLateral < -circuit.roadHalfWidth + 1.2 && signedLateral > -circuit.roadHalfWidth - sp.width
        : signedLateral > circuit.roadHalfWidth - 1.2 && signedLateral < circuit.roadHalfWidth + sp.width;
      if (isTInRange(kart.trackT, sp.startT, sp.endT) && sideMatch) {
        // A boost opens the gate; once inside, the shortcut remains valid until its exit.
        const enteredWithBoost = wasOnSecretPath && isTInRange(kart.trackT, sp.startT, sp.endT);
        if (isSecretPathOpen(sp, leaderLap, hasBoost) || enteredWithBoost) {
          kart.secretBonusActive = true;
          // Negate offroad drag inside an open secret shortcut.
          kart.onRoad = true;
          kart.speed = Math.max(kart.speed, Math.min(58, kart.speed + 8.5 * dt));
          events.secretBonus = true;
        }
      }
    }
  }

  // 9. Dynamic Obstacles — Bumpers (radial restitution OR antigrav Spin-Boost!)
  if (modules.bumpers && kart.bumperCooldown <= 0) {
    for (const b of modules.bumpers) {
      const pose = evaluateBumperPose(b, elapsedTrackTime, samples, circuit.roadHalfWidth);
      const dx = kart.x - pose.x;
      const dz = kart.z - pose.z;
      const dist = Math.hypot(dx, dz);
      const hitR = b.radius + 1.15;
      if (dist < hitR && Math.abs(kart.y - pose.y) < 2.6) {
        const nx = dist > 0.01 ? dx / dist : near.rx;
        const nz = dist > 0.01 ? dz / dist : near.rz;
        kart.x = pose.x + nx * (hitR + 0.35);
        kart.z = pose.z + nz * (hitR + 0.35);
        kart.bumperCooldown = 0.32;

        if (kart.vehicleMode === 'antigrav' && b.antigravSpinBoost) {
          // Inverted antigravity interaction: bumping a spin-pillar grants a Turbo boost!
          kart.boostTimer = Math.max(kart.boostTimer, 0.85);
          kart.boostStrength = Math.max(kart.boostStrength, 13.5);
          kart.squashY = 1.18;
          events.spinBoost = true;
        } else {
          const rest = Math.max(1.1, b.restitution);
          kart.lateralSpeed = (nx * Math.cos(kart.heading) - nz * Math.sin(kart.heading)) * 12 * rest;
          kart.vy = Math.max(kart.vy, 2.2);
          kart.grounded = false;
          applySanctionToKart(kart, 'bounce', 'BUMPER !');
          events.bumperHit = 0.8;
        }
        break;
      }
    }
  }

  // 10. Dynamic Obstacles — Geysers (bi-mode: propulsive updraft OR punitive burn!)
  if (modules.geysers) {
    for (const g of modules.geysers) {
      const state = evaluateGeyserState(g, elapsedTrackTime, bpm);
      if (state.phase !== 'active') continue;
      const gs = sampleTrackAtT(samples, g.t);
      const gx = gs.x + gs.rx * g.lateralOffset;
      const gz = gs.z + gs.rz * g.lateralOffset;
      const geyserSurfaceY = getTrackSurfaceHeight(gs, g.lateralOffset, circuit.roadHalfWidth);
      if (Math.hypot(kart.x - gx, kart.z - gz) < g.radius + 1.0 && Math.abs(kart.y - geyserSurfaceY) < 10.0) {
        if (g.profile === 'propulsive') {
          kart.vy = Math.max(kart.vy, g.liftStrength * state.intensity);
          kart.grounded = false;
          if (kart.vehicleMode === 'glide') {
            kart.vy = Math.max(kart.vy, g.liftStrength * 1.15);
          }
          events.elasticBounce = true;
        } else {
          if (applySanctionToKart(kart, 'burn', 'VAPEUR BRÛLANTE !')) {
            events.sanctionApplied = 'burn';
          }
        }
      }
    }
  }

  // 11. Dynamic Obstacles — Vertical Crushers (4-state slam -> squish or bounce)
  if (modules.crushers) {
    for (const cr of modules.crushers) {
      const state = evaluateCrusherState(cr, elapsedTrackTime, bpm);
      if (state.phase !== 'slam' && state.phase !== 'hold') continue;
      const cs = sampleTrackAtT(samples, cr.t);
      const cx = cs.x + cs.rx * cr.lateralOffset;
      const cz = cs.z + cs.rz * cr.lateralOffset;
      const dist = Math.hypot(kart.x - cx, kart.z - cz);
      const hitR = state.shockwaveActive && cr.shockwaveRadius ? cr.shockwaveRadius : cr.radius + 0.9;
      const crusherSurfaceY = getTrackSurfaceHeight(cs, cr.lateralOffset, circuit.roadHalfWidth);
      if (dist < hitR && Math.abs(kart.y - crusherSurfaceY) < 3.6 && state.heightNorm < 0.35) {
        if (applySanctionToKart(kart, cr.sanction)) {
          events.sanctionApplied = cr.sanction;
        }
      }
    }
  }

  // 12. Dynamic Obstacles — Rolling Spheres
  if (modules.spheres) {
    for (const sp of modules.spheres) {
      const pose = evaluateSpherePose(sp, elapsedTrackTime, samples, circuit.roadHalfWidth);
      const dx = kart.x - pose.x;
      const dz = kart.z - pose.z;
      const dist = Math.hypot(dx, dz);
      if (dist < sp.radius + 1.15 && Math.abs(kart.y - pose.y) < sp.radius + 1.6) {
        const nx = dist > 0.01 ? dx / dist : near.rx;
        const nz = dist > 0.01 ? dz / dist : near.rz;
        kart.x += nx * (sp.radius + 1.4 - dist);
        kart.z += nz * (sp.radius + 1.4 - dist);
        if (applySanctionToKart(kart, 'bounce', 'CHOC !')) {
          kart.lateralSpeed = (nx * Math.cos(kart.heading) - nz * Math.sin(kart.heading)) * sp.knockback;
          events.sanctionApplied = 'bounce';
        }
      }
    }
  }

  // 13. Dynamic Obstacles — Spline & Crossing Traffic Convoys (solid OR mobile ramp!)
  if (modules.traffic) {
    for (const convoy of modules.traffic) {
      for (let idx = 0; idx < convoy.count; idx++) {
        const pose = evaluateTrafficPose(convoy, idx, elapsedTrackTime, samples, circuit.roadHalfWidth);
        const dx = kart.x - pose.x;
        const dz = kart.z - pose.z;
        const dist = Math.hypot(dx, dz);
        const hitR = convoy.mode === 'crossing' ? 3.2 : 2.8;
        if (dist < hitR && Math.abs(kart.y - pose.y) < 3.0) {
          if (convoy.hasRampCollider) {
            // Mobile carrier ramp launches kart cleanly over the convoy!
            if (kart.padCooldown <= 0) {
              kart.vy = Math.max(kart.vy, 10.8);
              kart.speed = Math.max(kart.speed, 38);
              kart.grounded = false;
              kart.boostTimer = Math.max(kart.boostTimer, 0.55);
              kart.boostStrength = Math.max(kart.boostStrength, 10.0);
              kart.padCooldown = 0.48;
              events.elasticBounce = true;
            }
          } else {
            const nx = dist > 0.01 ? dx / dist : near.rx;
            const nz = dist > 0.01 ? dz / dist : near.rz;
            kart.x = pose.x + nx * (hitR + 0.55);
            kart.z = pose.z + nz * (hitR + 0.55);
            if (applySanctionToKart(kart, 'bounce', 'TRAFIC !')) {
              kart.lateralSpeed = (nx * Math.cos(kart.heading) - nz * Math.sin(kart.heading)) * 12.5;
              events.sanctionApplied = 'bounce';
            }
          }
          break;
        }
      }
    }
  }

  return events;
}

export function getVehicleModeHudLabel(mode: VehicleMode | undefined): string | null {
  switch (mode) {
    case 'submerged':
      return 'IMMERSION';
    case 'glide':
      return 'VOL PLANÉ';
    case 'antigrav':
      return 'ANTIGRAV';
    case 'cannon':
      return 'CANON !';
    default:
      return null;
  }
}
