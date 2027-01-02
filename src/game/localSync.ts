import type {
  BattleVariant,
  CupId,
  EngineClass,
  GameMode,
  ItemType,
  LiveRoomState,
  MultiDeviceConfig,
  PlayerConfig,
} from './types';

export type LocalSyncTransportKind = 'native-nearby' | 'offline-only';

export type LocalSyncRole = 'idle' | 'host' | 'guest';

export const SYNC_PROTOCOL_VERSION = 2;

export interface LocalPeerInfo {
  peerId: string;
  name: string;
  deviceIndex: number;
  protocolVersion?: number;
  lastSeenMs: number;
}

export interface CompactKartStatePacket {
  type: 'kart:state';
  roomCode: string;
  senderId: string;
  seq: number;
  playerSlot: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  drifting: boolean;
  driftTier: 0 | 1 | 2 | 3;
  boosting: boolean;
  wheelieAngle?: number;
  trickAnimTimer?: number;
  fallen?: boolean;
  lap: number;
  coins: number;
  battleBalloons: number;
  item: ItemType | null;
  finishedAt?: number | null;
  starActive?: boolean;
  bulletActive?: boolean;
  frozen?: boolean;
  spinning?: boolean;
  battleScore?: number;
  shineHoldSec?: number;
}

export interface LobbySyncPacket {
  type: 'lobby:config';
  roomCode: string;
  senderId: string;
  seq: number;
  mode: GameMode;
  battleVariant?: BattleVariant;
  selectedCupId?: CupId;
  circuitId: string;
  engineClass: EngineClass;
  lapsCount: number;
  multiDevice: MultiDeviceConfig;
  players?: PlayerConfig[];
  peerDeviceMap?: Record<string, number>;
}

export interface LiveStateSyncPacket {
  type: 'live:state';
  roomCode: string;
  senderId: string;
  seq: number;
  room: LiveRoomState;
}

export interface LiveDeviceChoicePacket {
  type: 'live:device-choice';
  roomCode: string;
  senderId: string;
  seq: number;
  splitCount: 1 | 2;
  confirmed: boolean;
  label?: string;
}

export interface LivePlayerUpdatePacket {
  type: 'live:player-update';
  roomCode: string;
  senderId: string;
  seq: number;
  localIndex: 0 | 1;
  name?: string;
  characterId?: string;
  kartId?: string;
  ready?: boolean;
}

export interface LivePingPacket {
  type: 'live:ping';
  roomCode: string;
  senderId: string;
  seq: number;
  clientSentMs: number;
}

export interface LivePongPacket {
  type: 'live:pong';
  roomCode: string;
  senderId: string;
  seq: number;
  targetPeerId: string;
  clientSentMs: number;
  hostNowMs: number;
}

export interface HelloSyncPacket {
  type: 'peer:hello';
  roomCode: string;
  senderId: string;
  seq: number;
  name: string;
  deviceIndex: number;
  protocolVersion?: number;
}

export interface LeaveSyncPacket {
  type: 'peer:leave';
  roomCode: string;
  senderId: string;
  seq: number;
}

export interface RaceStartSyncPacket {
  type: 'race:start';
  roomCode: string;
  senderId: string;
  seq: number;
  raceId?: string;
  circuitId: string;
  selectedCupId?: CupId;
  mode: GameMode;
  battleVariant?: BattleVariant;
  engineClass: EngineClass;
  lapsCount: number;
  startAtEpochMs: number;
  multiDevice?: MultiDeviceConfig;
  players?: PlayerConfig[];
  peerDeviceMap?: Record<string, number>;
  liveRoom?: LiveRoomState;
}

export interface RaceFinishSyncPacket {
  type: 'race:finish';
  roomCode: string;
  senderId: string;
  seq: number;
  raceId?: string;
  playerSlot: number;
  finishTimeSec: number;
  battleScore?: number;
  battleBalloons?: number;
}

export interface BattleStateSyncPacket {
  type: 'battle:state';
  roomCode: string;
  senderId: string;
  seq: number;
  shineHolderSlot: number | null;
  shineX?: number;
  shineZ?: number;
  battleTimeLeft: number;
}

export interface ItemEventSyncPacket {
  type: 'item:event';
  roomCode: string;
  senderId: string;
  seq: number;
  eventId: string;
  playerSlot: number;
  item: ItemType;
  x: number;
  y: number;
  z: number;
  heading: number;
  authoritative?: boolean;
}

export interface ItemHitSyncPacket {
  type: 'item:hit';
  roomCode: string;
  senderId: string;
  seq: number;
  eventId: string;
  sourceEventId: string;
  ownerSlot: number;
  targetSlot: number;
  item: ItemType;
  x: number;
  y: number;
  z: number;
}

export type RacePrepareSyncPacket = Omit<RaceStartSyncPacket, 'type'> & { type: 'race:prepare' };

