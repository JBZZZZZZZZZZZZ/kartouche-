import test from 'node:test';
import assert from 'node:assert/strict';
import { CIRCUITS, getCircuitById } from './catalog';
import {
  allocateDevices,
  buildTrackSamples,
  calculateTrackDistance,
  computeCombinedStats,
  computeMinimapPoints,
  computeTrackHeading,
  findNearestTrackSample,
} from './trackMath';
import { CUPS, MAX_RACE_COINS } from './catalog';
import {
  advanceKartItemQueue,
  BATTLE_ARENA_RADIUS,
  computeBaseTopSpeedFromStats,
  createInitialKartState,
  evaluateMedal,
  evaluateStartBoost,
  getDriftReleaseBoost,
  getDriftTier,
  grantItemToKart,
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

test('all 6 circuits are substantially elongated (>1200m) with valid splines and minimaps', () => {
  for (const c of CIRCUITS) {
    const samples = buildTrackSamples(c, 360);
    assert.equal(samples.length, 360);
    const length = calculateTrackDistance(samples);
    assert.ok(length > 1200, `Circuit ${c.id} should be elongated (>1200m), got ${length.toFixed(0)}m`);
    const mini = computeMinimapPoints(samples);
    assert.ok(mini.points.length >= 25);
    for (const p of mini.points) {
      assert.ok(p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100);
    }
  }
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

test('combined vehicle + character stats differentiate heavy tanks from light drifters', () => {
  const heavyTank = computeCombinedStats('titan-quad', 'rex');
  const lightMoto = computeCombinedStats('viper-moto', 'zoe');
  assert.ok(heavyTank.weight > lightMoto.weight + 4);
  assert.ok(lightMoto.handling > heavyTank.handling + 4);
  assert.ok(lightMoto.drift > heavyTank.drift + 4);
});

test('mass-weighted collision pushes light moto farther than heavy quad', () => {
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
  quad.x = samples[10].x;
  quad.z = samples[10].z;
  moto.x = quad.x + 0.8;
  moto.z = quad.z;
  const qStart = quad.x;
  const mStart = moto.x;

  const hits = resolveKartCollisions([quad, moto]);
  assert.equal(hits.length, 1);
  const quadDelta = Math.abs(quad.x - qStart);
  const motoDelta = Math.abs(moto.x - mStart);
  assert.ok(motoDelta > quadDelta * 2, `Moto should move farther (${motoDelta.toFixed(2)} vs ${quadDelta.toFixed(2)})`);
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
  assert.equal(evaluateMedal(118, canyon, '150cc'), 'platinum');
  assert.equal(evaluateMedal(136, canyon, '150cc'), 'gold');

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

  // Double item queue + rear guard
  assert.equal(grantItemToKart(k, 'banana'), true);
  assert.equal(isRearGuardItem(k.item), true);
  assert.equal(grantItemToKart(k, 'star'), true);
  assert.equal(grantItemToKart(k, 'mushroom'), false);
  assert.equal(k.secondaryItem, 'star');
  advanceKartItemQueue(k);
  assert.equal(k.item, 'star');
  assert.equal(k.secondaryItem, null);
  assert.equal(isRearGuardItem(k.item), false);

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
