import { getCharacterById, getKartById } from './catalog';
import type { CircuitDef, DeviceSeat, MinimapPoint, MultiDeviceConfig, StatBlock } from './types';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TrackSample {
  t: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  rx: number;
  rz: number;
  bank: number;
  isIce: boolean;
  isMud: boolean;
}

function catmullRom1D(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export function evaluateCircuitPoint(controlPoints: [number, number, number][], u: number): Vec3 {
  const n = controlPoints.length;
  const wrapped = ((u % 1) + 1) % 1;
  const scaled = wrapped * n;
  const i1 = Math.floor(scaled) % n;
  const localT = scaled - Math.floor(scaled);
  const i0 = (i1 - 1 + n) % n;
  const i2 = (i1 + 1) % n;
  const i3 = (i1 + 2) % n;
  const p0 = controlPoints[i0];
  const p1 = controlPoints[i1];
  const p2 = controlPoints[i2];
  const p3 = controlPoints[i3];
  return {
    x: catmullRom1D(p0[0], p1[0], p2[0], p3[0], localT),
    y: catmullRom1D(p0[1], p1[1], p2[1], p3[1], localT),
    z: catmullRom1D(p0[2], p1[2], p2[2], p3[2], localT),
  };
}

export function isTInZone(t: number, zones?: [number, number][]): boolean {
  if (!zones || zones.length === 0) return false;
  const w = ((t % 1) + 1) % 1;
  return zones.some(([a, b]) => (a <= b ? w >= a && w <= b : w >= a || w <= b));
}

export function buildTrackSamples(circuit: CircuitDef, count = 520, mirror = false): TrackSample[] {
  const pts: [number, number, number][] = mirror
    ? circuit.controlPoints.map(([x, y, z]) => [-x, y, z] as [number, number, number])
    : circuit.controlPoints;
  const rawPts: Vec3[] = [];
  for (let i = 0; i < count; i++) {
    rawPts.push(evaluateCircuitPoint(pts, i / count));
  }

  const samples: TrackSample[] = [];
  for (let i = 0; i < count; i++) {
    const prev = rawPts[(i - 1 + count) % count];
    const curr = rawPts[i];
    const next = rawPts[(i + 1) % count];

    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    const tx = dx / len;
    const ty = dy / len;
    const tz = dz / len;

    const hLen = Math.hypot(tx, tz) || 1;
    const rx = -tz / hLen;
    const rz = tx / hLen;

    const ax = curr.x - prev.x;
    const az = curr.z - prev.z;
    const bx = next.x - curr.x;
    const bz = next.z - curr.z;
    const cross = ax * bz - az * bx;
    const dot = Math.max(0.001, Math.hypot(ax, az) * Math.hypot(bx, bz));
    const bank = Math.max(-0.14, Math.min(0.14, (cross / dot) * 1.1));

    const t = i / count;
    samples.push({
      t,
      x: curr.x,
      y: curr.y,
      z: curr.z,
      tx,
      ty,
      tz,
      rx,
      rz,
      bank,
      isIce: isTInZone(t, circuit.iceZones),
      isMud: isTInZone(t, circuit.mudZones),
    });
  }

  return samples;
}

export interface NearestTrackResult {
  sample: TrackSample;
  index: number;
  t: number;
  distXZ: number;
  signedLateral: number;
}

export function findNearestTrackSample(
  samples: TrackSample[],
  x: number,
  z: number,
  hintIndex?: number
): NearestTrackResult {
  const n = samples.length;
  let bestI = 0;
  let bestDistSq = Infinity;

  if (hintIndex !== undefined && hintIndex >= 0 && hintIndex < n) {
    const win = 38;
    for (let o = -win; o <= win; o++) {
      const idx = (hintIndex + o + n) % n;
      const s = samples[idx];
      const d = (x - s.x) ** 2 + (z - s.z) ** 2;
      if (d < bestDistSq) {
        bestDistSq = d;
        bestI = idx;
      }
    }
    if (bestDistSq > 55 * 55) {
      for (let i = 0; i < n; i++) {
        const s = samples[i];
        const d = (x - s.x) ** 2 + (z - s.z) ** 2;
        if (d < bestDistSq) {
          bestDistSq = d;
          bestI = i;
        }
      }
    }
  } else {
    for (let i = 0; i < n; i++) {
      const s = samples[i];
      const d = (x - s.x) ** 2 + (z - s.z) ** 2;
      if (d < bestDistSq) {
        bestDistSq = d;
        bestI = i;
      }
    }
  }

  const sample = samples[bestI];
  const vx = x - sample.x;
  const vz = z - sample.z;
  const signedLateral = vx * sample.rx + vz * sample.rz;

  return {
    sample,
    index: bestI,
    t: sample.t,
    distXZ: Math.sqrt(bestDistSq),
    signedLateral,
  };
}

export function computeTrackHeading(sample: TrackSample): number {
  return Math.atan2(-sample.tx, -sample.tz);
}

export function normalizeAngleDiff(angle: number): number {
  let diff = angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function computeMinimapPoints(samples: TrackSample[]): {
  points: MinimapPoint[];
  toMap: (x: number, z: number) => MinimapPoint;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const s of samples) {
    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.z < minZ) minZ = s.z;
    if (s.z > maxZ) maxZ = s.z;
  }
  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);
  const span = Math.max(spanX, spanZ);
  const padX = (span - spanX) * 0.5;
  const padZ = (span - spanZ) * 0.5;

  const toMap = (x: number, z: number): MinimapPoint => ({
    x: 10 + ((x - minX + padX) / span) * 80,
    y: 10 + ((z - minZ + padZ) / span) * 80,
  });

  const step = Math.max(1, Math.floor(samples.length / 96));
  const points: MinimapPoint[] = [];
  for (let i = 0; i < samples.length; i += step) {
    points.push(toMap(samples[i].x, samples[i].z));
  }
  return { points, toMap };
}

