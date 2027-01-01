import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS, CIRCUITS, KART_CHASSIS, getCharacterPaint, getCircuitById } from './catalog';
import {
  allocateDevices,
  buildTrackSamples,
  calculateTrackDistance,
  computeCombinedStats,
  computeMinimapPoints,
  computeTrackHeading,
  findNearestTrackSample,
  getCircuitBridgeTs,
  getCircuitDropZones,
  getCircuitReliefHeight,
  getCircuitGroundY,
  getTrackBankAngle,
  getTrackSurfaceHeight,
  sampleTrackAtT,
} from './trackMath';
import { CUPS, MAX_RACE_COINS } from './catalog';
import {
  advanceKartItemQueue,
  BATTLE_ARENA_RADIUS,
  buildAiControlInput,
  clampKartInsideGuardrail,
  completeKartLap,
  computeBaseTopSpeedFromStats,
  createInitialKartState,
  evaluateMedal,
  evaluateStartBoost,
  getDriftReleaseBoost,
  getDriftTier,
  grantItemToKart,
  hasRaceReachedFinishThreshold,
  GUARDRAIL_WALL_PAD,
  isRearGuardItem,
  OFFROAD_RAIL_OFFSET,
  recoverKartToTrack,
  resolveKartCollisions,
  rollWeightedItem,
  sampleOffroadHeightOffset,
  sortKartsByRank,
  sortKartsForBattle,
  stepKartBattlePhysics,
  stepKartPhysics,
} from './physics';
import {
  canUnlockKart,
  createDefaultCareer,
  evaluateNewAchievements,
  unlockKart,
} from './save';
import type { ControlInput } from './types';

const NO_INPUT: ControlInput = {
  throttle: false,
  brake: false,
  left: false,
  right: false,
  drift: false,
  useItem: false,
  itemJustPressed: false,
  driftJustPressed: false,
};

test('live race ends when every human except the final racer has finished', () => {
  const requiredSlots = [0, 1, 2];
  assert.equal(hasRaceReachedFinishThreshold(requiredSlots, new Set([0])), false);
  assert.equal(hasRaceReachedFinishThreshold(requiredSlots, new Set([0, 1])), true);
  assert.equal(hasRaceReachedFinishThreshold([0, 1], new Set([0])), true);
  assert.equal(hasRaceReachedFinishThreshold([0, 1], new Set([0]), false), false);
  assert.equal(hasRaceReachedFinishThreshold([0, 1], new Set([0, 1]), false), true);
  assert.equal(hasRaceReachedFinishThreshold([0], new Set()), false);
  assert.equal(hasRaceReachedFinishThreshold([], new Set()), false);
});

test('finished racers keep their final lap count while their bot continues racing', () => {
  const samples = buildTrackSamples(CIRCUITS[0], 100);
  const character = CHARACTERS[0];
  const kart = KART_CHASSIS[0];
  const paint = getCharacterPaint(character.id);
  const state = createInitialKartState({
    id: 0,
    name: 'Pilote',
    isHuman: true,
    playerSlot: 0,
    characterId: character.id,
    personality: 'line',
    kartId: kart.id,
    paintHex: paint.hex,
    accentHex: paint.accentHex,
    startSample: sampleTrackAtT(samples, 0),
    row: 0,
    colOffset: 0,
  });
  state.lap = 3;

  assert.equal(completeKartLap(state, 3, 120), true);
  assert.equal(state.lap, 3);
  assert.equal(state.finishedAt, 120);
  assert.equal(completeKartLap(state, 3, 240), false);
  assert.equal(state.lap, 3);
});

test('all 10 circuits are wider (>=23m), longer (>1900m), with valid splines and minimaps', () => {
  assert.equal(CIRCUITS.length, 10);
  for (const c of CIRCUITS) {
    assert.ok(c.roadHalfWidth >= 11.5, `Circuit ${c.id} roadHalfWidth should be >= 11.5, got ${c.roadHalfWidth}`);
    const samples = buildTrackSamples(c, 420);
    assert.equal(samples.length, 420);
    const length = calculateTrackDistance(samples);
    assert.ok(length > 1900, `Circuit ${c.id} should be elongated (>1900m), got ${length.toFixed(0)}m`);
    const mini = computeMinimapPoints(samples);
    assert.ok(mini.points.length >= 25);
    for (const p of mini.points) {
      assert.ok(p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100);
    }
  }
});

