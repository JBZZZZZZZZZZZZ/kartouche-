import { CHARACTERS, KART_CHASSIS } from './catalog';
import type {
  BattleVariant,
  CareerSave,
  CupId,
  DeviceSeat,
  EngineClass,
  LiveDeviceState,
  LiveLobbyMode,
  LivePlayerSlotState,
  LiveRoomState,
  MultiDeviceConfig,
  PlayerConfig,
} from './types';

export const MAX_LIVE_PLAYERS = 6;

const DEFAULT_CHAR_IDS = CHARACTERS.map((c) => c.id);
const DEFAULT_KART_IDS = KART_CHASSIS.map((k) => k.id);

export function createInitialLiveRoom(
  roomCode: string,
  hostPeerId: string,
  hostLabel: string,
  defaults: {
    mode?: LiveLobbyMode;
    battleVariant: BattleVariant;
    selectedCupId: CupId;
    circuitId: string;
    engineClass: EngineClass;
    lapsCount: number;
  },
  nowMs = Date.now()
): LiveRoomState {
  const hostDevice: LiveDeviceState = {
    peerId: hostPeerId,
    deviceIndex: 0,
    label: (hostLabel || 'Hôte').slice(0, 18),
    isHost: true,
    splitCount: 1,
    splitConfirmed: false,
    playerSlots: [0],
    lastSeenMs: nowMs,
  };
  return {
    version: 1,
    roomCode,
    hostPeerId,
    phase: 'mode-select',
    mode: defaults.mode ?? 'grand-prix',
    battleVariant: defaults.battleVariant,
    selectedCupId: defaults.selectedCupId,
    circuitId: defaults.circuitId,
    engineClass: defaults.engineClass,
    lapsCount: defaults.lapsCount,
    devices: [hostDevice],
    players: [],
    updatedAtMs: nowMs,
  };
}

/**
 * Recomputes contiguous, non-overlapping human player slots (0..5) across all connected devices.
 * Respects a hard ceiling of 6 human players across all phones.
 */
export function allocateLivePlayerSlots(devices: LiveDeviceState[]): LiveDeviceState[] {
  let cursor = 0;
  return devices.map((dev, idx) => {
    const remaining = Math.max(0, MAX_LIVE_PLAYERS - cursor);
    const wanted = dev.splitCount === 2 ? 2 : 1;
    const count = Math.min(wanted, remaining);
    const slots: number[] = [];
    for (let i = 0; i < count; i++) {
      slots.push(cursor);
      cursor += 1;
    }
    return {
      ...dev,
      deviceIndex: idx,
      splitCount: count === 2 ? 2 : 1,
      playerSlots: slots,
    };
  });
}

export function getTotalLivePlayersRequested(devices: LiveDeviceState[]): number {
  return devices.reduce((sum, d) => sum + (d.splitCount === 2 ? 2 : 1), 0);
}

export function canDeviceSplitInRoom(room: LiveRoomState, peerId: string): boolean {
  const otherPlayers = room.devices
    .filter((d) => d.peerId !== peerId)
    .reduce((sum, d) => sum + (d.splitCount === 2 ? 2 : 1), 0);
  return otherPlayers + 2 <= MAX_LIVE_PLAYERS;
}

export function areAllLiveDevicesSplitConfirmed(room: LiveRoomState): boolean {
  return room.devices.length >= 1 && room.devices.every((d) => d.splitConfirmed);
}

export function areAllLivePlayersReady(room: LiveRoomState): boolean {
  return room.players.length >= 1 && room.players.every((p) => p.ready);
}

function buildPlayersFromDevices(
  devices: LiveDeviceState[],
  existingPlayers: LivePlayerSlotState[],
  fallbackCareerPlayers?: PlayerConfig[]
): LivePlayerSlotState[] {
  const byPeerAndSlotOffset = new Map<string, LivePlayerSlotState>();
  const existingBySlot = new Map<number, LivePlayerSlotState>();
  for (const p of existingPlayers) {
    existingBySlot.set(p.slot, p);
  }
  for (const dev of devices) {
    const prevForDev = existingPlayers.filter((p) => p.peerId === dev.peerId);
    prevForDev.forEach((p, offset) => {
      byPeerAndSlotOffset.set(`${dev.peerId}:${offset}`, p);
    });
  }

  const next: LivePlayerSlotState[] = [];
  for (const dev of devices) {
    dev.playerSlots.forEach((slot, offset) => {
      const prev = byPeerAndSlotOffset.get(`${dev.peerId}:${offset}`) ?? existingBySlot.get(slot);
      const careerFallback = fallbackCareerPlayers?.[slot];
      const defaultChar = DEFAULT_CHAR_IDS[slot % DEFAULT_CHAR_IDS.length] ?? 'nova';
      const defaultKart = DEFAULT_KART_IDS[slot % DEFAULT_KART_IDS.length] ?? 'comet-kart';
      const baseName =
        prev?.name?.trim() ||
        (offset === 0 ? dev.label.trim() : `${dev.label.trim().slice(0, 10)} 2`) ||
        careerFallback?.name ||
        `Joueur ${slot + 1}`;
      next.push({
        slot,
        peerId: dev.peerId,
        name: baseName.slice(0, 14),
        characterId: prev?.characterId ?? careerFallback?.characterId ?? defaultChar,
        kartId: prev?.kartId ?? careerFallback?.kartId ?? defaultKart,
        ready: false,
      });
    });
  }
  return next.sort((a, b) => a.slot - b.slot);
}