export function sampleTrackAtT(samples: TrackSample[], t: number): TrackSample {
  const n = samples.length;
  const w = ((t % 1) + 1) % 1;
  const idx = Math.floor(w * n) % n;
  return samples[idx];
}

export function calculateTrackDistance(samples: TrackSample[]): number {
  let total = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    total += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  return total;
}

export function computeCombinedStats(kartId: string, characterId: string): StatBlock {
  const v = getKartById(kartId).stats;
  const m = getCharacterById(characterId).modifiers;
  const clamp = (n: number) => Math.max(1, Math.min(12, Math.round(n)));
  return {
    topSpeed: clamp(v.topSpeed + (m.topSpeed ?? 0)),
    accel: clamp(v.accel + (m.accel ?? 0)),
    handling: clamp(v.handling + (m.handling ?? 0)),
    drift: clamp(v.drift + (m.drift ?? 0)),
    weight: clamp(v.weight + (m.weight ?? 0)),
    offroad: clamp(v.offroad + (m.offroad ?? 0)),
  };
}

/**
 * Pure multi-device seat allocator.
 * Example: 4 players on 3 devices -> Device 0: [0], Device 1: [1, 2] (split!), Device 2: [3].
 * Players can toggle WHICH device(s) should split!
 */
export function allocateDevices(
  totalPlayers: number,
  totalDevices: number,
  preferredSplitIndices: number[] = []
): DeviceSeat[] {
  const players = Math.max(1, Math.min(6, totalPlayers));
  const devices = Math.max(1, Math.min(players, totalDevices));
  const extraPlayers = players - devices;

  // Start each device with 1 player
  const counts = Array(devices).fill(1);
  if (extraPlayers > 0) {
    // Prioritize explicitly chosen split devices (e.g. player picked Device 2 to split!)
    const orderedTargets: number[] = [];
    for (const idx of preferredSplitIndices) {
      if (idx >= 0 && idx < devices && !orderedTargets.includes(idx)) {
        orderedTargets.push(idx);
      }
    }
    // Fill remaining from the end or start so split seats stay grouped
    for (let i = devices - 1; i >= 0; i--) {
      if (!orderedTargets.includes(i)) orderedTargets.push(i);
    }

    let left = extraPlayers;
    let ptr = 0;
    while (left > 0) {
      const target = orderedTargets[ptr % orderedTargets.length];
      if (counts[target] < 4) {
        counts[target] += 1;
        left -= 1;
      }
      ptr += 1;
      if (ptr > 30) break;
    }
  }

  let cursor = 0;
  return counts.map((c, deviceIndex) => {
    const playerSlots: number[] = [];
    for (let k = 0; k < c; k++) {
      playerSlots.push(cursor++);
    }
    return {
      deviceIndex,
      split: c > 1,
      playerSlots,
    };
  });
}

export function createDefaultMultiDeviceConfig(
  totalPlayers = 1,
  totalDevices = 1,
  preferredSplits: number[] = []
): MultiDeviceConfig {
  const clampedDevices = Math.max(1, Math.min(totalPlayers, totalDevices));
  const devices = allocateDevices(totalPlayers, clampedDevices, preferredSplits);
  const splitDeviceIndices = devices.filter((d) => d.split).map((d) => d.deviceIndex);
  return {
    totalPlayers,
    totalDevices: clampedDevices,
    splitDeviceIndices,
    myDeviceIndex: 0,
    roomCode: 'VOL404',
    devices,
  };
}