export interface RacePreparedSyncPacket {
  type: 'race:prepared';
  roomCode: string;
  senderId: string;
  seq: number;
  raceId: string;
}

export interface RaceStartedSyncPacket {
  type: 'race:started';
  roomCode: string;
  senderId: string;
  seq: number;
  raceId: string;
}

export type LocalSyncPacket =
  | HelloSyncPacket
  | LeaveSyncPacket
  | LobbySyncPacket
  | LiveStateSyncPacket
  | LiveDeviceChoicePacket
  | LivePlayerUpdatePacket
  | LivePingPacket
  | LivePongPacket
  | RaceStartSyncPacket
  | RaceFinishSyncPacket
  | BattleStateSyncPacket
  | CompactKartStatePacket
  | ItemEventSyncPacket
  | ItemHitSyncPacket
  | RacePrepareSyncPacket
  | RacePreparedSyncPacket
  | RaceStartedSyncPacket;

/**
 * Contract exposed by the native Capacitor/Android/iOS shell
 * (Google Nearby Connections / Bluetooth RFCOMM / Apple Multipeer Connectivity).
 */
export interface KartoucheNativeBridge {
  readonly transport: 'nearby-connections' | 'bluetooth-rfcomm' | 'multipeer';
  startHost(roomCode: string, displayName: string): Promise<void> | void;
  startJoin(roomCode: string, displayName: string): Promise<void> | void;
  send(serializedPacket: string): void;
  disconnect(): Promise<void> | void;
  getConnectedCount?(): number;
}

export interface LocalSyncSnapshot {
  transport: LocalSyncTransportKind;
  nativeProtocol: KartoucheNativeBridge['transport'] | null;
  role: LocalSyncRole;
  roomCode: string;
  peers: LocalPeerInfo[];
  /** True when advertising/discovering has been started by the user */
  sessionActive: boolean;
  /** Real count of connected native endpoints reported by Android Nearby Connections */
  nativePeerCount: number;
  /** True only when at least one remote device is actually connected */
  connected: boolean;
  /** Estimated hostNowMs - localNowMs offset for synchronized countdowns */
  clockOffsetMs: number;
  statusText: string | null;
  lastError: string | null;
  protocolReady: boolean;
  legacyPeerCount: number;
  supportsAuthoritativeItemHits: boolean;
}

interface RawAndroidNearbyBridge {
  startHost(roomCode: string, displayName: string): void;
  startJoin(roomCode: string, displayName: string): void;
  send(serializedPacket: string): void;
  disconnect(): void;
  getConnectedCount?(): number;
}

declare global {
  interface Window {
    KartoucheNativeBridge?: KartoucheNativeBridge;
    _KartoucheNearbyRaw?: RawAndroidNearbyBridge;
  }
}

export const NATIVE_PACKET_EVENT = 'kartouche:native-packet';
export const NATIVE_CONNECTED_EVENT = 'kartouche:native-connected';
export const NATIVE_DISCONNECTED_EVENT = 'kartouche:native-disconnected';
export const NATIVE_PEER_COUNT_EVENT = 'kartouche:native-peer-count';
export const NATIVE_STATUS_EVENT = 'kartouche:native-status';
export const NATIVE_ERROR_EVENT = 'kartouche:native-error';

const VALID_PACKET_TYPES = new Set<LocalSyncPacket['type']>([
  'peer:hello',
  'peer:leave',
  'lobby:config',
  'live:state',
  'live:device-choice',
  'live:player-update',
  'live:ping',
  'live:pong',
  'race:start',
  'race:finish',
  'battle:state',
  'kart:state',
  'item:event',
  'item:hit',
  'race:prepare',
  'race:prepared',
  'race:started',
]);

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isSafeString(v: unknown, maxLen = 64): v is string {
  return typeof v === 'string' && v.length > 0 && v.length <= maxLen;
}

export function getNativeBridge(): KartoucheNativeBridge | null {
  if (typeof window === 'undefined') return null;
  const candidate = window.KartoucheNativeBridge;
  if (
    candidate &&
    typeof candidate.startHost === 'function' &&
    typeof candidate.startJoin === 'function' &&
    typeof candidate.send === 'function' &&
    typeof candidate.disconnect === 'function'
  ) {
    return candidate;
  }
  const rawAndroid = window._KartoucheNearbyRaw;
  if (
    rawAndroid &&
    typeof rawAndroid.startHost === 'function' &&
    typeof rawAndroid.startJoin === 'function' &&
    typeof rawAndroid.send === 'function' &&
    typeof rawAndroid.disconnect === 'function'
  ) {
    return {
      transport: 'nearby-connections',
      startHost: (roomCode, displayName) => rawAndroid.startHost(String(roomCode), String(displayName)),
      startJoin: (roomCode, displayName) => rawAndroid.startJoin(String(roomCode), String(displayName)),
      send: (serializedPacket) => rawAndroid.send(String(serializedPacket)),
      disconnect: () => rawAndroid.disconnect(),
      getConnectedCount:
        typeof rawAndroid.getConnectedCount === 'function'
          ? () => Number(rawAndroid.getConnectedCount?.() ?? 0) || 0
          : undefined,
    };
  }
  return null;
}