test('all circuits receive deterministic raised bridges, rolling relief and a jump gap', () => {
  assert.equal(CIRCUITS.length, 10);
  for (const circuit of CIRCUITS) {
    const [bridgeA, bridgeB] = getCircuitBridgeTs(circuit);
    const relievedSamples = buildTrackSamples(circuit, 420);
    assert.ok(
      relievedSamples.every((sample) => sample.y >= getCircuitGroundY(circuit) + 0.34),
      `${circuit.id} track should remain above the terrain plane`
    );
    assert.ok(getCircuitReliefHeight(circuit, bridgeA) > 2.8, `${circuit.id} first bridge should rise above the baseline`);
    assert.ok(getCircuitReliefHeight(circuit, bridgeB) > 2.3, `${circuit.id} second bridge should rise above the baseline`);
    assert.deepEqual(getCircuitBridgeTs(circuit), getCircuitBridgeTs(circuit), 'bridge placement must be deterministic');
    const [gap] = getCircuitDropZones(circuit);
    assert.ok(gap, `${circuit.id} should have one bridge gap`);
    const gapLength = (gap[1] - gap[0] + 1) % 1;
    assert.ok(gapLength > 0.005 && gapLength < 0.007, `${circuit.id} gap length should remain bounded`);
    assert.ok(circuit.rampTs.length > 0, `${circuit.id} needs a ramp leading to its gap`);
  }
});

test('banked road surface and vehicle bank angle use the same cross-slope', () => {
  const circuit = getCircuitById('stadium');
  const samples = buildTrackSamples(circuit, 420);
  const sample = samples.reduce((best, current) =>
    Math.abs(current.bank) > Math.abs(best.bank) ? current : best
  );
  const angle = getTrackBankAngle(sample);
  const leftY = getTrackSurfaceHeight(sample, -circuit.roadHalfWidth, circuit.roadHalfWidth);
  const rightY = getTrackSurfaceHeight(sample, circuit.roadHalfWidth, circuit.roadHalfWidth);
  const expectedDifference = 2 * Math.tan(angle) * circuit.roadHalfWidth;

  assert.ok(Math.abs(angle) > 0.001, 'test sample should contain a visible road bank');
  assert.ok(Math.abs((rightY - leftY) - expectedDifference) < 0.0001);
});

test('grounded vehicles stay flush with the banked deck near both road edges', () => {
  const circuit = getCircuitById('stadium');
  const samples = buildTrackSamples(circuit, 420);
  for (const side of [-1, 1] as const) {
    const start = samples[128];
    const lateral = side * circuit.roadHalfWidth * 0.9;
    const paint = getCharacterPaint('maya');
    const kart = createInitialKartState({
      id: side < 0 ? 31 : 32, name: 'Kart en bord de piste', isHuman: true, playerSlot: 0,
      characterId: 'maya', personality: 'line', kartId: 'falcon',
      paintHex: paint.hex, accentHex: paint.accentHex,
      startSample: start, row: 0, colOffset: 0,
    });
    kart.x = start.x + start.rx * lateral;
    kart.y = start.y;
    kart.z = start.z + start.rz * lateral;
    kart.heading = computeTrackHeading(start);
    kart.speed = 0;

    const near = findNearestTrackSample(samples, kart.x, kart.z, 128);
    const expectedSurfaceY = getTrackSurfaceHeight(near.sample, near.signedLateral, circuit.roadHalfWidth);
    stepKartPhysics(kart, NO_INPUT, samples, circuit, '150cc', 3, 12, 1 / 60);

    assert.ok(
      Math.abs(kart.y - expectedSurfaceY) < 0.015,
      `kart should follow the banked deck on side ${side}: expected ${expectedSurfaceY.toFixed(3)}, got ${kart.y.toFixed(3)}`
    );
  }
});

test('off-road bump height eases smoothly away from the asphalt edge', () => {
  const circuit = getCircuitById('stadium');
  const sample = buildTrackSamples(circuit, 420)[128];
  const atEdge = sampleOffroadHeightOffset(circuit.roadHalfWidth + 0.6, circuit.roadHalfWidth, sample, 1, circuit.biome);
  const justPastEdge = sampleOffroadHeightOffset(circuit.roadHalfWidth + 0.61, circuit.roadHalfWidth, sample, 1, circuit.biome);
  assert.equal(atEdge, 0);
  assert.ok(Math.abs(justPastEdge) < 0.02, `height should not jump at the edge, got ${justPastEdge.toFixed(4)}`);
});

