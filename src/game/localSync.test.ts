import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advanceHostToSplitChoice,
  applyDeviceChoice,
  applyPlayerUpdate,
  buildCareerFromLiveRoom,
  canDeviceSplitInRoom,
  createInitialLiveRoom,
  removeLiveDevice,
  setLiveModeSettings,
  upsertLiveDevice,
} from './liveRoom';
import {
  detectLocalTransport,
  encodeSyncPacket,
  LocalSyncClient,
  LocalPeerSessionState,
  NATIVE_CONNECTED_EVENT,
  NATIVE_PEER_COUNT_EVENT,
  NATIVE_PACKET_EVENT,
  parseSyncPacket,
  SYNC_PROTOCOL_VERSION,
  type ItemEventSyncPacket,
  type KartoucheNativeBridge,
} from './localSync';
import { createDefaultCareer } from './save';

test('parseSyncPacket validates room code, schema, and rejects malformed payloads', () => {
  const valid = encodeSyncPacket({
    type: 'kart:state',
    roomCode: 'VOL404',
    senderId: 'dev_a',
    seq: 12,
    playerSlot: 1,
    x: 10.5,
    y: 0.2,
    z: -42.1,
    heading: 1.57,
    speed: 44.2,
    drifting: true,
    driftTier: 2,
    boosting: false,
    lap: 1,
    coins: 7,
    battleBalloons: 3,
    item: 'mushroom',
  });

  const parsed = parseSyncPacket(valid, 'VOL404');
  assert.ok(parsed && parsed.type === 'kart:state');
  assert.equal(parsed.coins, 7);

  // Optional motorcycle pose fields are accepted from new peers and remain backward-compatible.
  const wheeliePayload = { ...(JSON.parse(valid) as Record<string, unknown>), wheelieAngle: 0.31, trickAnimTimer: 0.42 };
  const wheeliePacket = parseSyncPacket(JSON.stringify(wheeliePayload), 'VOL404');
  assert.ok(wheeliePacket && wheeliePacket.type === 'kart:state');
  assert.equal(wheeliePacket.wheelieAngle, 0.31);
  assert.equal(wheeliePacket.trickAnimTimer, 0.42);
  assert.equal(parseSyncPacket(JSON.stringify({ ...wheeliePayload, fallen: true }), 'VOL404')?.type, 'kart:state');
  assert.equal(
    parseSyncPacket(JSON.stringify({ ...wheeliePayload, wheelieAngle: 2.5 }), 'VOL404'),
    null
  );

  const hello = parseSyncPacket(
    JSON.stringify({
      type: 'peer:hello',
      roomCode: 'VOL404',
      senderId: 'dev_a',
      seq: 1,
      name: 'Alex',
      deviceIndex: 1,
      protocolVersion: 2,
    }),
    'VOL404'
  );
  assert.ok(hello && hello.type === 'peer:hello');
  assert.equal(hello.protocolVersion, 2);
  assert.equal(
    parseSyncPacket(
      JSON.stringify({
        type: 'peer:hello',
        roomCode: 'VOL404',
        senderId: 'dev_a',
        seq: 1,
        name: 'Alex',
        deviceIndex: 1,
        protocolVersion: 'two',
      }),
      'VOL404'
    ),
    null
  );
  const prepare = parseSyncPacket(
    JSON.stringify({
      type: 'race:prepare',
      roomCode: 'VOL404',
      senderId: 'dev_host',
      seq: 2,
      raceId: 'race_one',
      circuitId: 'solar-canyon',
      mode: 'grand-prix',
      engineClass: '150cc',
      lapsCount: 3,
      startAtEpochMs: 0,
    }),
    'VOL404'
  );
  assert.ok(prepare && prepare.type === 'race:prepare');
  assert.equal(prepare.raceId, 'race_one');
  const legacyStart = parseSyncPacket(
    JSON.stringify({
      type: 'race:start',
      roomCode: 'VOL404',
      senderId: 'old_host',
      seq: 3,
      circuitId: 'solar-canyon',
      mode: 'grand-prix',
      engineClass: '150cc',
      lapsCount: 3,
      startAtEpochMs: 1200,
    }),
    'VOL404'
  );
  assert.ok(legacyStart && legacyStart.type === 'race:start');

  // Wrong room code must be rejected
  assert.equal(parseSyncPacket(valid, 'OTHER1'), null);

  // Corrupt JSON / missing fields / oversized payload must be rejected
  assert.equal(parseSyncPacket('{bad json', 'VOL404'), null);
  assert.equal(parseSyncPacket(JSON.stringify({ type: 'kart:state', roomCode: 'VOL404' }), 'VOL404'), null);
  assert.equal(parseSyncPacket('x'.repeat(9000), 'VOL404'), null);
});