export function detectLocalTransport(): {
  transport: LocalSyncTransportKind;
  nativeProtocol: KartoucheNativeBridge['transport'] | null;
} {
  const bridge = getNativeBridge();
  if (bridge) {
    return { transport: 'native-nearby', nativeProtocol: bridge.transport };
  }
  return { transport: 'offline-only', nativeProtocol: null };
}

export function encodeSyncPacket(packet: LocalSyncPacket): string {
  return JSON.stringify(packet);
}

/**
 * Validates and parses an incoming JSON packet received over Bluetooth/Nearby.
 * Returns null for malformed, oversized, or wrong-room payloads.
 */
export function parseSyncPacket(raw: string, expectedRoomCode?: string): LocalSyncPacket | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 32768) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;

  if (!isSafeString(obj.type, 32) || !VALID_PACKET_TYPES.has(obj.type as LocalSyncPacket['type'])) {
    return null;
  }
  if (!isSafeString(obj.roomCode, 12) || !isSafeString(obj.senderId, 48) || !isFiniteNumber(obj.seq)) {
    return null;
  }
  if (expectedRoomCode && obj.roomCode !== expectedRoomCode) {
    return null;
  }

  switch (obj.type) {
    case 'peer:hello':
      if (
        !isSafeString(obj.name, 24) ||
        !isFiniteNumber(obj.deviceIndex) ||
        ('protocolVersion' in obj &&
          (!isFiniteNumber(obj.protocolVersion) || !Number.isInteger(obj.protocolVersion)))
      ) {
        return null;
      }
      return obj as unknown as HelloSyncPacket;
    case 'peer:leave':
      return obj as unknown as LeaveSyncPacket;
    case 'live:state':
      if (!obj.room || typeof obj.room !== 'object') return null;
      return obj as unknown as LiveStateSyncPacket;
    case 'live:device-choice':
      if ((obj.splitCount !== 1 && obj.splitCount !== 2) || typeof obj.confirmed !== 'boolean') {
        return null;
      }
      return obj as unknown as LiveDeviceChoicePacket;
    case 'live:player-update':
      if (obj.localIndex !== 0 && obj.localIndex !== 1) return null;
      return obj as unknown as LivePlayerUpdatePacket;
    case 'live:ping':
      if (!isFiniteNumber(obj.clientSentMs)) return null;
      return obj as unknown as LivePingPacket;
    case 'live:pong':
      if (!isSafeString(obj.targetPeerId, 48) || !isFiniteNumber(obj.clientSentMs) || !isFiniteNumber(obj.hostNowMs)) {
        return null;
      }
      return obj as unknown as LivePongPacket;
    case 'kart:state':
      if (
        !isFiniteNumber(obj.playerSlot) ||
        !isFiniteNumber(obj.x) ||
        !isFiniteNumber(obj.y) ||
        !isFiniteNumber(obj.z) ||
        !isFiniteNumber(obj.heading) ||
        !isFiniteNumber(obj.speed) ||
        !isFiniteNumber(obj.lap) ||
        !isFiniteNumber(obj.coins) ||
        ('wheelieAngle' in obj && (!isFiniteNumber(obj.wheelieAngle) || Math.abs(obj.wheelieAngle) > 0.6)) ||
        ('fallen' in obj && typeof obj.fallen !== 'boolean') ||
        ('trickAnimTimer' in obj &&
          (!isFiniteNumber(obj.trickAnimTimer) || obj.trickAnimTimer < 0 || obj.trickAnimTimer > 0.6))
      ) {
        return null;
      }
      return obj as unknown as CompactKartStatePacket;
    case 'item:event':
      if (
        !isSafeString(obj.eventId, 48) ||
        !isFiniteNumber(obj.playerSlot) ||
        !isSafeString(obj.item, 24) ||
        !isFiniteNumber(obj.x) ||
        !isFiniteNumber(obj.y) ||
        !isFiniteNumber(obj.z) ||
        !isFiniteNumber(obj.heading) ||
        ('authoritative' in obj && typeof obj.authoritative !== 'boolean')
      ) {
        return null;
      }
      return obj as unknown as ItemEventSyncPacket;
    case 'item:hit':
      if (
        !isSafeString(obj.eventId, 96) ||
        !isSafeString(obj.sourceEventId, 48) ||
        !isFiniteNumber(obj.ownerSlot) ||
        !isFiniteNumber(obj.targetSlot) ||
        !isSafeString(obj.item, 24) ||
        !isFiniteNumber(obj.x) ||
        !isFiniteNumber(obj.y) ||
        !isFiniteNumber(obj.z)
      ) {
        return null;
      }
      return obj as unknown as ItemHitSyncPacket;
    case 'race:start':
    case 'race:prepare':
      if (
        (obj.type === 'race:prepare' && !isSafeString(obj.raceId, 96)) ||
        !isSafeString(obj.circuitId, 32) ||
        !isSafeString(obj.mode, 24) ||
        !isSafeString(obj.engineClass, 16) ||
        !isFiniteNumber(obj.lapsCount) ||
        !isFiniteNumber(obj.startAtEpochMs)
      ) {
        return null;
      }
      return obj as unknown as RaceStartSyncPacket | RacePrepareSyncPacket;
    case 'race:prepared':
    case 'race:started':
      if (!isSafeString(obj.raceId, 96)) return null;
      return obj as unknown as RacePreparedSyncPacket | RaceStartedSyncPacket;
    case 'race:finish':
      if (!isFiniteNumber(obj.playerSlot) || !isFiniteNumber(obj.finishTimeSec)) {
        return null;
      }
      return obj as unknown as RaceFinishSyncPacket;
    case 'battle:state':
      if (!isFiniteNumber(obj.battleTimeLeft)) return null;
      return obj as unknown as BattleStateSyncPacket;
    case 'lobby:config':
      if (
        !isSafeString(obj.circuitId, 32) ||
        !isSafeString(obj.mode, 24) ||
        !isSafeString(obj.engineClass, 16) ||
        !isFiniteNumber(obj.lapsCount) ||
        !obj.multiDevice ||
        typeof obj.multiDevice !== 'object'
      ) {
        return null;
      }
      return obj as unknown as LobbySyncPacket;
    default:
      return null;
  }
}

