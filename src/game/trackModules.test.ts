import assert from 'node:assert/strict';
import test from 'node:test';
import { CIRCUITS, getCircuitById } from './catalog';
import { createInitialKartState, resolveKartCollisions, recoverKartToTrack } from './physics';
import { buildTrackSamples, sampleTrackAtT } from './trackMath';
import {
  applySanctionToKart,
  applyTrackModulesToKart,
  computeBeatClock,
  evaluateCrusherState,
  evaluateGeyserState,
  getSafeAiLateralTarget,
  getTrackChunkPhase,
  initCannonLaunch,
  isChunkActiveForSafeRecovery,
  isSecretPathOpen,
  resolveVehicleModePriority,
  stepCannonFlight,
} from './trackModules';

function makeKart(circuitId: string, t = 0.1, id = 0) {
  const circuit = getCircuitById(circuitId);
  const samples = buildTrackSamples(circuit, 240);
  const start = sampleTrackAtT(samples, t);
  const kart = createInitialKartState({
    id,
    name: `P${id + 1}`,
    isHuman: true,
    playerSlot: id,
    characterId: 'maya',
    personality: 'line',
    kartId: 'falcon',
    paintHex: '#f5a623',
    accentHex: '#fff',
    startSample: start,
    row: 0,
    colOffset: 0,
  });
  kart.trackT = t;
  kart.x = start.x;
  kart.y = start.y;
  kart.z = start.z;
  return { circuit, samples, kart };
}

test('all 10 circuits define at least 2 distinct modular primitives and a valid beatBpm', () => {
  assert.equal(CIRCUITS.length, 10);
  for (const c of CIRCUITS) {
    assert.ok((c.beatBpm ?? 0) >= 90 && (c.beatBpm ?? 0) <= 160, `${c.id} must define valid beatBpm`);
    assert.ok(c.modules, `${c.id} must define modular primitives`);
    const activeKinds = Object.values(c.modules!).filter((v) => Array.isArray(v) && v.length > 0).length;
    assert.ok(activeKinds >= 2, `${c.id} should have at least 2 distinct modular mechanic types, got ${activeKinds}`);
  }
});

test('vehicle state machine preemption priority follows cannon > glide > antigrav > submerged > standard', () => {
  assert.equal(resolveVehicleModePriority(['standard']), 'standard');
  assert.equal(resolveVehicleModePriority(['standard', 'submerged']), 'submerged');
  assert.equal(resolveVehicleModePriority(['submerged', 'antigrav']), 'antigrav');
  assert.equal(resolveVehicleModePriority(['antigrav', 'glide']), 'glide');
  assert.equal(resolveVehicleModePriority(['glide', 'cannon', 'submerged']), 'cannon');
});

test('cannon launch locks control, flies quadratic bezier, ignores sanctions, and exits into glide', () => {
  const { circuit, samples, kart } = makeKart('canyon', 0.72);
  const cannon = circuit.modules!.cannons![0];
  initCannonLaunch(kart, cannon, samples);

  assert.equal(kart.vehicleMode, 'cannon');
  assert.equal(kart.modeLockedByCannon, true);
  assert.equal(applySanctionToKart(kart, 'burn'), false, 'Cannon must be immune to external burn sanction');

  let completed = false;
  for (let i = 0; i < 40; i++) {
    const res = stepCannonFlight(kart, 0.05);
    if (res.completed) {
      completed = true;
      break;
    }
  }
  assert.equal(completed, true);
  assert.equal(kart.modeLockedByCannon, false);
  assert.equal(kart.vehicleMode, 'glide');
  assert.ok(kart.speed >= cannon.exitSpeed);
});