test('LocalPeerSessionState tracks peer presence, ignores self, and deduplicates item events', () => {
  const state = new LocalPeerSessionState('dev_local', 'AERO99');

  // Self packet ignored
  const selfRes = state.applyPacket(
    { type: 'peer:hello', roomCode: 'AERO99', senderId: 'dev_local', seq: 1, name: 'Moi', deviceIndex: 0 },
    1000
  );
  assert.equal(selfRes.accepted, false);
  assert.equal(state.getPeers().length, 0);

  // Remote peer joins
  const joinRes = state.applyPacket(
    { type: 'peer:hello', roomCode: 'AERO99', senderId: 'dev_b', seq: 1, name: 'Alex', deviceIndex: 1 },
    1000
  );
  assert.equal(joinRes.accepted, true);
  assert.equal(state.getPeers().length, 1);
  assert.equal(state.getPeers()[0].name, 'Alex');

  // Duplicate item event rejected idempotently
  const itemEvt: ItemEventSyncPacket = {
    type: 'item:event',
    roomCode: 'AERO99',
    senderId: 'dev_b',
    seq: 2,
    eventId: 'evt_shell_42',
    playerSlot: 1,
    item: 'shell',
    x: 4,
    y: 0,
    z: 9,
    heading: 0,
  };
  assert.equal(state.applyPacket(itemEvt, 1200).accepted, true);
  const dup = state.applyPacket(itemEvt, 1250);
  assert.equal(dup.accepted, false);
  assert.equal(dup.duplicateEvent, true);

  const hit = {
    type: 'item:hit' as const,
    roomCode: 'AERO99',
    senderId: 'dev_b',
    seq: 3,
    eventId: 'evt_shell_42:1',
    sourceEventId: 'evt_shell_42',
    ownerSlot: 1,
    targetSlot: 0,
    item: 'shell' as const,
    x: 4,
    y: 0,
    z: 9,
  };
  assert.equal(state.applyPacket(hit, 1260).accepted, true);
  assert.equal(state.applyPacket(hit, 1270).duplicateEvent, true);

  // Rate limiter enforces 50ms interval
  assert.equal(state.canSendState(1000, 50), true);
  assert.equal(state.canSendState(1020, 50), false);
  assert.equal(state.canSendState(1060, 50), true);

  // Stale peer pruned cleanly
  assert.equal(state.pruneStalePeers(8000, 6000).length, 0);
});