/**
 * Pure peer-presence and idempotency reducer (unit-testable without DOM or native bridge).
 */
export class LocalPeerSessionState {
  readonly localPeerId: string;
  readonly roomCode: string;
  private seq = 0;
  private peers = new Map<string, LocalPeerInfo>();
  private seenEvents = new Set<string>();
  private seenRaceIds = new Set<string>();
  private lastSendAtBySlot = new Map<string, number>();

  constructor(localPeerId: string, roomCode: string) {
    this.localPeerId = localPeerId;
    this.roomCode = roomCode;
  }

  nextSeq(): number {
    this.seq += 1;
    return this.seq;
  }

  canSendState(nowMs: number, minIntervalMs = 50, slotKey = 'global'): boolean {
    const prev = this.lastSendAtBySlot.get(slotKey) ?? -Infinity;
    if (nowMs - prev < minIntervalMs) return false;
    this.lastSendAtBySlot.set(slotKey, nowMs);
    return true;
  }

  applyPacket(packet: LocalSyncPacket, nowMs: number): { accepted: boolean; duplicateEvent: boolean } {
    if (packet.roomCode !== this.roomCode || packet.senderId === this.localPeerId) {
      return { accepted: false, duplicateEvent: false };
    }

    if (packet.type === 'peer:hello') {
      this.peers.set(packet.senderId, {
        peerId: packet.senderId,
        name: packet.name,
        deviceIndex: packet.deviceIndex,
        protocolVersion: packet.protocolVersion ?? 1,
        lastSeenMs: nowMs,
      });
      return { accepted: true, duplicateEvent: false };
    }

    if (packet.type === 'peer:leave') {
      this.peers.delete(packet.senderId);
      return { accepted: true, duplicateEvent: false };
    }

    if (packet.type === 'item:event') {
      if (this.seenEvents.has(packet.eventId)) {
        return { accepted: false, duplicateEvent: true };
      }
      this.seenEvents.add(packet.eventId);
      if (this.seenEvents.size > 256) {
        const oldest = this.seenEvents.values().next().value;
        if (oldest) this.seenEvents.delete(oldest);
      }
    }

    if (packet.type === 'item:hit') {
      if (this.seenEvents.has(packet.eventId)) {
        return { accepted: false, duplicateEvent: true };
      }
      this.seenEvents.add(packet.eventId);
      if (this.seenEvents.size > 256) {
        const oldest = this.seenEvents.values().next().value;
        if (oldest) this.seenEvents.delete(oldest);
      }
    }

    if (packet.type === 'race:start') {
      const raceId =
        packet.raceId ?? `${packet.senderId}_${packet.circuitId}_${packet.startAtEpochMs}`;
      if (this.seenRaceIds.has(raceId)) {
        return { accepted: false, duplicateEvent: true };
      }
      this.seenRaceIds.add(raceId);
      if (this.seenRaceIds.size > 32) {
        const oldest = this.seenRaceIds.values().next().value;
        if (oldest) this.seenRaceIds.delete(oldest);
      }
    }

    const existing = this.peers.get(packet.senderId);
    if (existing) {
      existing.lastSeenMs = nowMs;
    }

    return { accepted: true, duplicateEvent: false };
  }