test('motorcycles can hold a wheelie and automatically trick-boost from ramps', () => {
  const circuit = getCircuitById('stadium');
  const samples = buildTrackSamples(circuit, 420);
  const paint = getCharacterPaint('zoe');
  const wheelieStart = sampleTrackAtT(samples, 0.08);
  const wheelieBike = createInitialKartState({
    id: 21, name: 'Moto wheelie', isHuman: true, playerSlot: 0, characterId: 'zoe',
    personality: 'line', kartId: 'viper-moto', paintHex: paint.hex, accentHex: paint.accentHex,
    startSample: wheelieStart, row: 0, colOffset: 0,
  });
  wheelieBike.x = wheelieStart.x;
  wheelieBike.y = wheelieStart.y;
  wheelieBike.z = wheelieStart.z;
  wheelieBike.heading = computeTrackHeading(wheelieStart);
  wheelieBike.speed = 22;
  stepKartPhysics(
    wheelieBike,
    { ...NO_INPUT, throttle: true, drift: true },
    samples, circuit, '150cc', 3, 5, 1 / 30
  );
  assert.ok(wheelieBike.wheelieAngle > 0.04, 'holding drift + throttle in a straight line should lift the front wheel');
  assert.equal(wheelieBike.grounded, true, 'a wheelie should not turn into a hop');

  const rampStart = sampleTrackAtT(samples, circuit.rampTs[0]);
  const stuntBike = createInitialKartState({
    id: 22, name: 'Moto stunt', isHuman: true, playerSlot: 0, characterId: 'zoe',
    personality: 'line', kartId: 'viper-moto', paintHex: paint.hex, accentHex: paint.accentHex,
    startSample: rampStart, row: 0, colOffset: 0,
  });
  stuntBike.x = rampStart.x;
  stuntBike.y = rampStart.y;
  stuntBike.z = rampStart.z;
  stuntBike.heading = computeTrackHeading(rampStart);
  stuntBike.speed = 25;
  const stuntEvents = stepKartPhysics(
    stuntBike,
    { ...NO_INPUT, throttle: true },
    samples, circuit, '150cc', 3, 6, 1 / 60
  );
  assert.equal(stuntEvents.trick, true, 'motorcycle ramp launch should trigger a stunt');
  assert.equal(stuntEvents.boosted, true, 'motorcycle stunt should reward a boost');
  assert.ok(stuntBike.boostTimer > 0.9);
});

test('a kart that reaches a bridge gap without enough speed falls off the track', () => {
  const circuit = getCircuitById('stadium');
  const samples = buildTrackSamples(circuit, 420);
  const [gapStart, gapEnd] = getCircuitDropZones(circuit)[0];
  const gapLength = (gapEnd - gapStart + 1) % 1;
  const gapMidT = (gapStart + gapLength * 0.5) % 1;
  const gapSample = sampleTrackAtT(samples, gapMidT);
  const paint = getCharacterPaint('maya');
  const kart = createInitialKartState({
    id: 23, name: 'Kart sans élan', isHuman: true, playerSlot: 0, characterId: 'maya',
    personality: 'line', kartId: 'falcon', paintHex: paint.hex, accentHex: paint.accentHex,
    startSample: gapSample, row: 0, colOffset: 0,
  });
  kart.x = gapSample.x;
  kart.y = gapSample.y;
  kart.z = gapSample.z;
  kart.heading = computeTrackHeading(gapSample);
  kart.speed = 8;
  const events = stepKartPhysics(kart, NO_INPUT, samples, circuit, '150cc', 3, 10, 1 / 60);
  assert.equal(events.fellOffTrack, true);
  assert.equal(kart.fallen, true);
});

test('multi-device allocation splits 4 players across 3 phones cleanly on chosen device', () => {
  const layoutDefault = allocateDevices(4, 3, [1]);
  assert.equal(layoutDefault.length, 3);
  assert.deepEqual(layoutDefault[0].playerSlots, [0]);
  assert.deepEqual(layoutDefault[1].playerSlots, [1, 2]);
  assert.equal(layoutDefault[1].split, true);
  assert.deepEqual(layoutDefault[2].playerSlots, [3]);
  assert.equal(layoutDefault[0].split, false);

  const layout2Phones = allocateDevices(4, 2, [0, 1]);
  assert.deepEqual(layout2Phones[0].playerSlots, [0, 1]);
  assert.deepEqual(layout2Phones[1].playerSlots, [2, 3]);
});

test('characters are purely cosmetic while vehicles differentiate heavy tanks from light drifters', () => {
  const mayaFalcon = computeCombinedStats('falcon', 'maya');
  for (const ch of CHARACTERS) {
    assert.deepEqual(computeCombinedStats('falcon', ch.id), mayaFalcon, `Character ${ch.id} must not alter stats`);
  }
  const heavyTank = computeCombinedStats('titan-quad', 'rex');
  const lightMoto = computeCombinedStats('viper-moto', 'zoe');
  assert.ok(heavyTank.weight > lightMoto.weight + 4);
  assert.ok(lightMoto.handling > heavyTank.handling + 3);
  assert.ok(lightMoto.drift > heavyTank.drift + 2);
});