test('antigrav kart-to-kart collisions grant Spin-Boost turbo instead of slowing down', () => {
  const { kart: a } = makeKart('city', 0.6, 0);
  const { kart: b } = makeKart('city', 0.6, 1);
  a.vehicleMode = 'antigrav';
  b.vehicleMode = 'antigrav';
  a.speed = 35;
  b.speed = 35;
  b.x = a.x + 1.0;
  b.z = a.z;

  resolveKartCollisions([a, b]);
  assert.ok(a.boostTimer > 0.5, 'Antigrav collision should trigger Spin-Boost on A');
  assert.ok(b.boostTimer > 0.5, 'Antigrav collision should trigger Spin-Boost on B');
  assert.ok(a.speed >= 35 && b.speed >= 35, 'Neither kart should slow down');
});

test('trackChunk lifecycle routes AI and recovery safely away from collapsed slab', () => {
  const { circuit, samples, kart } = makeKart('canyon', 0.44);
  const chunk = circuit.modules!.trackChunks![0];

  assert.equal(getTrackChunkPhase(chunk, 1), 'intact');
  assert.equal(getTrackChunkPhase(chunk, 2), 'warning');
  assert.equal(getTrackChunkPhase(chunk, 3), 'collapsed');

  assert.equal(isChunkActiveForSafeRecovery(circuit, 0.44, -4.0, 1), true);
  assert.equal(isChunkActiveForSafeRecovery(circuit, 0.44, -4.0, 3), false);

  const safeLane = getSafeAiLateralTarget(circuit, 0.44, -5.0, 3);
  assert.ok(safeLane > 0, `AI must steer to intact right side when left collapses, got ${safeLane}`);

  kart.x = sampleTrackAtT(samples, 0.44).x - sampleTrackAtT(samples, 0.44).rx * 4.0;
  kart.z = sampleTrackAtT(samples, 0.44).z - sampleTrackAtT(samples, 0.44).rz * 4.0;
  recoverKartToTrack(kart, samples, circuit, 3);
  assert.equal(kart.fallen, false);
  assert.ok(isChunkActiveForSafeRecovery(circuit, kart.trackT, 0, 3));
});

test('bi-mode geyser, crusher squish, post-sanction i-frames, beatClock, and secretPath gating', () => {
  const beat = computeBeatClock(0.0, 120);
  assert.equal(beat.beatIndex, 0);
  assert.ok(beat.pulse > 0.9);

  const { circuit, samples, kart } = makeKart('volcano', 0.51);
  const crusher = circuit.modules!.crushers![0];
  let foundHold = false;
  for (let t = 0; t < 6; t += 0.1) {
    if (evaluateCrusherState(crusher, t, circuit.beatBpm).phase === 'hold') {
      foundHold = true;
      break;
    }
  }
  assert.equal(foundHold, true, 'Crusher must reach hold phase in its cycle');

  kart.vehicleMode = 'glide';
  assert.equal(applySanctionToKart(kart, 'squish'), true);
  assert.ok(kart.squishTimer > 1.5);
  assert.equal(kart.vehicleMode, 'standard', 'Squish must cancel active glide immediately');
  assert.equal(applySanctionToKart(kart, 'burn'), false, 'Post-sanction i-frames must prevent chained hits');

  const geyser = circuit.modules!.geysers![0];
  let sawActive = false;
  for (let t = 0; t < 6; t += 0.1) {
    if (evaluateGeyserState(geyser, t, circuit.beatBpm).phase === 'active') {
      sawActive = true;
      break;
    }
  }
  assert.equal(sawActive, true, 'Geyser must cycle through active phase');

  const { circuit: sakura } = makeKart('sakura', 0.78);
  const lapSecret = sakura.modules!.secretPaths![0];
  assert.equal(isSecretPathOpen(lapSecret, 1, false), false);
  assert.equal(isSecretPathOpen(lapSecret, 2, false), true);

  const { circuit: coast } = makeKart('coast', 0.75);
  const boostSecret = coast.modules!.secretPaths![0];
  assert.equal(isSecretPathOpen(boostSecret, 1, false), false);
  assert.equal(isSecretPathOpen(boostSecret, 1, true), true);

  // Applying modules on a standard sample never throws
  const ev = applyTrackModulesToKart(kart, circuit, samples, 1.0, 1, 0.016);
  assert.ok(typeof ev === 'object');
});