  pruneStalePeers(nowMs: number, timeoutMs = 6000): LocalPeerInfo[] {
    for (const [id, peer] of this.peers.entries()) {
      if (nowMs - peer.lastSeenMs > timeoutMs) {
        this.peers.delete(id);
      }
    }
    return this.getPeers();
  }

  getPeers(): LocalPeerInfo[] {
    return Array.from(this.peers.values()).sort((a, b) => a.deviceIndex - b.deviceIndex);
  }
}

export class LocalSyncClient {
  private readonly bridge: KartoucheNativeBridge | null;
  private readonly listeners = new Set<(packet: LocalSyncPacket) => void>();
  private readonly stateListeners = new Set<(snap: LocalSyncSnapshot) => void>();
  private readonly compatiblePeerIds = new Set<string>();
  private readonly legacyPeerIds = new Set<string>();
  private readonly incompatiblePeerIds = new Set<string>();
  private readonly peerProtocolLastSeen = new Map<string, number>();
  private session: LocalPeerSessionState;
  private role: LocalSyncRole = 'idle';
  private nativeProtocol: KartoucheNativeBridge['transport'] | null = null;
  private nativePeerCount = 0;
  private clockOffsetMs = 0;
  private statusText: string | null = null;
  private lastError: string | null = null;
  private lastDisplayName = 'Joueur';
  private lastDeviceIndex = 0;
  private heartbeatId: number | null = null;
  private retryTimers: number[] = [];
  private windowHandler: ((e: Event) => void) | null = null;
  private connectedHandler: (() => void) | null = null;
  private disconnectedHandler: (() => void) | null = null;
  private peerCountHandler: ((e: Event) => void) | null = null;
  private statusHandler: ((e: Event) => void) | null = null;
  private errorHandler: ((e: Event) => void) | null = null;