test('detectLocalTransport honestly reports offline-only when no native Bluetooth bridge is injected', () => {
  const detected = detectLocalTransport();
  assert.equal(detected.transport, 'offline-only');
  assert.equal(detected.nativeProtocol, null);

  // Verify native contract shape when mocked by a Capacitor shell
  const prevWindow = (globalThis as { window?: unknown }).window;
  const mockBridge: KartoucheNativeBridge = {
    transport: 'nearby-connections',
    startHost: () => {},
    startJoin: () => {},
    send: () => {},
    disconnect: () => {},
  };
  (globalThis as { window?: { KartoucheNativeBridge?: KartoucheNativeBridge } }).window = {
    KartoucheNativeBridge: mockBridge,
  };
  try {
    const withBridge = detectLocalTransport();
    assert.equal(withBridge.transport, 'native-nearby');
    assert.equal(withBridge.nativeProtocol, 'nearby-connections');
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('LocalSyncClient keeps legacy peers in limited mode and enables v2 features after negotiation', async () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const sentPackets: string[] = [];
  const mockBridge: KartoucheNativeBridge = {
    transport: 'nearby-connections',
    startHost: () => {},
    startJoin: () => {},
    send: (packet) => sentPackets.push(packet),
    disconnect: () => {},
  };
  const mockWindow = Object.assign(new EventTarget(), {
    KartoucheNativeBridge: mockBridge,
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  });
  const emit = (type: string, detail?: string) => {
    const event = new Event(type);
    if (detail !== undefined) Object.defineProperty(event, 'detail', { value: detail });
    mockWindow.dispatchEvent(event);
  };

  (globalThis as { window?: unknown }).window = mockWindow;
  const client = new LocalSyncClient('AERO99', 'dev_local');
  try {
    assert.equal(await client.host('Host', 0), true);
    // Android dispatches the exact peer count before the connected event.
    // The connected event must not increment that already-reported value to 2.
    emit(NATIVE_PEER_COUNT_EVENT, '1');
    emit(NATIVE_CONNECTED_EVENT);
    assert.equal(client.getSnapshot().nativePeerCount, 1);
    emit(
      NATIVE_PACKET_EVENT,
      JSON.stringify({
        type: 'peer:hello',
        roomCode: 'AERO99',
        senderId: 'old_peer',
        seq: 1,
        name: 'Old app',
        deviceIndex: 1,
      })
    );
    assert.equal(client.getSnapshot().protocolReady, true);
    assert.equal(client.getSnapshot().legacyPeerCount, 1);
    assert.equal(client.getSnapshot().supportsAuthoritativeItemHits, false);
    assert.equal(
      client.send({
        type: 'live:ping',
        roomCode: 'AERO99',
        senderId: client.getLocalPeerId(),
        seq: client.nextSeq(),
        clientSentMs: Date.now(),
      }),
      true
    );

    emit(
      NATIVE_PACKET_EVENT,
      JSON.stringify({
        type: 'peer:hello',
        roomCode: 'AERO99',
        senderId: 'old_peer',
        seq: 2,
        name: 'Updated app',
        deviceIndex: 1,
        protocolVersion: SYNC_PROTOCOL_VERSION,
      })
    );
    assert.equal(client.getSnapshot().protocolReady, true);
    assert.equal(client.getSnapshot().legacyPeerCount, 0);
    assert.equal(client.getSnapshot().supportsAuthoritativeItemHits, true);
    assert.equal(client.getSnapshot().lastError, null);
    assert.equal(
      client.send({
        type: 'live:ping',
        roomCode: 'AERO99',
        senderId: client.getLocalPeerId(),
        seq: client.nextSeq(),
        clientSentMs: Date.now(),
      }),
      true
    );
    assert.ok(sentPackets.some((raw) => JSON.parse(raw).protocolVersion === SYNC_PROTOCOL_VERSION));
  } finally {
    await client.disconnect();
    client.dispose();
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('canSendState throttles independently per local player slot', () => {
  const state = new LocalPeerSessionState('dev_split', 'DUO777');
  assert.equal(state.canSendState(1000, 50, '1'), true);
  assert.equal(state.canSendState(1000, 50, '2'), true);
  assert.equal(state.canSendState(1020, 50, '1'), false);
  assert.equal(state.canSendState(1020, 50, '2'), false);
  assert.equal(state.canSendState(1055, 50, '1'), true);
  assert.equal(state.canSendState(1055, 50, '2'), true);
});

test('LocalPeerSessionState deduplicates repeated race:start bursts by raceId', () => {
  const state = new LocalPeerSessionState('dev_guest', 'VOL404');
  const startPkt = {
    type: 'race:start' as const,
    roomCode: 'VOL404',
    senderId: 'dev_host',
    seq: 1,
    raceId: 'race_abc_123',
    circuitId: 'solar-canyon',
    mode: 'grand-prix' as const,
    engineClass: '150cc' as const,
    lapsCount: 3,
    startAtEpochMs: 123456,
  };
  assert.equal(state.applyPacket(startPkt, 1000).accepted, true);
  const dup = state.applyPacket({ ...startPkt, seq: 2 }, 1180);
  assert.equal(dup.accepted, false);
  assert.equal(dup.duplicateEvent, true);
});

test('LocalPeerSessionState also deduplicates legacy race:start packets without a raceId', () => {
  const state = new LocalPeerSessionState('dev_guest', 'VOL404');
  const legacyStart = {
    type: 'race:start' as const,
    roomCode: 'VOL404',
    senderId: 'old_host',
    seq: 1,
    circuitId: 'solar-canyon',
    mode: 'grand-prix' as const,
    engineClass: '150cc' as const,
    lapsCount: 3,
    startAtEpochMs: 123456,
  };
  assert.equal(state.applyPacket(legacyStart, 1000).accepted, true);
  const duplicate = state.applyPacket({ ...legacyStart, seq: 2 }, 1100);
  assert.equal(duplicate.accepted, false);
  assert.equal(duplicate.duplicateEvent, true);
});

test('Live room enforces host-only mode flow -> independent split -> all players ready', () => {
  let room = createInitialLiveRoom(
    'LIVE22',
    'host_1',
    'Marie',
    {
      mode: 'grand-prix',
      battleVariant: 'balloon',
      selectedCupId: 'soleil',
      circuitId: 'solar-canyon',
      engineClass: '150cc',
      lapsCount: 3,
    },
    1000
  );

  // 2 more phones join (3 phones total)
  room = upsertLiveDevice(room, 'guest_2', 'Alex', false, 1100);
  room = upsertLiveDevice(room, 'guest_3', 'Sam', false, 1200);
  assert.equal(room.devices.length, 3);
  assert.equal(room.phase, 'mode-select');

  // Host changes mode to battle
  room = setLiveModeSettings(room, { mode: 'battle', battleVariant: 'shine' }, 1300);
  assert.equal(room.mode, 'battle');
  assert.equal(room.battleVariant, 'shine');

  // Host advances to per-device split choice
  room = advanceHostToSplitChoice(room, 1400);
  assert.equal(room.phase, 'split-choice');
  assert.equal(canDeviceSplitInRoom(room, 'guest_2'), true);

  // Phone 2 chooses 2P split and confirms; Phone 1 & 3 choose 1P and confirm
  let step = applyDeviceChoice(room, 'guest_2', 2, true);
  room = step.room;
  assert.equal(step.advancedToPlayerSelect, false);

  step = applyDeviceChoice(room, 'host_1', 1, true);
  room = step.room;
  assert.equal(step.advancedToPlayerSelect, false);

  // Last phone confirms -> automatically transitions to player-select with contiguous slots!
  step = applyDeviceChoice(room, 'guest_3', 1, true);
  room = step.room;
  assert.equal(step.advancedToPlayerSelect, true);
  assert.equal(room.phase, 'player-select');
  assert.equal(room.players.length, 4);
  assert.deepEqual(
    room.devices.map((d) => d.playerSlots),
    [[0], [1, 2], [3]]
  );

  // Build local career for phone 2 -> must control slots [1, 2] on myDeviceIndex 1
  const guest2Career = buildCareerFromLiveRoom(createDefaultCareer(), room, 'guest_2');
  assert.equal(guest2Career.multiDevice.totalPlayers, 4);
  assert.equal(guest2Career.multiDevice.totalDevices, 3);
  assert.equal(guest2Career.multiDevice.myDeviceIndex, 1);
  assert.deepEqual(guest2Career.multiDevice.devices[1].playerSlots, [1, 2]);
  assert.equal(guest2Career.multiDevice.devices[1].split, true);

  // Ready flow: only triggers allReady once ALL 4 players are ready
  let pStep = applyPlayerUpdate(room, 'host_1', 0, { ready: true });
  room = pStep.room;
  assert.equal(pStep.allReady, false);

  pStep = applyPlayerUpdate(room, 'guest_2', 0, { name: 'AlexPro', ready: true });
  room = pStep.room;
  assert.equal(pStep.allReady, false);

  pStep = applyPlayerUpdate(room, 'guest_2', 1, { ready: true });
  room = pStep.room;
  assert.equal(pStep.allReady, false);

  pStep = applyPlayerUpdate(room, 'guest_3', 0, { ready: true });
  room = pStep.room;
  assert.equal(pStep.allReady, true);

  // Removing a disconnected device re-packs slots cleanly
  room = removeLiveDevice(room, 'guest_2');
  assert.equal(room.devices.length, 2);
  assert.deepEqual(
    room.devices.map((d) => d.playerSlots),
    [[0], [1]]
  );
  assert.equal(room.players.length, 2);
});

test('parseSyncPacket accepts new live room, race:finish and battle:state packets', () => {
  const devChoice = encodeSyncPacket({
    type: 'live:device-choice',
    roomCode: 'LIVE22',
    senderId: 'guest_2',
    seq: 4,
    splitCount: 2,
    confirmed: true,
    label: 'Alex',
  });
  const parsedChoice = parseSyncPacket(devChoice, 'LIVE22');
  assert.ok(parsedChoice && parsedChoice.type === 'live:device-choice');
  assert.equal(parsedChoice.splitCount, 2);

  const finishPkt = encodeSyncPacket({
    type: 'race:finish',
    roomCode: 'LIVE22',
    senderId: 'guest_2',
    seq: 18,
    playerSlot: 1,
    finishTimeSec: 54.32,
  });
  const parsedFinish = parseSyncPacket(finishPkt, 'LIVE22');
  assert.ok(parsedFinish && parsedFinish.type === 'race:finish');
  assert.equal(parsedFinish.finishTimeSec, 54.32);

  const battlePkt = encodeSyncPacket({
    type: 'battle:state',
    roomCode: 'LIVE22',
    senderId: 'host_1',
    seq: 25,
    shineHolderSlot: 2,
    shineX: 12.4,
    shineZ: -5.1,
    battleTimeLeft: 64.5,
  });
  const parsedBattle = parseSyncPacket(battlePkt, 'LIVE22');
  assert.ok(parsedBattle && parsedBattle.type === 'battle:state');
  assert.equal(parsedBattle.shineHolderSlot, 2);
});