function bumpVersion(room: LiveRoomState, nowMs: number): LiveRoomState {
  return {
    ...room,
    version: room.version + 1,
    updatedAtMs: nowMs,
  };
}

export function upsertLiveDevice(
  room: LiveRoomState,
  peerId: string,
  label: string,
  isHost: boolean,
  nowMs = Date.now(),
  fallbackCareerPlayers?: PlayerConfig[]
): LiveRoomState {
  const safeLabel = (label || (isHost ? 'Hôte' : 'Invité')).trim().slice(0, 18) || 'Joueur';
  const existingIdx = room.devices.findIndex((d) => d.peerId === peerId);
  if (existingIdx >= 0) {
    const existing = room.devices[existingIdx];
    const labelChanged = existing.label !== safeLabel;
    if (!labelChanged) {
      return room;
    }
    const devices = room.devices.map((d, idx) =>
      idx === existingIdx ? { ...d, label: safeLabel, lastSeenMs: nowMs } : d
    );
    return bumpVersion({ ...room, devices }, nowMs);
  }

  // Prevent exceeding 6 devices total
  if (room.devices.length >= MAX_LIVE_PLAYERS) return room;

  const added: LiveDeviceState = {
    peerId,
    deviceIndex: room.devices.length,
    label: safeLabel,
    isHost,
    splitCount: 1,
    splitConfirmed: false,
    playerSlots: [],
    lastSeenMs: nowMs,
  };
  const allocated = allocateLivePlayerSlots([...room.devices, added]);
  let players = room.players;
  if (room.phase === 'player-select') {
    players = buildPlayersFromDevices(allocated, room.players, fallbackCareerPlayers);
  }
  return bumpVersion(
    {
      ...room,
      devices: allocated,
      players,
    },
    nowMs
  );
}

export function removeLiveDevice(
  room: LiveRoomState,
  peerId: string,
  nowMs = Date.now()
): LiveRoomState {
  if (!room.devices.some((d) => d.peerId === peerId)) return room;
  const remaining = room.devices.filter((d) => d.peerId !== peerId);
  const allocated = allocateLivePlayerSlots(remaining);
  const players = room.players
    .filter((p) => p.peerId !== peerId)
    .map((p) => {
      const dev = allocated.find((d) => d.peerId === p.peerId);
      if (!dev) return p;
      const oldDev = room.devices.find((d) => d.peerId === p.peerId);
      const offset = oldDev ? Math.max(0, oldDev.playerSlots.indexOf(p.slot)) : 0;
      const newSlot = dev.playerSlots[offset] ?? dev.playerSlots[0] ?? p.slot;
      return { ...p, slot: newSlot };
    })
    .sort((a, b) => a.slot - b.slot);

  return bumpVersion(
    {
      ...room,
      devices: allocated,
      players,
    },
    nowMs
  );
}

export function setLiveModeSettings(
  room: LiveRoomState,
  patch: Partial<Pick<LiveRoomState, 'mode' | 'battleVariant' | 'selectedCupId' | 'circuitId' | 'engineClass' | 'lapsCount'>>,
  nowMs = Date.now()
): LiveRoomState {
  if (room.phase !== 'mode-select' && room.phase !== 'results') return room;
  return bumpVersion(
    {
      ...room,
      ...patch,
    },
    nowMs
  );
}

export function advanceHostToSplitChoice(
  room: LiveRoomState,
  nowMs = Date.now()
): LiveRoomState {
  const devices = allocateLivePlayerSlots(
    room.devices.map((d) => ({
      ...d,
      splitConfirmed: false,
    }))
  );
  return bumpVersion(
    {
      ...room,
      phase: 'split-choice',
      devices,
      players: room.players.map((p) => ({ ...p, ready: false })),
    },
    nowMs
  );
}

export function returnLiveRoomToModeSelect(
  room: LiveRoomState,
  nowMs = Date.now()
): LiveRoomState {
  const devices = allocateLivePlayerSlots(
    room.devices.map((d) => ({
      ...d,
      splitConfirmed: false,
    }))
  );
  return bumpVersion(
    {
      ...room,
      phase: 'mode-select',
      devices,
      players: room.players.map((p) => ({ ...p, ready: false })),
    },
    nowMs
  );
}