test('mass-weighted collision locks heavy kart, swerves light kart by weight diff, and never slows either', () => {
  const circuit = getCircuitById('stadium');
  const samples = buildTrackSamples(circuit, 240);
  const quad = createInitialKartState({
    id: 0, name: 'Rex', isHuman: true, playerSlot: 0, characterId: 'rex',
    personality: 'aggressive', kartId: 'titan-quad', paintHex: '#f5a623', accentHex: '#fff',
    startSample: samples[10], row: 0, colOffset: 0,
  });
  const moto = createInitialKartState({
    id: 1, name: 'Zoé', isHuman: true, playerSlot: 1, characterId: 'zoe',
    personality: 'drift', kartId: 'viper-moto', paintHex: '#22d3ee', accentHex: '#fff',
    startSample: samples[10], row: 0, colOffset: 0,
  });
  quad.heading = 0;
  moto.heading = 0;
  quad.speed = 38;
  moto.speed = 36;
  quad.x = samples[10].x;
  quad.z = samples[10].z;
  moto.x = quad.x + 0.8;
  moto.z = quad.z;
  const qStartX = quad.x;
  const qStartZ = quad.z;
  const mStartX = moto.x;

  const hits = resolveKartCollisions([quad, moto]);
  assert.equal(hits.length, 1);
  assert.equal(quad.x, qStartX, 'Heavier kart must not move on X');
  assert.equal(quad.z, qStartZ, 'Heavier kart must not move on Z');
  assert.equal(quad.speed, 38, 'Heavier kart must not slow down');
  assert.equal(moto.speed, 36, 'Lighter kart must not slow down');
  const motoDeltaLarge = Math.abs(moto.x - mStartX);
  assert.ok(motoDeltaLarge > 1.8, `Light moto must swerve sharply (${motoDeltaLarge.toFixed(2)})`);
  assert.ok(Math.abs(moto.lateralSpeed) >= 13, `Light moto should gain strong lateral swerve (${moto.lateralSpeed.toFixed(2)})`);

  // Smaller weight difference (Kart 7 vs Buggy 6) produces a noticeably smaller swerve
  const kart = createInitialKartState({
    id: 2, name: 'Maya', isHuman: true, playerSlot: 0, characterId: 'maya',
    personality: 'line', kartId: 'falcon', paintHex: '#f5a623', accentHex: '#fff',
    startSample: samples[10], row: 0, colOffset: 0,
  });
  const buggy = createInitialKartState({
    id: 3, name: 'Sam', isHuman: true, playerSlot: 1, characterId: 'sam',
    personality: 'line', kartId: 'dune-buggy', paintHex: '#22d3ee', accentHex: '#fff',
    startSample: samples[10], row: 0, colOffset: 0,
  });
  kart.heading = 0;
  buggy.heading = 0;
  kart.speed = 34;
  buggy.speed = 34;
  kart.x = samples[10].x;
  kart.z = samples[10].z;
  buggy.x = kart.x + 0.8;
  buggy.z = kart.z;
  const kStartX = kart.x;
  const bStartX = buggy.x;

  resolveKartCollisions([kart, buggy]);
  assert.equal(kart.x, kStartX, 'Slightly heavier kart must still not budge');
  assert.equal(kart.speed, 34);
  assert.equal(buggy.speed, 34);
  const buggyDeltaSmall = Math.abs(buggy.x - bStartX);
  assert.ok(
    motoDeltaLarge > buggyDeltaSmall,
    `Larger weight diff must push farther (${motoDeltaLarge.toFixed(2)} vs ${buggyDeltaSmall.toFixed(2)})`
  );
  assert.ok(
    Math.abs(moto.lateralSpeed) > Math.abs(buggy.lateralSpeed),
    `Larger weight diff must cause stronger swerve (${moto.lateralSpeed.toFixed(2)} vs ${buggy.lateralSpeed.toFixed(2)})`
  );
});

test('bullet bill knocks over every kart in its path without deviating or slowing', () => {
  const circuit = getCircuitById('stadium');
  const samples = buildTrackSamples(circuit, 240);
  const rocket = createInitialKartState({
    id: 0, name: 'P1', isHuman: true, playerSlot: 0, characterId: 'zoe',
    personality: 'line', kartId: 'viper-moto', paintHex: '#f5a623', accentHex: '#fff',
    startSample: samples[10], row: 0, colOffset: 0,
  });
  const shielded = createInitialKartState({
    id: 1, name: 'Heavy', isHuman: false, playerSlot: -1, characterId: 'rex',
    personality: 'aggressive', kartId: 'titan-quad', paintHex: '#ef4444', accentHex: '#fff',
    startSample: samples[10], row: 0, colOffset: 0,
  });
  const recovering = createInitialKartState({
    id: 2, name: 'Center', isHuman: false, playerSlot: -1, characterId: 'maya',
    personality: 'line', kartId: 'falcon', paintHex: '#22d3ee', accentHex: '#fff',
    startSample: samples[10], row: 0, colOffset: 0,
  });

  rocket.heading = 0;
  rocket.bulletTimer = 3.0;
  rocket.speed = 66;
  rocket.x = samples[10].x;
  rocket.z = samples[10].z;

  // Heavy shielded rival right beside the rocket (pushed left since heading=0 -> right vector is +X? check!)
  shielded.x = rocket.x - 1.1;
  shielded.z = rocket.z;
  shielded.shieldTimer = 4.0;
  shielded.invulnTimer = 1.0;

  // Dead-center overlapping rival with invulnTimer (id=2 even -> pushed opposite side)
  recovering.x = rocket.x;
  recovering.z = rocket.z;
  recovering.invulnTimer = 1.5;

  const rStartX = rocket.x;
  const rStartZ = rocket.z;
  const hits = resolveKartCollisions([rocket, shielded, recovering]);

  assert.equal(hits.length, 2);
  assert.equal(rocket.x, rStartX, 'Rocket must not move laterally');
  assert.equal(rocket.z, rStartZ, 'Rocket must not move longitudinally');
  assert.equal(rocket.speed, 66, 'Rocket must not lose speed');
  assert.equal(rocket.lateralSpeed, 0, 'Rocket must keep zero lateral drift');

  assert.ok(shielded.spinoutTimer >= 1.3, 'Shielded heavy rival must be spun out');
  assert.equal(shielded.shieldTimer, 0, 'Bullet Bill must shatter shield');
  assert.ok(shielded.vy >= 7, 'Rival must be launched upward');
  assert.ok(Math.abs(shielded.x - rocket.x) >= 4.0, 'Rival must be cleared out of rocket path');

  assert.ok(recovering.spinoutTimer >= 1.3, 'Dead-center recovering rival must also be knocked over');
  assert.ok(Math.abs(recovering.x - rocket.x) >= 4.0, 'Dead-center rival must be blasted aside');
  assert.equal(rocket.itemsHitCount, 2);
});