  constructor(roomCode: string, localPeerId?: string) {
    const id = localPeerId ?? `dev_${Math.random().toString(36).slice(2, 10)}`;
    this.bridge = getNativeBridge();
    this.nativeProtocol = this.bridge?.transport ?? null;
    this.session = new LocalPeerSessionState(id, roomCode);

    if (typeof window !== 'undefined' && this.bridge) {
      this.windowHandler = (e: Event) => {
        const detail = (e as CustomEvent<string>).detail;
        const parsed = parseSyncPacket(detail, this.session.roomCode);
        if (!parsed) return;

        if (parsed.type === 'peer:hello') {
          this.peerProtocolLastSeen.set(parsed.senderId, Date.now());
          const peerVersion = parsed.protocolVersion ?? 1;
          if (peerVersion < 1 || peerVersion > SYNC_PROTOCOL_VERSION) {
            this.compatiblePeerIds.delete(parsed.senderId);
            this.legacyPeerIds.delete(parsed.senderId);
            this.incompatiblePeerIds.add(parsed.senderId);
            this.lastError = 'Version non prise en charge : mettez Kartouche à jour sur tous les téléphones.';
            this.emitSnapshot();
            return;
          }
          this.incompatiblePeerIds.delete(parsed.senderId);
          if (peerVersion === SYNC_PROTOCOL_VERSION) {
            this.legacyPeerIds.delete(parsed.senderId);
            this.compatiblePeerIds.add(parsed.senderId);
          } else {
            this.compatiblePeerIds.delete(parsed.senderId);
            this.legacyPeerIds.add(parsed.senderId);
          }
          if (this.incompatiblePeerIds.size === 0 && this.lastError?.startsWith('Version non prise en charge')) {
            this.lastError = null;
          }
        } else if (
          parsed.type === 'peer:leave'
            ? !this.compatiblePeerIds.has(parsed.senderId) &&
              !this.legacyPeerIds.has(parsed.senderId) &&
              !this.incompatiblePeerIds.has(parsed.senderId)
            : !this.compatiblePeerIds.has(parsed.senderId) && !this.legacyPeerIds.has(parsed.senderId)
        ) {
          return;
        }

        // Handle lightweight clock-sync ping/pong directly in client
        if (parsed.type === 'live:ping' && this.role === 'host') {
          this.send({
            type: 'live:pong',
            roomCode: this.session.roomCode,
            senderId: this.session.localPeerId,
            seq: this.session.nextSeq(),
            targetPeerId: parsed.senderId,
            clientSentMs: parsed.clientSentMs,
            hostNowMs: Date.now(),
          });
          return;
        }
        if (parsed.type === 'live:pong' && parsed.targetPeerId === this.session.localPeerId) {
          const rtt = Math.max(0, Date.now() - parsed.clientSentMs);
          if (rtt < 1200) {
            const estimatedHostNow = parsed.hostNowMs + rtt * 0.5;
            this.clockOffsetMs = Math.round(estimatedHostNow - Date.now());
          }
          return;
        }

        const prevCount = this.session.getPeers().length;
        const res = this.session.applyPacket(parsed, Date.now());
        if (parsed.type === 'race:start' && res.duplicateEvent && this.role === 'guest' && parsed.raceId) {
          this.send({
            type: 'race:started',
            roomCode: this.session.roomCode,
            senderId: this.session.localPeerId,
            seq: this.session.nextSeq(),
            raceId: parsed.raceId,
          });
          return;
        }
        if (!res.accepted) return;
        if (parsed.type === 'peer:leave') {
          this.compatiblePeerIds.delete(parsed.senderId);
          this.legacyPeerIds.delete(parsed.senderId);
          this.incompatiblePeerIds.delete(parsed.senderId);
          this.peerProtocolLastSeen.delete(parsed.senderId);
          if (this.incompatiblePeerIds.size === 0 && this.lastError?.startsWith('Version non prise en charge')) {
            this.lastError = null;
          }
        }
        this.listeners.forEach((fn) => fn(parsed));
        if (
          parsed.type === 'peer:hello' ||
          parsed.type === 'peer:leave' ||
          this.session.getPeers().length !== prevCount
        ) {
          this.emitSnapshot();
        }
      };
      this.connectedHandler = () => {
        if (this.incompatiblePeerIds.size === 0) this.lastError = null;
        // Android emits native-peer-count before native-connected. Do not increment
        // a count that has already been reported, or one remote phone is counted twice.
        const reportedCount = this.bridge?.getConnectedCount?.();
        this.nativePeerCount = Math.max(
          1,
          this.nativePeerCount,
          typeof reportedCount === 'number' && Number.isFinite(reportedCount) ? reportedCount : 0
        );
        this.pruneProtocolPeers();
        if (this.role !== 'idle') {
          this.sendHello();
          if (this.role === 'guest') {
            this.sendPing();
          }
          const t1 = window.setTimeout(() => {
            if (this.role !== 'idle') {
              this.sendHello();
              if (this.role === 'guest') this.sendPing();
            }
          }, 350);
          const t2 = window.setTimeout(() => {
            if (this.role !== 'idle') {
              this.sendHello();
            }
          }, 1100);
          this.retryTimers.push(t1, t2);
        }
        this.emitSnapshot();
      };
      this.disconnectedHandler = () => {
        const reported = this.bridge?.getConnectedCount?.();
        if (typeof reported === 'number' && Number.isFinite(reported)) {
          this.nativePeerCount = Math.max(0, reported);
        } else {
          this.nativePeerCount = Math.max(0, this.nativePeerCount - 1);
        }
        if (this.nativePeerCount === 0) {
          this.session.pruneStalePeers(Date.now() + 10000, 1);
          this.compatiblePeerIds.clear();
          this.legacyPeerIds.clear();
          this.incompatiblePeerIds.clear();
          this.peerProtocolLastSeen.clear();
          this.lastError = null;
        }
        this.pruneProtocolPeers();
        this.emitSnapshot();
      };
      this.peerCountHandler = (e: Event) => {
        const raw = (e as CustomEvent<string>).detail;
        const parsedCount = Number.parseInt(String(raw), 10);
        if (Number.isFinite(parsedCount)) {
          this.nativePeerCount = Math.max(0, parsedCount);
          this.pruneProtocolPeers();
          this.emitSnapshot();
        }
      };
      this.statusHandler = (e: Event) => {
        const detail = (e as CustomEvent<string>).detail;
        if (typeof detail === 'string' && detail.trim()) {
          this.statusText = detail.trim();
          this.emitSnapshot();
        }
      };
      this.errorHandler = (e: Event) => {
        const detail = (e as CustomEvent<string>).detail;
        this.lastError = typeof detail === 'string' && detail.trim() ? detail.trim() : 'Erreur de liaison locale.';
        this.emitSnapshot();
      };
      window.addEventListener(NATIVE_PACKET_EVENT, this.windowHandler);
      window.addEventListener(NATIVE_CONNECTED_EVENT, this.connectedHandler);
      window.addEventListener(NATIVE_DISCONNECTED_EVENT, this.disconnectedHandler);
      window.addEventListener(NATIVE_PEER_COUNT_EVENT, this.peerCountHandler);
      window.addEventListener(NATIVE_STATUS_EVENT, this.statusHandler);
      window.addEventListener(NATIVE_ERROR_EVENT, this.errorHandler);
    }
  }

  getLocalPeerId(): string {
    return this.session.localPeerId;
  }

  getRoomCode(): string {
    return this.session.roomCode;
  }

  getClockOffsetMs(): number {
    return this.clockOffsetMs;
  }

  nextSeq(): number {
    return this.session.nextSeq();
  }

  setLocalIdentity(displayName: string, deviceIndex: number): void {
    this.lastDisplayName = displayName.slice(0, 24) || 'Joueur';
    this.lastDeviceIndex = deviceIndex;
    if (this.bridge && this.role !== 'idle') {
      this.sendHello();
    }
  }