export function applyDeviceChoice(
  room: LiveRoomState,
  peerId: string,
  requestedSplitCount: 1 | 2,
  confirmed: boolean,
  fallbackCareerPlayers?: PlayerConfig[],
  nowMs = Date.now()
): { room: LiveRoomState; advancedToPlayerSelect: boolean } {
  if (room.phase !== 'split-choice') {
    return { room, advancedToPlayerSelect: false };
  }
  const target = room.devices.find((d) => d.peerId === peerId);
  if (!target) return { room, advancedToPlayerSelect: false };

  const safeSplit: 1 | 2 =
    requestedSplitCount === 2 && canDeviceSplitInRoom(room, peerId) ? 2 : 1;

  const updatedDevices = allocateLivePlayerSlots(
    room.devices.map((d) =>
      d.peerId === peerId
        ? { ...d, splitCount: safeSplit, splitConfirmed: confirmed, lastSeenMs: nowMs }
        : d
    )
  );

  let next: LiveRoomState = bumpVersion(
    {
      ...room,
      devices: updatedDevices,
    },
    nowMs
  );

  if (areAllLiveDevicesSplitConfirmed(next)) {
    next = {
      ...next,
      phase: 'player-select',
      players: buildPlayersFromDevices(updatedDevices, room.players, fallbackCareerPlayers),
    };
    return { room: next, advancedToPlayerSelect: true };
  }

  return { room: next, advancedToPlayerSelect: false };
}

export function applyPlayerUpdate(
  room: LiveRoomState,
  peerId: string,
  localIndex: 0 | 1,
  patch: Partial<Pick<LivePlayerSlotState, 'name' | 'characterId' | 'kartId' | 'ready'>>,
  nowMs = Date.now()
): { room: LiveRoomState; allReady: boolean } {
  if (room.phase !== 'player-select') {
    return { room, allReady: false };
  }
  const dev = room.devices.find((d) => d.peerId === peerId);
  if (!dev) return { room, allReady: false };
  const slot = dev.playerSlots[localIndex];
  if (slot === undefined) return { room, allReady: false };

  const safePatch: Partial<LivePlayerSlotState> = {};
  if (typeof patch.name === 'string') {
    const trimmed = patch.name.slice(0, 14);
    if (trimmed.length > 0) safePatch.name = trimmed;
  }
  if (typeof patch.characterId === 'string' && DEFAULT_CHAR_IDS.includes(patch.characterId)) {
    safePatch.characterId = patch.characterId;
  }
  if (typeof patch.kartId === 'string' && DEFAULT_KART_IDS.includes(patch.kartId)) {
    safePatch.kartId = patch.kartId;
  }
  if (typeof patch.ready === 'boolean') {
    safePatch.ready = patch.ready;
  }

  const players = room.players.map((p) =>
    p.slot === slot ? { ...p, ...safePatch } : p
  );
  const next = bumpVersion({ ...room, players }, nowMs);
  return { room: next, allReady: areAllLivePlayersReady(next) };
}

export function buildMultiDeviceFromLiveRoom(
  room: LiveRoomState,
  localPeerId: string
): MultiDeviceConfig {
  const allocated = allocateLivePlayerSlots(room.devices);
  const devices: DeviceSeat[] = allocated.map((d) => ({
    deviceIndex: d.deviceIndex,
    split: d.playerSlots.length >= 2,
    playerSlots: d.playerSlots,
  }));
  const totalPlayers = Math.max(
    1,
    devices.reduce((sum, d) => sum + d.playerSlots.length, 0)
  );
  const myDevIdx = allocated.findIndex((d) => d.peerId === localPeerId);
  return {
    totalPlayers: Math.min(MAX_LIVE_PLAYERS, totalPlayers),
    totalDevices: Math.max(1, devices.length),
    splitDeviceIndices: devices.filter((d) => d.split).map((d) => d.deviceIndex),
    myDeviceIndex: myDevIdx >= 0 ? myDevIdx : 0,
    roomCode: room.roomCode,
    devices,
  };
}

export function buildCareerFromLiveRoom(
  baseCareer: CareerSave,
  room: LiveRoomState,
  localPeerId: string
): CareerSave {
  const multiDevice = buildMultiDeviceFromLiveRoom(room, localPeerId);
  const nextPlayers = baseCareer.players.map((pl, idx) => {
    const livePl = room.players.find((p) => p.slot === idx);
    if (!livePl) return pl;
    return {
      ...pl,
      name: livePl.name,
      characterId: livePl.characterId,
      kartId: livePl.kartId,
    };
  });
  return {
    ...baseCareer,
    battleVariant: room.battleVariant,
    selectedCupId: room.selectedCupId,
    selectedCircuitId: room.circuitId,
    engineClass: room.engineClass,
    lapsCount: room.lapsCount,
    multiDevice,
    players: nextPlayers,
  };
}
