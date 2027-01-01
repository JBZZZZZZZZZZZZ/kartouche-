import { getKartById } from './catalog';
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

/**
 * Height of the drivable road deck at a lateral position.
 * Must stay in sync with buildRoadRibbonWithKerbs: the deck is banked
 * linearly from its centre (+0.08m) to the left/right kerb edges.
 */
export function getTrackBankAngle(sample: TrackSample): number {
  return Math.atan(Math.sin(sample.bank) * 0.45);
}

export function getTrackSurfaceHeight(
  sample: TrackSample,
  signedLateral: number,
  roadHalfWidth: number
): number {
  const halfWidth = Math.max(0.001, roadHalfWidth);
  const lateralRatio = Math.max(-1, Math.min(1, signedLateral / halfWidth));
  return sample.y + 0.08 + lateralRatio * Math.tan(getTrackBankAngle(sample)) * halfWidth;
}

function getCircuitReliefPhase(circuitId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < circuitId.length; i++) {
    hash = Math.imul(hash ^ circuitId.charCodeAt(i), 16777619);
  }
  return (hash >>> 0) / 4294967295;
}

function wrappedTrackDistance(a: number, b: number): number {
  const delta = Math.abs((((a - b) % 1) + 1) % 1);
  return Math.min(delta, 1 - delta);
}

function smoothTrackBump(t: number, center: number, width: number): number {
  const distance = wrappedTrackDistance(t, center);
  if (distance >= width) return 0;
  return 0.5 + 0.5 * Math.cos((distance / width) * Math.PI);
}

/**
 * Deterministic elevation profile shared by rendering, physics, AI and network peers.
 * Each circuit receives two raised bridge crests, a ravine and gentle rolling terrain.
 */
export function getCircuitBridgeTs(circuit: CircuitDef): [number, number] {
  const phase = getCircuitReliefPhase(circuit.id);
  return [0.13 + phase * 0.12, 0.59 + ((phase * 0.73) % 1) * 0.12];
}

export function getCircuitReliefHeight(circuit: CircuitDef, t: number): number {
  const phase = getCircuitReliefPhase(circuit.id);
  const wrappedT = ((t % 1) + 1) % 1;
  const [bridgeA, bridgeB] = getCircuitBridgeTs(circuit);
  const ravine = 0.35 + ((phase * 0.41) % 1) * 0.16;
  const biomeScale =
    circuit.biome === 'canyon' || circuit.biome === 'alpine' || circuit.biome === 'volcano'
      ? 1.12
      : circuit.biome === 'city' || circuit.biome === 'stadium'
      ? 0.88
      : 1.0;
  const rolling =
    Math.sin((wrappedT * Math.PI * 2 * 3) + phase * Math.PI * 2) * 0.72 +
    Math.sin((wrappedT * Math.PI * 2 * 5) - phase * Math.PI) * 0.32;
  return biomeScale * (
    smoothTrackBump(wrappedT, bridgeA, 0.062) * 5.8 +
    smoothTrackBump(wrappedT, bridgeB, 0.052) * 4.4 -
    smoothTrackBump(wrappedT, ravine, 0.048) * 3.8 +
    rolling
  );
}

/** Match the biome ground plane used by buildCircuitScene. */
export function getCircuitGroundY(circuit: CircuitDef): number {
  return circuit.biome === 'coast' || circuit.biome === 'beach'
    ? -0.9
    : circuit.biome === 'volcano'
    ? -2.6
    : -0.3;
}

/**
 * A short bridge break follows one of the circuit's existing launch ramps.
 * The same deterministic gap is used by scene geometry and kart physics.
 */
export function getCircuitDropZones(circuit: CircuitDef): [number, number][] {
  // The Alpine mountain jump was not reliably clearing this artificial gap on mobile:
  // keep its deck continuous while retaining its normal launch ramps.
  if (circuit.id === 'alpine' || circuit.rampTs.length === 0) return [];
  const phase = getCircuitReliefPhase(circuit.id);
  const rampIndex = Math.floor(phase * circuit.rampTs.length) % circuit.rampTs.length;
  const start = (circuit.rampTs[rampIndex] + 0.0014) % 1;
  return [[start, (start + 0.0062) % 1]];
}