test('recover-to-track lifts a fallen kart back onto the road centerline cleanly', () => {
  const circuit = getCircuitById('canyon');
  const samples = buildTrackSamples(circuit, 240);
  const k = createInitialKartState({
    id: 0, name: 'P1', isHuman: true, playerSlot: 0, characterId: 'maya',
    personality: 'line', kartId: 'falcon', paintHex: '#f5a623', accentHex: '#fff',
    startSample: samples[20], row: 0, colOffset: 0,
  });
  k.x += 28;
  k.y = -10;
  k.fallen = true;
  k.spinoutTimer = 1.2;

  recoverKartToTrack(k, samples);
  const nearest = findNearestTrackSample(samples, k.x, k.z);
  assert.equal(k.fallen, false);
  assert.equal(k.spinoutTimer, 0);
  assert.ok(nearest.distXZ < 1.0, 'recovered kart must land near track center');
  assert.ok(k.y >= nearest.sample.y, 'recovered kart must lift above track');
  assert.ok(k.invulnTimer > 1.0);
  assert.ok(Math.abs(k.heading - computeTrackHeading(nearest.sample)) < 0.05);
});

test('drift tiers, weighted boost/malus items, medals, and unlocks all work', () => {
  assert.equal(getDriftTier(0.1), 0);
  assert.equal(getDriftTier(0.6), 1);
  assert.equal(getDriftTier(1.5), 2);
  assert.equal(getDriftTier(2.6), 3);
  assert.ok(getDriftReleaseBoost(3).duration > getDriftReleaseBoost(1).duration);

  const backItems = new Set<string>();
  for (let i = 0; i < 40; i++) backItems.add(rollWeightedItem(6, i / 40));
  assert.ok(backItems.has('mushroom'));
  assert.ok(backItems.has('red-shell'));
  assert.ok(backItems.has('blue-shell'));
  assert.ok(backItems.has('star'));
  assert.ok(backItems.has('bullet-bill'));
  assert.ok(backItems.has('mega-turbo'));
  assert.ok(backItems.has('kamek'));
  assert.ok(!backItems.has('banana'));

  const bobOmbItems = new Set<string>();
  for (let i = 0; i < 10; i++) bobOmbItems.add(rollWeightedItem(1, i / 10, 'bob-omb'));
  assert.deepEqual([...bobOmbItems], ['bob-omb']);

  const frontItems = new Set<string>();
  for (let i = 0; i < 40; i++) frontItems.add(rollWeightedItem(1, i / 40));
  assert.ok(frontItems.has('banana'));
  assert.ok(frontItems.has('shell'));

  const circuit = getCircuitById('stadium');
  const samples = buildTrackSamples(circuit, 260);
  const k = createInitialKartState({
    id: 0, name: 'P1', isHuman: true, playerSlot: 0, characterId: 'maya',
    personality: 'line', kartId: 'falcon', paintHex: '#fff', accentHex: '#fff',
    startSample: samples[0], row: 0, colOffset: 0,
  });
  for (let i = 0; i < 120; i++) {
    stepKartPhysics(k, { ...NO_INPUT, throttle: true }, samples, circuit, '150cc', 3, i / 60, 1 / 60);
  }
  assert.ok(k.speed > 28);

  const canyon = getCircuitById('canyon');
  assert.equal(evaluateMedal(165, canyon, '150cc'), 'platinum');
  assert.equal(evaluateMedal(190, canyon, '150cc'), 'gold');

  const sorted = sortKartsByRank([
    { ...k, id: 1, progress: 0.4 },
    { ...k, id: 2, progress: 1.9 },
  ]);
  assert.equal(sorted[0].id, 2);

  let career = createDefaultCareer();
  career = { ...career, totalCoins: 100 };
  assert.equal(canUnlockKart(career, 'titan-quad'), true);
  career = unlockKart(career, 'titan-quad');
  assert.ok(career.unlockedKartIds.includes('titan-quad'));
  const ach = evaluateNewAchievements(career, {
    wonRace: true,
    won200cc: false,
    gotGoldOrBetter: true,
    didUltraDriftInRace: true,
  });
  assert.ok(ach.unlockedIds.includes('first-win'));
});