  getSnapshot(): LocalSyncSnapshot {
    const peers = this.session.getPeers();
    const sessionActive = Boolean(this.bridge && this.role !== 'idle');
    const connected = sessionActive && (this.nativePeerCount > 0 || peers.length > 0);
    const expectedPeerCount = Math.max(this.nativePeerCount, peers.length);
    return {
      transport: this.bridge ? 'native-nearby' : 'offline-only',
      nativeProtocol: this.nativeProtocol,
      role: this.role,
      roomCode: this.session.roomCode,
      peers,
      sessionActive,
      nativePeerCount: this.nativePeerCount,
      connected,
      clockOffsetMs: this.clockOffsetMs,
      statusText: this.statusText,
      lastError: this.lastError,
      protocolReady:
        !connected ||
        (this.incompatiblePeerIds.size === 0 &&
          this.compatiblePeerIds.size + this.legacyPeerIds.size >= expectedPeerCount),
      legacyPeerCount: this.legacyPeerIds.size,
      supportsAuthoritativeItemHits:
        connected &&
        this.incompatiblePeerIds.size === 0 &&
        this.legacyPeerIds.size === 0 &&
        this.compatiblePeerIds.size >= expectedPeerCount,
    };
  }

  setRoomCode(roomCode: string): void {
    if (this.session.roomCode === roomCode) return;
    this.session = new LocalPeerSessionState(this.session.localPeerId, roomCode);
    this.compatiblePeerIds.clear();
    this.legacyPeerIds.clear();
    this.incompatiblePeerIds.clear();
    this.peerProtocolLastSeen.clear();
    this.emitSnapshot();
  }

  onPacket(fn: (packet: LocalSyncPacket) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onSnapshot(fn: (snap: LocalSyncSnapshot) => void): () => void {
    this.stateListeners.add(fn);
    fn(this.getSnapshot());
    return () => this.stateListeners.delete(fn);
  }

  private startHeartbeat(): void {
    if (typeof window === 'undefined') return;
    this.stopHeartbeat();
    this.heartbeatId = window.setInterval(() => {
      if (this.role === 'idle' || !this.bridge) return;
      this.sendHello();
      if (this.role === 'guest') {
        this.sendPing();
      }
      const prevLen = this.session.getPeers().length;
      this.session.pruneStalePeers(Date.now(), 9500);
      const wasProtocolReady = this.getSnapshot().protocolReady;
      this.pruneProtocolPeers();
      if (this.session.getPeers().length !== prevLen || wasProtocolReady !== this.getSnapshot().protocolReady) {
        this.emitSnapshot();
      }
    }, 2000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.heartbeatId);
      this.heartbeatId = null;
    }
  }

  private clearRetries(): void {
    if (typeof window !== 'undefined') {
      this.retryTimers.forEach((id) => window.clearTimeout(id));
    }
    this.retryTimers = [];
  }

  async host(displayName: string, deviceIndex = 0): Promise<boolean> {
    if (!this.bridge) return false;
    this.lastError = null;
    this.nativePeerCount = 0;
    this.clockOffsetMs = 0;
    this.statusText = 'Ouverture du salon local…';
    this.lastDisplayName = displayName.slice(0, 24) || 'Hôte';
    this.lastDeviceIndex = deviceIndex;
    this.role = 'host';
    this.session = new LocalPeerSessionState(this.session.localPeerId, this.session.roomCode);
    this.compatiblePeerIds.clear();
    this.legacyPeerIds.clear();
    this.incompatiblePeerIds.clear();
    this.peerProtocolLastSeen.clear();
    await this.bridge.startHost(this.session.roomCode, this.lastDisplayName);
    this.startHeartbeat();
    this.emitSnapshot();
    return true;
  }

  async join(displayName: string, deviceIndex = 1): Promise<boolean> {
    if (!this.bridge) return false;
    this.lastError = null;
    this.nativePeerCount = 0;
    this.clockOffsetMs = 0;
    this.statusText = 'Recherche de l’hôte…';
    this.lastDisplayName = displayName.slice(0, 24) || 'Invité';
    this.lastDeviceIndex = deviceIndex;
    this.role = 'guest';
    this.session = new LocalPeerSessionState(this.session.localPeerId, this.session.roomCode);
    this.compatiblePeerIds.clear();
    this.legacyPeerIds.clear();
    this.incompatiblePeerIds.clear();
    this.peerProtocolLastSeen.clear();
    await this.bridge.startJoin(this.session.roomCode, this.lastDisplayName);
    this.startHeartbeat();
    this.emitSnapshot();
    return true;
  }

  private sendHello(): void {
    this.send({
      type: 'peer:hello',
      roomCode: this.session.roomCode,
      senderId: this.session.localPeerId,
      seq: this.session.nextSeq(),
      name: this.lastDisplayName,
      deviceIndex: this.lastDeviceIndex,
      protocolVersion: SYNC_PROTOCOL_VERSION,
    });
  }