export function buildTrackSamples(circuit: CircuitDef, count = 520, mirror = false): TrackSample[] {
  const pts: [number, number, number][] = mirror
    ? circuit.controlPoints.map(([x, y, z]) => [-x, y, z] as [number, number, number])
    : circuit.controlPoints;
  const rawPts: Vec3[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / count;
    const point = evaluateCircuitPoint(pts, t);
    point.y = Math.max(point.y + getCircuitReliefHeight(circuit, t), getCircuitGroundY(circuit) + 0.35);
    rawPts.push(point);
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
  if (n < 2) {
    throw new RangeError('findNearestTrackSample requires at least two track samples');
  }

  let bestVertex = 0;
  let bestVertexDistSq = Infinity;

  const scanVertex = (idx: number) => {
    const sample = samples[idx];
    const dx = x - sample.x;
    const dz = z - sample.z;
    const distSq = dx * dx + dz * dz;
    if (distSq < bestVertexDistSq) {
      bestVertexDistSq = distSq;
      bestVertex = idx;
    }
  };

  if (hintIndex !== undefined && hintIndex >= 0 && hintIndex < n) {
    const win = 38;
    for (let offset = -win; offset <= win; offset++) {
      scanVertex((hintIndex + offset + n) % n);
    }
    if (bestVertexDistSq > 55 * 55) {
      for (let i = 0; i < n; i++) scanVertex(i);
    }
  } else {
    for (let i = 0; i < n; i++) scanVertex(i);
  }

  // The rendered road is a ribbon between adjacent samples, not a row of isolated points.
  // Project onto the two segments touching the nearest vertex so physics follows the same
  // continuous surface used by the road mesh, including across the lap seam.
  let bestSegment = bestVertex;
  let bestAlpha = 0;
  let bestDistSq = Infinity;

  for (const segmentStart of [(bestVertex - 1 + n) % n, bestVertex]) {
    const a = samples[segmentStart];
    const b = samples[(segmentStart + 1) % n];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lengthSq = dx * dx + dz * dz;
    const alpha = lengthSq > 1e-8
      ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSq))
      : 0;
    const projectedX = a.x + dx * alpha;
    const projectedZ = a.z + dz * alpha;
    const offsetX = x - projectedX;
    const offsetZ = z - projectedZ;
    const distSq = offsetX * offsetX + offsetZ * offsetZ;

    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestSegment = segmentStart;
      bestAlpha = alpha;
    }
  }

  const a = samples[bestSegment];
  const b = samples[(bestSegment + 1) % n];
  const lerp = (start: number, end: number) => start + (end - start) * bestAlpha;
  const rawRightX = lerp(a.rx, b.rx);
  const rawRightZ = lerp(a.rz, b.rz);
  const rightLength = Math.hypot(rawRightX, rawRightZ) || 1;
  const rawTangentLength = Math.hypot(lerp(a.tx, b.tx), lerp(a.ty, b.ty), lerp(a.tz, b.tz)) || 1;
  const sample: TrackSample = {
    t: ((bestSegment + bestAlpha) % n) / n,
    x: lerp(a.x, b.x),
    y: lerp(a.y, b.y),
    z: lerp(a.z, b.z),
    tx: lerp(a.tx, b.tx) / rawTangentLength,
    ty: lerp(a.ty, b.ty) / rawTangentLength,
    tz: lerp(a.tz, b.tz) / rawTangentLength,
    rx: rawRightX / rightLength,
    rz: rawRightZ / rightLength,
    bank: lerp(a.bank, b.bank),
    isIce: bestAlpha < 0.5 ? a.isIce : b.isIce,
    isMud: bestAlpha < 0.5 ? a.isMud : b.isMud,
  };

  const vx = x - sample.x;
  const vz = z - sample.z;
  const signedLateral = vx * sample.rx + vz * sample.rz;

  return {
    sample,
    index: bestSegment,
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

/**
 * Smoothly interpolates a point on the visible track ribbon.
 * sampleTrackAtT intentionally remains the nearest discrete sample for callers that
 * use sample indices; visual alignment should use this continuous variant.
 */
export function interpolateTrackSampleAtT(samples: TrackSample[], t: number): TrackSample {
  const n = samples.length;
  if (n < 2) {
    throw new RangeError('interpolateTrackSampleAtT requires at least two track samples');
  }

  const wrapped = ((t % 1) + 1) % 1;
  const scaled = wrapped * n;
  const index = Math.floor(scaled) % n;
  const alpha = scaled - Math.floor(scaled);
  const a = samples[index];
  const b = samples[(index + 1) % n];
  const lerp = (start: number, end: number) => start + (end - start) * alpha;

  const tangentX = lerp(a.tx, b.tx);
  const tangentY = lerp(a.ty, b.ty);
  const tangentZ = lerp(a.tz, b.tz);
  const tangentLength = Math.hypot(tangentX, tangentY, tangentZ) || 1;
  const rightX = lerp(a.rx, b.rx);
  const rightZ = lerp(a.rz, b.rz);
  const rightLength = Math.hypot(rightX, rightZ) || 1;

  return {
    t: wrapped,
    x: lerp(a.x, b.x),
    y: lerp(a.y, b.y),
    z: lerp(a.z, b.z),
    tx: tangentX / tangentLength,
    ty: tangentY / tangentLength,
    tz: tangentZ / tangentLength,
    rx: rightX / rightLength,
    rz: rightZ / rightLength,
    bank: lerp(a.bank, b.bank),
    isIce: alpha < 0.5 ? a.isIce : b.isIce,
    isMud: alpha < 0.5 ? a.isMud : b.isMud,
  };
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

export function computeCombinedStats(kartId: string, _characterId?: string): StatBlock {
  const v = getKartById(kartId).stats;
  return {
    topSpeed: v.topSpeed,
    accel: v.accel,
    handling: v.handling,
    drift: v.drift,
    weight: v.weight,
    offroad: v.offroad,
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