test('start boost timing, 20-coin cap, mirror mode, double item queue, smart steering, and battle arena', () => {
  // Start boost timing
  assert.equal(evaluateStartBoost(2.7, true), 'stall');
  assert.equal(evaluateStartBoost(1.5, true), 'turbo');
  assert.equal(evaluateStartBoost(0.4, true), 'mini');
  assert.equal(evaluateStartBoost(1.5, false), 'none');

  // 20-coin cap
  assert.equal(MAX_RACE_COINS, 20);
  const circuit = getCircuitById('canyon');
  const samples = buildTrackSamples(circuit, 180);
  const samplesMirror = buildTrackSamples(circuit, 180, true);
  assert.ok(Math.abs(samples[15].x + samplesMirror[15].x) < 0.001, 'mirror mode inverts X cleanly');
  assert.equal(samples[15].z, samplesMirror[15].z);

  const k = createInitialKartState({
    id: 0, name: 'P1', isHuman: true, playerSlot: 0, characterId: 'maya',
    personality: 'line', kartId: 'falcon', paintHex: '#fff', accentHex: '#fff',
    startSample: samples[0], row: 0, colOffset: 0,
  });
  const spd0 = computeBaseTopSpeedFromStats(k.stats, '150cc', 0);
  const spd10 = computeBaseTopSpeedFromStats(k.stats, '150cc', 10);
  const spd20 = computeBaseTopSpeedFromStats(k.stats, '150cc', 20);
  const spd30 = computeBaseTopSpeedFromStats(k.stats, '150cc', 30);
  assert.ok(spd20 > spd10 && spd10 > spd0);
  assert.equal(spd30, spd20);

  // Single item slot max + rear guard
  assert.equal(grantItemToKart(k, 'banana'), true);
  assert.equal(isRearGuardItem(k.item), true);
  assert.equal(grantItemToKart(k, 'star'), false);
  assert.equal(k.item, 'banana');
  advanceKartItemQueue(k);
  assert.equal(k.item, null);
  assert.equal(grantItemToKart(k, 'star'), true);
  assert.equal(isRearGuardItem(k.item), false);

  // Automatic drift via sustained analog joystick turn & boost release on straighten
  k.speed = 28;
  k.grounded = true;
  k.drifting = false;
  k.driftCharge = 0;
  k.driftTier = 0;
  k.turnHoldTimer = 0;
  k.boostTimer = 0;
  for (let i = 0; i < 65; i++) {
    stepKartPhysics(k, { ...NO_INPUT, throttle: true, steerAnalog: 0.95 }, samples, circuit, '150cc', 3, i / 60, 1 / 60);
  }
  assert.equal(k.drifting, true, 'auto-drift should engage automatically when carving a sustained turn');
  assert.ok(k.driftTier >= 1, 'auto-drift should charge at least tier 1 mini-turbo');
  stepKartPhysics(k, { ...NO_INPUT, throttle: true, steerAnalog: 0 }, samples, circuit, '150cc', 3, 2.0, 1 / 60);
  assert.equal(k.drifting, false, 'auto-drift should release cleanly when centering joystick');
  assert.ok(k.boostTimer > 0, 'releasing charged auto-drift should grant boost');

  // 4-circuit Grand Prix cups
  for (const cup of CUPS) {
    assert.equal(cup.circuitIds.length, 4);
  }

  // Battle Arena perimeter bounce & sorting
  k.x = BATTLE_ARENA_RADIUS + 5;
  k.z = 0;
  k.speed = 20;
  stepKartBattlePhysics(k, { ...NO_INPUT, throttle: true }, '150cc', 1 / 60);
  assert.ok(Math.hypot(k.x, k.z) <= BATTLE_ARENA_RADIUS);

  const b1 = { ...k, id: 1, battleBalloons: 1, battleScore: 5, coins: 2, shineHoldSec: 12 };
  const b2 = { ...k, id: 2, battleBalloons: 3, battleScore: 1, coins: 9, shineHoldSec: 4 };
  assert.equal(sortKartsForBattle([b1, b2], 'balloon')[0].id, 2);
  assert.equal(sortKartsForBattle([b1, b2], 'coins')[0].id, 2);
  assert.equal(sortKartsForBattle([b1, b2], 'shine')[0].id, 1);
  assert.equal(sortKartsForBattle([b1, b2], 'bob-omb')[0].id, 1);
});

