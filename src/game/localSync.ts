import type { BattleVariant, CupId, EngineClass, GameMode, ItemType, MultiDeviceConfig, PlayerConfig } from './types';

export type LocalSyncTransportKind = 'native-nearby' | 'offline-only';

export type LocalSyncRole = 'idle' | 'host' | 'guest';

export interface LocalPeerInfo {
  peerId: string;
  name: string;
  deviceIndex: number;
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
  lap: number;
  coins: number;
  battleBalloons: number;
  item: ItemType | null;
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

export interface HelloSyncPacket {
  type: 'peer:hello';
  roomCode: string;
  senderId: string;
  seq: number;
  name: string;
  deviceIndex: number;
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
}

export type LocalSyncPacket =
  | HelloSyncPacket
  | LeaveSyncPacket
  | LobbySyncPacket
  | RaceStartSyncPacket
  | CompactKartStatePacket
  | ItemEventSyncPacket;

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
}

export interface LocalSyncSnapshot {
  transport: LocalSyncTransportKind;
  nativeProtocol: KartoucheNativeBridge['transport'] | null;
  role: LocalSyncRole;
  roomCode: string;
  peers: LocalPeerInfo[];
  connected: boolean;
  statusText: string | null;
  lastError: string | null;
}

interface RawAndroidNearbyBridge {
  startHost(roomCode: string, displayName: string): void;
  startJoin(roomCode: string, displayName: string): void;
  send(serializedPacket: string): void;
  disconnect(): void;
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
export const NATIVE_STATUS_EVENT = 'kartouche:native-status';
export const NATIVE_ERROR_EVENT = 'kartouche:native-error';

const VALID_PACKET_TYPES = new Set<LocalSyncPacket['type']>([
  'peer:hello',
  'peer:leave',
  'lobby:config',
  'race:start',
  'kart:state',
  'item:event',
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
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 16384) return null;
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
      if (!isSafeString(obj.name, 24) || !isFiniteNumber(obj.deviceIndex)) return null;
      return obj as unknown as HelloSyncPacket;
    case 'peer:leave':
      return obj as unknown as LeaveSyncPacket;
    case 'kart:state':
      if (
        !isFiniteNumber(obj.playerSlot) ||
        !isFiniteNumber(obj.x) ||
        !isFiniteNumber(obj.y) ||
        !isFiniteNumber(obj.z) ||
        !isFiniteNumber(obj.heading) ||
        !isFiniteNumber(obj.speed) ||
        !isFiniteNumber(obj.lap) ||
        !isFiniteNumber(obj.coins)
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
        !isFiniteNumber(obj.heading)
      ) {
        return null;
      }
      return obj as unknown as ItemEventSyncPacket;
    case 'race:start':
      if (
        !isSafeString(obj.circuitId, 32) ||
        !isSafeString(obj.mode, 24) ||
        !isSafeString(obj.engineClass, 16) ||
        !isFiniteNumber(obj.lapsCount) ||
        !isFiniteNumber(obj.startAtEpochMs)
      ) {
        return null;
      }
      return obj as unknown as RaceStartSyncPacket;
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

    if (packet.type === 'race:start' && packet.raceId) {
      if (this.seenRaceIds.has(packet.raceId)) {
        return { accepted: false, duplicateEvent: true };
      }
      this.seenRaceIds.add(packet.raceId);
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
  private session: LocalPeerSessionState;
  private role: LocalSyncRole = 'idle';
  private nativeProtocol: KartoucheNativeBridge['transport'] | null = null;
  private statusText: string | null = null;
  private lastError: string | null = null;
  private lastDisplayName = 'Joueur';
  private lastDeviceIndex = 0;
  private heartbeatId: number | null = null;
  private retryTimers: number[] = [];
  private windowHandler: ((e: Event) => void) | null = null;
  private connectedHandler: (() => void) | null = null;
  private disconnectedHandler: (() => void) | null = null;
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
        const prevCount = this.session.getPeers().length;
        const res = this.session.applyPacket(parsed, Date.now());
        if (!res.accepted) return;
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
        this.lastError = null;
        if (this.role !== 'idle') {
          this.sendHello();
          const t = window.setTimeout(() => {
            if (this.role !== 'idle') this.sendHello();
          }, 350);
          this.retryTimers.push(t);
        }
        this.emitSnapshot();
      };
      this.disconnectedHandler = () => {
        this.session.pruneStalePeers(Date.now() + 10000, 1);
        this.emitSnapshot();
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
    return {
      transport: this.bridge ? 'native-nearby' : 'offline-only',
      nativeProtocol: this.nativeProtocol,
      role: this.role,
      roomCode: this.session.roomCode,
      peers,
      connected: Boolean(this.bridge && this.role !== 'idle'),
      statusText: this.statusText,
      lastError: this.lastError,
    };
  }

  setRoomCode(roomCode: string): void {
    if (this.session.roomCode === roomCode) return;
    this.session = new LocalPeerSessionState(this.session.localPeerId, roomCode);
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
    this.statusText = 'Ouverture du salon local…';
    this.lastDisplayName = displayName.slice(0, 24);
    this.lastDeviceIndex = deviceIndex;
    await this.bridge.startHost(this.session.roomCode, this.lastDisplayName);
    this.role = 'host';
    this.sendHello();
    this.startHeartbeat();
    this.emitSnapshot();
    return true;
  }

  async join(displayName: string, deviceIndex = 1): Promise<boolean> {
    if (!this.bridge) return false;
    this.lastError = null;
    this.statusText = 'Recherche de l’hôte…';
    this.lastDisplayName = displayName.slice(0, 24);
    this.lastDeviceIndex = deviceIndex;
    await this.bridge.startJoin(this.session.roomCode, this.lastDisplayName);
    this.role = 'guest';
    this.sendHello();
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
    });
  }

  send(packet: LocalSyncPacket): boolean {
    if (!this.bridge || this.role === 'idle') return false;
    if (
      packet.type === 'kart:state' &&
      !this.session.canSendState(Date.now(), 66, String(packet.playerSlot))
    ) {
      return false;
    }
    this.bridge.send(encodeSyncPacket(packet));
    return true;
  }

  sendReliable(packet: LocalSyncPacket, repeats = 3, gapMs = 160): boolean {
    if (!this.bridge || this.role === 'idle') return false;
    const serialized = encodeSyncPacket(packet);
    this.bridge.send(serialized);
    if (typeof window !== 'undefined') {
      for (let i = 1; i < repeats; i++) {
        const t = window.setTimeout(() => {
          if (this.bridge && this.role !== 'idle') {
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
    this.statusText = null;
    this.lastError = null;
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
}