  sendPing(): void {
    if (!this.bridge || this.role !== 'guest') return;
    this.send({
      type: 'live:ping',
      roomCode: this.session.roomCode,
      senderId: this.session.localPeerId,
      seq: this.session.nextSeq(),
      clientSentMs: Date.now(),
    });
  }

  send(packet: LocalSyncPacket): boolean {
    if (!this.bridge || this.role === 'idle') return false;
    if (packet.type !== 'peer:hello' && !this.getSnapshot().protocolReady) return false;
    if (
      packet.type === 'kart:state' &&
      !this.session.canSendState(Date.now(), 55, String(packet.playerSlot))
    ) {
      return false;
    }
    this.bridge.send(encodeSyncPacket(packet));
    return true;
  }

  sendReliable(packet: LocalSyncPacket, repeats = 3, gapMs = 150): boolean {
    if (!this.bridge || this.role === 'idle') return false;
    if (packet.type !== 'peer:hello' && !this.getSnapshot().protocolReady) return false;
    const serialized = encodeSyncPacket(packet);
    this.bridge.send(serialized);
    if (typeof window !== 'undefined') {
      for (let i = 1; i < repeats; i++) {
        const t = window.setTimeout(() => {
          if (this.bridge && this.role !== 'idle') {
            if (packet.type !== 'peer:hello' && !this.getSnapshot().protocolReady) return;
            this.bridge.send(serialized);
          }
        }, gapMs * i);
        this.retryTimers.push(t);
      }
    }
    return true;
  }

  async disconnect(): Promise<void> {
    this.stopHeartbeat();
    this.clearRetries();
    if (this.bridge && this.role !== 'idle') {
      this.bridge.send(
        encodeSyncPacket({
          type: 'peer:leave',
          roomCode: this.session.roomCode,
          senderId: this.session.localPeerId,
          seq: this.session.nextSeq(),
        })
      );
      await this.bridge.disconnect();
    }
    this.role = 'idle';
    this.nativePeerCount = 0;
    this.clockOffsetMs = 0;
    this.statusText = null;
    this.lastError = null;
    this.compatiblePeerIds.clear();
    this.legacyPeerIds.clear();
    this.incompatiblePeerIds.clear();
    this.peerProtocolLastSeen.clear();
    this.session = new LocalPeerSessionState(this.session.localPeerId, this.session.roomCode);
    this.emitSnapshot();
  }

  dispose(): void {
    this.stopHeartbeat();
    this.clearRetries();
    if (typeof window !== 'undefined') {
      if (this.windowHandler) {
        window.removeEventListener(NATIVE_PACKET_EVENT, this.windowHandler);
        this.windowHandler = null;
      }
      if (this.connectedHandler) {
        window.removeEventListener(NATIVE_CONNECTED_EVENT, this.connectedHandler);
        this.connectedHandler = null;
      }
      if (this.disconnectedHandler) {
        window.removeEventListener(NATIVE_DISCONNECTED_EVENT, this.disconnectedHandler);
        this.disconnectedHandler = null;
      }
      if (this.peerCountHandler) {
        window.removeEventListener(NATIVE_PEER_COUNT_EVENT, this.peerCountHandler);
        this.peerCountHandler = null;
      }
      if (this.statusHandler) {
        window.removeEventListener(NATIVE_STATUS_EVENT, this.statusHandler);
        this.statusHandler = null;
      }
      if (this.errorHandler) {
        window.removeEventListener(NATIVE_ERROR_EVENT, this.errorHandler);
        this.errorHandler = null;
      }
    }
    this.listeners.clear();
    this.stateListeners.clear();
  }

  private emitSnapshot(): void {
    const snap = this.getSnapshot();
    this.stateListeners.forEach((fn) => fn(snap));
  }

  private pruneProtocolPeers(): void {
    const now = Date.now();
    for (const [peerId, lastSeenMs] of this.peerProtocolLastSeen) {
      if (now - lastSeenMs > 10000) {
        this.peerProtocolLastSeen.delete(peerId);
        this.compatiblePeerIds.delete(peerId);
        this.legacyPeerIds.delete(peerId);
        this.incompatiblePeerIds.delete(peerId);
      }
    }
    if (this.nativePeerCount > 0) {
      const peerIds = Array.from(this.peerProtocolLastSeen.entries())
        .sort((a, b) => a[1] - b[1])
        .map(([peerId]) => peerId);
      while (peerIds.length > this.nativePeerCount) {
        const peerId = peerIds.shift();
        if (!peerId) break;
        this.peerProtocolLastSeen.delete(peerId);
        this.compatiblePeerIds.delete(peerId);
        this.legacyPeerIds.delete(peerId);
        this.incompatiblePeerIds.delete(peerId);
      }
    }
    if (this.incompatiblePeerIds.size === 0 && this.lastError?.startsWith('Version non prise en charge')) {
      this.lastError = null;
    }
  }
}