test('autoThrottle defaults to false, guardrail clamps strictly inside visual rail, and obstacles deflect with cooldown', () => {
  // Default autoThrottle must be false (joystick-driven by default)
  const fresh = createDefaultCareer();
  assert.equal(fresh.autoThrottle, false);

  // Guardrail containment on flat circuit (guardrails visually at roadHalfWidth + OFFROAD_RAIL_OFFSET = +9.2m)
  const stadium = getCircuitById('stadium');
  const samples = buildTrackSamples(stadium, 260);
  const k = createInitialKartState({
    id: 0, name: 'P1', isHuman: true, playerSlot: 0, characterId: 'maya',
    personality: 'line', kartId: 'falcon', paintHex: '#fff', accentHex: '#fff',
    startSample: samples[30], row: 0, colOffset: 0,
  });
  const s30 = samples[30];
  // Aim kart straight outward toward right guardrail across wide off-road shoulder at high speed
  k.x = s30.x + s30.rx * (stadium.roadHalfWidth + GUARDRAIL_WALL_PAD + 0.5);
  k.z = s30.z + s30.rz * (stadium.roadHalfWidth + GUARDRAIL_WALL_PAD + 0.5);
  k.heading = Math.atan2(-s30.rx, -s30.rz);
  k.speed = 32;
  for (let i = 0; i < 10; i++) {
    stepKartPhysics(k, { ...NO_INPUT, throttle: true }, samples, stadium, '150cc', 3, i / 60, 1 / 60);
  }
  const nearest = findNearestTrackSample(samples, k.x, k.z);
  assert.ok(
    nearest.distXZ <= stadium.roadHalfWidth + GUARDRAIL_WALL_PAD + 0.1,
    `Kart must stay cleanly inside visual rail (+${OFFROAD_RAIL_OFFSET}), got lateral offset ${nearest.distXZ.toFixed(2)} vs roadHalfWidth ${stadium.roadHalfWidth}`
  );

  // Pack hit right against the rail must remain clamped inside wallLimit after re-clamp
  const heavy = createInitialKartState({
    id: 1, name: 'REX', isHuman: false, playerSlot: 1, characterId: 'rex',
    personality: 'aggressive', kartId: 'titan-quad', paintHex: '#fff', accentHex: '#fff',
    startSample: s30, row: 0, colOffset: 0,
  });
  k.x = s30.x + s30.rx * (stadium.roadHalfWidth + GUARDRAIL_WALL_PAD - 0.05);
  k.z = s30.z + s30.rz * (stadium.roadHalfWidth + GUARDRAIL_WALL_PAD - 0.05);
  heavy.x = s30.x + s30.rx * (stadium.roadHalfWidth + GUARDRAIL_WALL_PAD - 1.3);
  heavy.z = s30.z + s30.rz * (stadium.roadHalfWidth + GUARDRAIL_WALL_PAD - 1.3);
  resolveKartCollisions([k, heavy]);
  clampKartInsideGuardrail(k, samples, stadium);
  const afterPack = findNearestTrackSample(samples, k.x, k.z);
  assert.ok(
    afterPack.distXZ <= stadium.roadHalfWidth + GUARDRAIL_WALL_PAD + 0.1,
    `Pack hit must never embed kart into guardrail, got lateral offset ${afterPack.distXZ.toFixed(2)}`
  );

  // Joystick analog throttle accelerates, releasing coasts down smoothly with natural inertia
  const j = createInitialKartState({
    id: 0, name: 'P1', isHuman: true, playerSlot: 0, characterId: 'maya',
    personality: 'line', kartId: 'falcon', paintHex: '#fff', accentHex: '#fff',
    startSample: samples[0], row: 0, colOffset: 0,
  });
  for (let i = 0; i < 60; i++) {
    stepKartPhysics(j, { ...NO_INPUT, throttle: true, throttleAnalog: 0.9 }, samples, stadium, '150cc', 3, i / 60, 1 / 60);
  }
  const peakSpeed = j.speed;
  assert.ok(peakSpeed > 18, `Analog joystick throttle should accelerate, got ${peakSpeed.toFixed(2)}`);
  for (let i = 0; i < 27; i++) {
    stepKartPhysics(j, { ...NO_INPUT, throttle: false, throttleAnalog: 0 }, samples, stadium, '150cc', 3, 1 + i / 60, 1 / 60);
  }
  assert.ok(
    j.speed > peakSpeed * 0.6,
    `Kart should keep smooth inertia after 0.45s coasting (${j.speed.toFixed(2)} vs ${peakSpeed.toFixed(2)})`
  );
  for (let i = 0; i < 63; i++) {
    stepKartPhysics(j, { ...NO_INPUT, throttle: false, throttleAnalog: 0 }, samples, stadium, '150cc', 3, 1.45 + i / 60, 1 / 60);
  }
  assert.ok(
    j.speed < peakSpeed * 0.45,
    `Releasing joystick should eventually coast down (${j.speed.toFixed(2)} vs ${peakSpeed.toFixed(2)})`
  );

  // Moderate steering must NOT hijack the kart into auto-drift
  const steerKart = createInitialKartState({
    id: 0, name: 'P1', isHuman: true, playerSlot: 0, characterId: 'maya',
    personality: 'line', kartId: 'falcon', paintHex: '#fff', accentHex: '#fff',
    startSample: samples[10], row: 0, colOffset: 0,
  });
  steerKart.speed = 26;
  for (let i = 0; i < 45; i++) {
    stepKartPhysics(steerKart, { ...NO_INPUT, throttle: true, steerAnalog: 0.45 }, samples, stadium, '150cc', 3, i / 60, 1 / 60);
  }
  assert.equal(steerKart.drifting, false, 'moderate steering should stay smooth without forcing auto-drift');

  // On-track obstacle deflection & cooldown (prevent sticking and chained spinouts)
  const canyon = getCircuitById('canyon');
  const cSamples = buildTrackSamples(canyon, 260);
  const boulder = canyon.obstacles.find((o) => o.kind === 'boulder') ?? canyon.obstacles[0];
  assert.ok(boulder, 'canyon should have at least one obstacle');
  const os = sampleTrackAtT(cSamples, boulder.t);
  const ox = os.x + os.rx * boulder.lateralOffset;
  const oz = os.z + os.rz * boulder.lateralOffset;
  const oKart = createInitialKartState({
    id: 0, name: 'P1', isHuman: true, playerSlot: 0, characterId: 'zoe',
    personality: 'line', kartId: 'viper-moto', paintHex: '#fff', accentHex: '#fff',
    startSample: os, row: 0, colOffset: 0,
  });
  oKart.x = ox - os.tx * 1.2;
  oKart.z = oz - os.tz * 1.2;
  oKart.y = os.y;
  oKart.heading = computeTrackHeading(os);
  oKart.speed = 26;
  const ev = stepKartPhysics(oKart, { ...NO_INPUT, throttle: true }, cSamples, canyon, '150cc', 3, 5, 1 / 60);
  const distAfter = Math.hypot(oKart.x - ox, oKart.z - oz);
  assert.ok(distAfter >= 2.3, `Obstacle collision must push kart cleanly outside radius, got ${distAfter.toFixed(2)}`);
  assert.ok(oKart.obstacleCooldown > 0, 'Obstacle collision should start obstacleCooldown');
  assert.ok(ev.wallHit >= 0);

  // Every character's vehicle paint must match their own suit/helmet signature colors
  for (const ch of CHARACTERS) {
    const paint = getCharacterPaint(ch.id);
    assert.equal(paint.hex, ch.suitHex, `Vehicle body color for ${ch.id} must match suitHex`);
    assert.equal(paint.accentHex, ch.helmetHex, `Vehicle accent color for ${ch.id} must match helmetHex`);
  }
});

test('all 6 vehicle archetypes are balanced (42-43 total), mountain circuits define tunnels, off-road dunes oscillate, and AI auto-recovers from wall stall', () => {
  for (const kc of KART_CHASSIS) {
    const s = kc.stats;
    const total = s.topSpeed + s.accel + s.handling + s.drift + s.weight + s.offroad;
    assert.ok(total >= 42 && total <= 43, `Vehicle ${kc.id} stat total should be 42-43, got ${total}`);
  }

  for (const cid of ['canyon', 'alpine', 'volcano']) {
    const c = getCircuitById(cid);
    assert.ok(c.tunnelZones && c.tunnelZones.length >= 2, `Circuit ${cid} should include illuminated tunnelZones`);
  }

  const canyon = getCircuitById('canyon');
  const samples = buildTrackSamples(canyon, 240);
  const hCenter = sampleOffroadHeightOffset(canyon.roadHalfWidth, canyon.roadHalfWidth, samples[20], 1, 'canyon');
  const hMid = sampleOffroadHeightOffset(canyon.roadHalfWidth + 4.5, canyon.roadHalfWidth, samples[20], 1, 'canyon');
  assert.equal(hCenter, 0);
  assert.ok(Math.abs(hMid) > 0, 'off-road dune height offset should undulate cleanly across wide shoulder');

  // AI pinned near outer rail at 0 speed triggers reverse/unwedge maneuver cleanly
  const bot = createInitialKartState({
    id: 2, name: 'BOT', isHuman: false, playerSlot: 2, characterId: 'soren',
    personality: 'line', kartId: 'falcon', paintHex: '#10b981', accentHex: '#fff',
    startSample: samples[40], row: 0, colOffset: 0,
  });
  bot.x = samples[40].x + samples[40].rx * (canyon.roadHalfWidth + 6.5);
  bot.z = samples[40].z + samples[40].rz * (canyon.roadHalfWidth + 6.5);
  bot.speed = 0.5;
  for (let i = 0; i < 75; i++) {
    stepKartPhysics(bot, { ...NO_INPUT, throttle: true }, samples, canyon, '150cc', 3, i / 60, 1 / 60);
    bot.speed = 0.5; // simulate pinned against wall
  }
  assert.ok(bot.aiRecoverTimer > 0, 'AI stuck near wall should enter reverse/unwedge recovery');
  const recInput = buildAiControlInput(bot, samples, '150cc', 0, 1 / 60);
  assert.equal(recInput.brake, true, 'AI in stuck recovery should reverse away from guardrail');
});


