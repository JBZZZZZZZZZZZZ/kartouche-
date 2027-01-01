/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  checkApkUpdateNow,
  getInstalledApkVersion,
  hasPendingApkUpdate,
  isNativeApkEnvironment,
  listenForApkUpdate,
  listenForApkUpdateStatus,
  triggerApkInstall,
  type ApkUpdateInfo,
  type ApkUpdateState,
} from './game/apkUpdate';
import { ENGINE_CLASSES, getCircuitById, getCupById } from './game/catalog';
import { KartEngine } from './game/KartEngine';
import {
  advanceHostToSplitChoice,
  applyDeviceChoice,
  applyPlayerUpdate,
  buildCareerFromLiveRoom,
  createInitialLiveRoom,
  removeLiveDevice,
  returnLiveRoomToModeSelect,
  setLiveModeSettings,
  upsertLiveDevice,
} from './game/liveRoom';
import {
  LocalSyncClient,
  SYNC_PROTOCOL_VERSION,
  type LocalSyncSnapshot,
  type RacePrepareSyncPacket,
  type RaceStartSyncPacket,
} from './game/localSync';
import { evaluateNewAchievements, loadCareer, MEDAL_ORDER, saveCareer, unlockKart } from './game/save';
import { allocateDevices } from './game/trackMath';
import type {
  BattleVariant,
  CameraMode,
  CareerSave,
  CupId,
  EngineClass,
  GameMode,
  GameScreenState,
  GhostSample,
  LiveLobbyMode,
  LiveRoomState,
  MinimapPoint,
  MinimapRacer,
  MultiDeviceConfig,
  PlayerHudSnapshot,
  RaceResultEntry,
  RaceSummary,
  SplitOrientation,
} from './game/types';
import { GameHud } from './components/GameHud';
import { GarageModal } from './components/GarageModal';
import { LiveLobbyScreen } from './components/LiveLobbyScreen';
import { MultiDeviceModal } from './components/MultiDeviceModal';
import { PreRaceSelectModal } from './components/PreRaceSelectModal';
import { RecordsModal } from './components/RecordsModal';
import { FinishCelebrationOverlay, PauseModal, ResultsModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';

const CAMERA_CYCLE: CameraMode[] = ['dynamic', 'close', 'high'];

interface PendingRacePreparation {
  packet: RaceStartSyncPacket & { raceId: string };
  expectedPeerIds: Set<string>;
  preparedPeerIds: Set<string>;
  timeoutId: number;
}

function buildCareerFromRacePacket(
  baseCareer: CareerSave,
  packet: RaceStartSyncPacket | RacePrepareSyncPacket,
  localPeerId: string
): CareerSave {
  if (packet.liveRoom) {
    return buildCareerFromLiveRoom(baseCareer, packet.liveRoom, localPeerId);
  }
  const baseMd = packet.multiDevice ?? baseCareer.multiDevice;
  const assignedIdx = packet.peerDeviceMap?.[localPeerId];
  const nextMd: MultiDeviceConfig = {
    ...baseMd,
    myDeviceIndex:
      assignedIdx !== undefined
        ? Math.max(0, Math.min(baseMd.devices.length - 1, assignedIdx))
        : Math.max(0, Math.min(baseMd.devices.length - 1, baseCareer.multiDevice.myDeviceIndex)),
  };
  return {
    ...baseCareer,
    selectedCupId: packet.selectedCupId ?? baseCareer.selectedCupId,
    selectedCircuitId: packet.circuitId,
    engineClass: packet.engineClass,
    lapsCount: packet.lapsCount,
    battleVariant: packet.battleVariant ?? baseCareer.battleVariant,
    multiDevice: nextMd,
    players: packet.players && packet.players.length > 0 ? packet.players : baseCareer.players,
  };
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<KartEngine | null>(null);
  const syncClientRef = useRef<LocalSyncClient | null>(null);
  if (!syncClientRef.current) {
    syncClientRef.current = new LocalSyncClient(loadCareer().multiDevice.roomCode);
  }
  const syncClient = syncClientRef.current;

  const [career, setCareer] = useState<CareerSave>(() => loadCareer());
  const [screen, setScreen] = useState<GameScreenState>('title');
  const [mode, setMode] = useState<GameMode>('grand-prix');
  const [showGarage, setShowGarage] = useState(false);
  const [showMultiDevice, setShowMultiDevice] = useState(false);
  const [showRecords, setShowRecords] = useState(false);
  const [showPreRaceSelect, setShowPreRaceSelect] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [apkUpdate, setApkUpdate] = useState<ApkUpdateInfo | null>(null);
  const [apkStatus, setApkStatus] = useState<ApkUpdateState | null>(null);
  const apkStatusTimerRef = useRef<number | null>(null);
  const [syncSnap, setSyncSnap] = useState<LocalSyncSnapshot>(() => syncClient.getSnapshot());
  const [liveRoom, setLiveRoom] = useState<LiveRoomState | null>(null);
  const [racePrepareStatus, setRacePrepareStatus] = useState<string | null>(null);
  const pendingRacePreparationRef = useRef<PendingRacePreparation | null>(null);
  const preparedRaceIdRef = useRef<string | null>(null);
  const liveRoomRef = useRef<LiveRoomState | null>(null);
  liveRoomRef.current = liveRoom;
  const peerDeviceMapRef = useRef<Record<string, number>>({});
  const applyingRemoteLobbyRef = useRef(false);
  const launchingLiveRaceRef = useRef(false);

  const showApkStatus = useCallback((next: ApkUpdateState, autoClearMs?: number) => {
    if (apkStatusTimerRef.current !== null) {
      window.clearTimeout(apkStatusTimerRef.current);
      apkStatusTimerRef.current = null;
    }
    setApkStatus(next);
    if (autoClearMs && autoClearMs > 0) {
      apkStatusTimerRef.current = window.setTimeout(() => {
        setApkStatus((prev) => (prev && prev.status !== 'ready' && prev.status !== 'checking' && prev.status !== 'downloading' ? null : prev));
        apkStatusTimerRef.current = null;
      }, autoClearMs);
    }
  }, []);

  useEffect(() => {
    const offReady = listenForApkUpdate((info) => {
      setApkUpdate(info);
      showApkStatus({
        status: 'ready',
        message: `MAJ v${info.versionName} prête à installer !`,
        versionCode: info.versionCode,
        versionName: info.versionName,
      });
    });
    const offStatus = listenForApkUpdateStatus((st) => {
      if (st.status === 'ready' && st.versionCode > 0) {
        setApkUpdate({ versionCode: st.versionCode, versionName: st.versionName || `1.0.${st.versionCode}` });
        showApkStatus(st);
      } else if (st.status === 'checking' || st.status === 'downloading') {
        showApkStatus(st);
      } else {
        const clearMs = st.status === 'signature-mismatch' ? 8000 : 5000;
        showApkStatus(st, clearMs);
      }
    });
    // Also catch a pending update that finished before React mounted
    const pollTimer = window.setTimeout(() => {
      if (hasPendingApkUpdate()) {
        checkApkUpdateNow();
      }
    }, 600);
    return () => {
      offReady();
      offStatus();
      window.clearTimeout(pollTimer);
      if (apkStatusTimerRef.current !== null) {
        window.clearTimeout(apkStatusTimerRef.current);
      }
    };
  }, [showApkStatus]);

  const handleCheckApkUpdate = useCallback(() => {
    if (!isNativeApkEnvironment()) {
      showApkStatus(
        {
          status: 'up-to-date',
          message: 'Version navigateur : la MÀJ auto Wi-Fi / 4G est active sur l’APK Android.',
          versionCode: 0,
          versionName: '',
        },
        4500
      );
      return;
    }
    const ver = getInstalledApkVersion();
    showApkStatus({
      status: 'checking',
      message: ver ? `Vérification… (installée v${ver})` : 'Vérification sur GitHub…',
      versionCode: 0,
      versionName: ver ?? '',
    });
    checkApkUpdateNow();
    // Safety fallback if native side doesn't answer within 15s
    if (apkStatusTimerRef.current !== null) {
      window.clearTimeout(apkStatusTimerRef.current);
    }
    apkStatusTimerRef.current = window.setTimeout(() => {
      setApkStatus((prev) =>
        prev && prev.status === 'checking'
          ? {
              status: 'error',
              message: 'Aucune réponse. Vérifiez votre connexion (Wi-Fi / 4G) ou GitHub Releases.',
              versionCode: 0,
              versionName: '',
            }
          : prev
      );
      apkStatusTimerRef.current = window.setTimeout(() => setApkStatus(null), 5000);
    }, 15000);
  }, [showApkStatus]);

  const [hudList, setHudList] = useState<PlayerHudSnapshot[]>([]);
  const [minimapTrack, setMinimapTrack] = useState<MinimapPoint[]>([]);
  const [minimapRacers, setMinimapRacers] = useState<MinimapRacer[]>([]);

  const [gpIndex, setGpIndex] = useState(0);
  const [gpPoints, setGpPoints] = useState<
    Record<string, { name: string; paintHex: string; points: number; isHuman: boolean }>
  >({});
  const [summary, setSummary] = useState<RaceSummary | null>(null);
  const [finishCelebration, setFinishCelebration] = useState(false);
  const finishTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
      }
    };
  }, []);

  const careerRef = useRef(career);
  careerRef.current = career;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const gpIndexRef = useRef(gpIndex);
  gpIndexRef.current = gpIndex;
  const gpPointsRef = useRef(gpPoints);
  gpPointsRef.current = gpPoints;
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const activeCircuitIdRef = useRef(career.selectedCircuitId);

  useEffect(() => {
    saveCareer(career);
    syncClient.setRoomCode(career.multiDevice.roomCode);
  }, [career, syncClient]);

  useEffect(() => {
    document.body.dataset.state = screen;
  }, [screen]);

  const handleRaceFinished = useCallback((entries: RaceResultEntry[], ghostRecording: GhostSample[]) => {
    const engine = engineRef.current;
    const c = careerRef.current;
    const currentMode = modeRef.current;
    const circuit = getCircuitById(activeCircuitIdRef.current);
    const primary = entries.find((e) => e.isHuman) ?? entries[0];
    const p1Stats = engine?.getP1Stats() ?? { ultraDrifts: 0, coins: 0, rank: 6, medal: 'none' as const };
    const clsMult = ENGINE_CLASSES[c.engineClass].coinMult;

    const wonRace = primary?.rank === 1;
    const rankBonus = primary ? ([30, 20, 12, 8, 5, 2][primary.rank - 1] ?? 2) : 0;
    const coinsEarned = Math.round((rankBonus + p1Stats.coins * 2) * clsMult);

    const prevBestTime = c.bestTimesByCircuit[circuit.id];
    const p1NewBestTime =
      primary?.finishTimeSec !== null &&
      primary?.finishTimeSec !== undefined &&
      (prevBestTime === undefined || primary.finishTimeSec < prevBestTime);

    const prevBestLap = c.bestLapsByCircuit[circuit.id];
    const p1NewBestLap =
      primary?.bestLapSec !== null &&
      primary?.bestLapSec !== undefined &&
      (prevBestLap === undefined || primary.bestLapSec < prevBestLap);

    const prevMedal = c.medalsByCircuit[circuit.id] ?? 'none';
    const nextMedal = MEDAL_ORDER[p1Stats.medal] > MEDAL_ORDER[prevMedal] ? p1Stats.medal : prevMedal;

    let cupComplete = false;
    let cupName: string | undefined;
    let cupStandings: RaceSummary['cupStandings'];
    let wonCupId: CupId | undefined;

    if (currentMode === 'grand-prix') {
      const cup = getCupById(c.selectedCupId);
      cupName = cup.name;
      const merged = { ...gpPointsRef.current };
      entries.forEach((e) => {
        const cur = merged[e.name] ?? { name: e.name, paintHex: e.paintHex, points: 0, isHuman: e.isHuman };
        merged[e.name] = { ...cur, points: cur.points + e.gpPointsEarned };
      });
      setGpPoints(merged);
      cupStandings = Object.values(merged).sort((a, b) => b.points - a.points);
      cupComplete = gpIndexRef.current >= cup.circuitIds.length - 1;
      if (cupComplete && cupStandings[0]?.name === c.players[0].name) {
        wonCupId = cup.id;
      }
    }

    let nextCareer: CareerSave = {
      ...c,
      totalCoins: c.totalCoins + coinsEarned,
      totalRaces: c.totalRaces + 1,
      totalWins: c.totalWins + (wonRace ? 1 : 0),
      totalUltraDrifts: c.totalUltraDrifts + p1Stats.ultraDrifts,
      totalCoinsCollected: c.totalCoinsCollected + p1Stats.coins,
      bestTimesByCircuit:
        p1NewBestTime && primary?.finishTimeSec
          ? { ...c.bestTimesByCircuit, [circuit.id]: primary.finishTimeSec }
          : c.bestTimesByCircuit,
      bestLapsByCircuit:
        p1NewBestLap && primary?.bestLapSec
          ? { ...c.bestLapsByCircuit, [circuit.id]: primary.bestLapSec }
          : c.bestLapsByCircuit,
      medalsByCircuit: { ...c.medalsByCircuit, [circuit.id]: nextMedal },
      ghostsByCircuit:
        currentMode === 'time-trial' &&
        (p1NewBestTime || !c.ghostsByCircuit[circuit.id]) &&
        ghostRecording.length > 5
          ? { ...c.ghostsByCircuit, [circuit.id]: ghostRecording.slice(0, 900) }
          : c.ghostsByCircuit,
      cupTrophies: wonCupId
        ? {
            ...c.cupTrophies,
            [wonCupId]: Array.from(new Set([...(c.cupTrophies[wonCupId] ?? []), c.engineClass])),
          }
        : c.cupTrophies,
    };

    const achRes = evaluateNewAchievements(nextCareer, {
      wonRace,
      won200cc: wonRace && c.engineClass === '200cc',
      wonCupId,
      gotGoldOrBetter: p1Stats.medal === 'gold' || p1Stats.medal === 'platinum',
      didUltraDriftInRace: p1Stats.ultraDrifts > 0,
    });
    nextCareer = achRes.updated;
    setCareer(nextCareer);

    const nextSummary: RaceSummary = {
      mode: currentMode,
      battleVariant: currentMode === 'battle' ? c.battleVariant : undefined,
      circuitId: circuit.id,
      circuitName: currentMode === 'battle' ? 'Arène Bataille' : circuit.name,
      engineClass: c.engineClass,
      totalLaps: currentMode === 'grand-prix' ? 3 : c.lapsCount,
      entries,
      p1CoinsEarned: coinsEarned,
      p1Medal: p1Stats.medal,
      p1NewBestTime,
      p1NewBestLap,
      newlyUnlockedAchievements: achRes.unlockedIds,
      cupStandings,
      cupComplete,
      cupName,
    };
    setSummary(nextSummary);
    setFinishCelebration(true);
    setScreen('gameover');
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
    }
    finishTimerRef.current = window.setTimeout(() => {
      finishTimerRef.current = null;
      setFinishCelebration(false);
      if (cupComplete && cupStandings && cupStandings.length > 0) {
        engineRef.current?.showGrandPrixPodium(cupStandings.slice(0, 3));
      }
    }, 2400);
  }, []);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new KartEngine(el, careerRef.current, {
      onHudUpdate: (huds, racers) => {
        setHudList(huds);
        setMinimapRacers(racers);
      },
      onMinimapReady: (pts) => setMinimapTrack(pts),
      onRaceFinished: handleRaceFinished,
      onContextLost: (lost) => setContextLost(lost),
    });
    engineRef.current = engine;
    engine.setSyncClient(syncClient);

    if (new URLSearchParams(window.location.search).get('autostart') === '1') {
      const c = careerRef.current;
      activeCircuitIdRef.current = c.selectedCircuitId;
      engine.startRace(c.selectedCircuitId, 'single', c.engineClass, c.lapsCount, c);
      setMode('single');
      setScreen('playing');
    }

    return () => {
      engine.setSyncClient(null);
      engine.dispose();
      engineRef.current = null;
    };
  }, [handleRaceFinished, syncClient]);

  useEffect(() => {
    const unsub = syncClient.onSnapshot(setSyncSnap);
    return () => {
      unsub();
    };
  }, [syncClient]);

  useEffect(() => {
    return () => {
      if (pendingRacePreparationRef.current) {
        window.clearTimeout(pendingRacePreparationRef.current.timeoutId);
      }
      void syncClient.disconnect();
      syncClient.dispose();
    };
  }, [syncClient]);

  const broadcastLiveRoom = useCallback(
    (room: LiveRoomState, reliable = true) => {
      const snap = syncClient.getSnapshot();
      if (!snap.sessionActive || snap.role !== 'host') return;
      const pkt = {
        type: 'live:state' as const,
        roomCode: syncClient.getRoomCode(),
        senderId: syncClient.getLocalPeerId(),
        seq: syncClient.nextSeq(),
        room,
      };
      if (reliable) {
        syncClient.sendReliable(pkt, 2, 140);
      } else {
        syncClient.send(pkt);
      }
    },
    [syncClient]
  );

  const commitHostLiveRoom = useCallback(
    (nextRoom: LiveRoomState, reliable = true) => {
      liveRoomRef.current = nextRoom;
      setLiveRoom(nextRoom);
      broadcastLiveRoom(nextRoom, reliable);
    },
    [broadcastLiveRoom]
  );

  const releaseHostRace = useCallback(() => {
    const pending = pendingRacePreparationRef.current;
    const engine = engineRef.current;
    if (
      !pending ||
      !engine ||
      !Array.from(pending.expectedPeerIds).every((peerId) => pending.preparedPeerIds.has(peerId))
    ) {
      return;
    }

    window.clearTimeout(pending.timeoutId);
    pendingRacePreparationRef.current = null;
    const startAtEpochMs = Date.now() + 1600;
    const startPacket: RaceStartSyncPacket = {
      ...pending.packet,
      type: 'race:start',
      startAtEpochMs,
    };
    if (!engine.releasePreparedRace(startAtEpochMs - Date.now())) {
      setRacePrepareStatus('Impossible de lancer la course préparée. Réessayez.');
      return;
    }
    syncClient.sendReliable(startPacket, 8, 160);
    setRacePrepareStatus(null);
    setScreen('playing');
  }, [syncClient]);

  const prepareSynchronizedRace = useCallback(
    (packet: RaceStartSyncPacket & { raceId: string }, engine: KartEngine) => {
      if (pendingRacePreparationRef.current) return;
      const peerSnapshot = syncClient.getSnapshot();
      const peerIds = peerSnapshot.peers.map((peer) => peer.peerId);
      if (peerIds.length === 0) {
        engine.startRace(
          packet.circuitId,
          packet.mode,
          packet.engineClass,
          packet.lapsCount,
          careerRef.current,
          packet.battleVariant
        );
        setScreen('playing');
        return;
      }

      const hasLegacyPeer = peerSnapshot.peers.some(
        (peer) => (peer.protocolVersion ?? 1) < SYNC_PROTOCOL_VERSION
      );
      if (hasLegacyPeer) {
        const startAtEpochMs = Date.now() + 950;
        syncClient.sendReliable(
          { ...packet, type: 'race:start', startAtEpochMs },
          4,
          160
        );
        engine.startRace(
          packet.circuitId,
          packet.mode,
          packet.engineClass,
          packet.lapsCount,
          careerRef.current,
          packet.battleVariant,
          Math.max(0, startAtEpochMs - Date.now())
        );
        setRacePrepareStatus('Compatibilité ancienne : départ et impacts en mode classique.');
        window.setTimeout(() => {
          setRacePrepareStatus((status) =>
            status === 'Compatibilité ancienne : départ et impacts en mode classique.' ? null : status
          );
        }, 6000);
        setScreen('playing');
        return;
      }

      setRacePrepareStatus('Préparation du circuit sur tous les téléphones…');
      const pending = {
        packet,
        expectedPeerIds: new Set(peerIds),
        preparedPeerIds: new Set<string>(),
        timeoutId: 0,
      };
      pendingRacePreparationRef.current = pending;
      syncClient.sendReliable(
        { ...packet, type: 'race:prepare', startAtEpochMs: 0 },
        6,
        180
      );
      engine.prepareRace(
        packet.circuitId,
        packet.mode,
        packet.engineClass,
        packet.lapsCount,
        careerRef.current,
        packet.battleVariant
      );
      pending.timeoutId = window.setTimeout(() => {
        if (pendingRacePreparationRef.current !== pending) return;
        pendingRacePreparationRef.current = null;
        engine.loadCircuit(packet.circuitId, 'title', careerRef.current, { mode: packet.mode });
        setRacePrepareStatus('Un téléphone n’a pas préparé la course. Vérifiez la connexion et relancez.');
        if (packet.liveRoom) {
          const retryRoom: LiveRoomState = {
            ...packet.liveRoom,
            version: packet.liveRoom.version + 1,
            phase: 'player-select',
            updatedAtMs: Date.now(),
            players: packet.liveRoom.players.map((player) => ({ ...player, ready: false })),
          };
          const retryCareer = buildCareerFromLiveRoom(
            careerRef.current,
            retryRoom,
            syncClient.getLocalPeerId()
          );
          careerRef.current = retryCareer;
          setCareer(retryCareer);
          commitHostLiveRoom(retryRoom, true);
        }
        setShowPreRaceSelect(true);
      }, 15000);
      if (Array.from(pending.expectedPeerIds).every((peerId) => pending.preparedPeerIds.has(peerId))) {
        releaseHostRace();
      }
    },
    [commitHostLiveRoom, releaseHostRace, syncClient]
  );

  const launchLiveRaceFromHost = useCallback(
    (room: LiveRoomState, overrideCircuit?: string, resetGp = true) => {
      const engine = engineRef.current;
      if (!engine || launchingLiveRaceRef.current) return;
      const liveSync = syncClient.getSnapshot();
      if (liveSync.connected && !liveSync.protocolReady) {
        setRacePrepareStatus('Mettez à jour tous les téléphones avant de lancer la course.');
        return;
      }
      launchingLiveRaceRef.current = true;
      window.setTimeout(() => {
        launchingLiveRaceRef.current = false;
      }, 900);

      const m: GameMode = room.mode;
      let targetCircuit = overrideCircuit ?? room.circuitId;
      if (m === 'grand-prix' && resetGp) {
        const cup = getCupById(room.selectedCupId);
        targetCircuit = cup.circuitIds[0];
        setGpIndex(0);
        setGpPoints({});
      }
      const racingRoom: LiveRoomState = {
        ...room,
        version: room.version + 1,
        circuitId: targetCircuit,
        phase: 'racing',
        updatedAtMs: Date.now(),
      };
      const launchCareer = buildCareerFromLiveRoom(careerRef.current, racingRoom, syncClient.getLocalPeerId());
      const laps = m === 'grand-prix' ? 3 : racingRoom.lapsCount;
      careerRef.current = launchCareer;
      setCareer(launchCareer);
      setMode(m);
      liveRoomRef.current = racingRoom;
      setLiveRoom(racingRoom);
      activeCircuitIdRef.current = targetCircuit;
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
        finishTimerRef.current = null;
      }
      setFinishCelebration(false);
      setSummary(null);
      setShowGarage(false);
      setShowMultiDevice(false);
      setShowRecords(false);
      setShowPreRaceSelect(false);
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }

      const raceId = `${syncClient.getLocalPeerId()}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const peerDeviceMap: Record<string, number> = {};
      racingRoom.devices.forEach((d) => {
        peerDeviceMap[d.peerId] = d.deviceIndex;
      });
      prepareSynchronizedRace(
        {
          type: 'race:start',
          roomCode: syncClient.getRoomCode(),
          senderId: syncClient.getLocalPeerId(),
          seq: syncClient.nextSeq(),
          raceId,
          circuitId: targetCircuit,
          selectedCupId: racingRoom.selectedCupId,
          mode: m,
          battleVariant: m === 'battle' ? racingRoom.battleVariant : undefined,
          engineClass: racingRoom.engineClass,
          lapsCount: laps,
          startAtEpochMs: 0,
          multiDevice: launchCareer.multiDevice,
          players: launchCareer.players,
          peerDeviceMap,
          liveRoom: racingRoom,
        },
        engine
      );
    },
    [prepareSynchronizedRace, syncClient]
  );

  // Also keep host liveRoom synced with peers joining/leaving at the native level
  useEffect(() => {
    if (syncSnap.role !== 'host' || !syncSnap.sessionActive) return;
    if (!liveRoomRef.current) {
      const c = careerRef.current;
      const defaultMode: LiveLobbyMode =
        modeRef.current === 'battle' || modeRef.current === 'single' ? modeRef.current : 'grand-prix';
      const initial = createInitialLiveRoom(
        syncClient.getRoomCode(),
        syncClient.getLocalPeerId(),
        c.players[0]?.name || 'Hôte',
        {
          mode: defaultMode,
          battleVariant: c.battleVariant,
          selectedCupId: c.selectedCupId,
          circuitId: c.selectedCircuitId,
          engineClass: c.engineClass,
          lapsCount: c.lapsCount,
        }
      );
      liveRoomRef.current = initial;
      setLiveRoom(initial);
    }
    const cur = liveRoomRef.current;
    if (!cur) return;
    let updated = cur;
    for (const peer of syncSnap.peers) {
      updated = upsertLiveDevice(updated, peer.peerId, peer.name, false, Date.now(), careerRef.current.players);
    }
    // Remove peers that disappeared from peer list once disconnected cleanly
    const activeIds = new Set<string>([syncClient.getLocalPeerId(), ...syncSnap.peers.map((p) => p.peerId)]);
    if (syncSnap.peers.length === 0 && syncSnap.nativePeerCount === 0 && cur.devices.length > 1) {
      for (const dev of cur.devices) {
        if (!activeIds.has(dev.peerId)) {
          updated = removeLiveDevice(updated, dev.peerId);
        }
      }
    }
    if (updated !== cur) {
      commitHostLiveRoom(updated, true);
    }
  }, [commitHostLiveRoom, syncClient, syncSnap.nativePeerCount, syncSnap.peers, syncSnap.role, syncSnap.sessionActive]);

  useEffect(() => {
    if (syncSnap.role !== 'host' || !syncSnap.sessionActive) return;
    const intervalId = window.setInterval(() => {
      const room = liveRoomRef.current;
      if (
        room &&
        (room.phase === 'mode-select' || room.phase === 'split-choice' || room.phase === 'player-select')
      ) {
        broadcastLiveRoom(room, false);
      }
    }, 1500);
    return () => window.clearInterval(intervalId);
  }, [broadcastLiveRoom, syncSnap.role, syncSnap.sessionActive]);

  // Debug/preview support: allow inspecting live lobby views via URL query (?livelobby=host|guest|split|players)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('livelobby');
    if (!q) return;
    const c = careerRef.current;
    const hostId = q === 'guest' ? 'dev_host_preview' : syncClient.getLocalPeerId();
    const myId = syncClient.getLocalPeerId();
    let room = createInitialLiveRoom(c.multiDevice.roomCode, hostId, q === 'guest' ? 'Marie' : c.players[0]?.name || 'Léo', {
      mode: 'grand-prix',
      battleVariant: c.battleVariant,
      selectedCupId: c.selectedCupId,
      circuitId: c.selectedCircuitId,
      engineClass: c.engineClass,
      lapsCount: c.lapsCount,
    });
    room = upsertLiveDevice(room, q === 'guest' ? myId : 'dev_guest_2', q === 'guest' ? c.players[0]?.name || 'Alex' : 'Alex', false, Date.now(), c.players);
    room = upsertLiveDevice(room, 'dev_guest_3', 'Sam', false, Date.now(), c.players);
    if (q === 'split') {
      room = advanceHostToSplitChoice(room);
      room = applyDeviceChoice(room, 'dev_guest_2', 2, true, c.players).room;
    } else if (q === 'players') {
      room = advanceHostToSplitChoice(room);
      room = applyDeviceChoice(room, hostId, 1, true, c.players).room;
      room = applyDeviceChoice(room, 'dev_guest_2', 1, true, c.players).room;
      room = applyDeviceChoice(room, 'dev_guest_3', 1, true, c.players).room;
      room = applyPlayerUpdate(room, 'dev_guest_2', 0, { ready: true }).room;
    }
    liveRoomRef.current = room;
    setLiveRoom(room);
    if (room.phase === 'player-select') {
      const nextCareer = buildCareerFromLiveRoom(c, room, myId);
      setCareer(nextCareer);
      setShowPreRaceSelect(true);
    }
  }, [syncClient]);

  const buildPeerDeviceMap = useCallback((hostDeviceIndex: number): Record<string, number> => {
    const map: Record<string, number> = { [syncClient.getLocalPeerId()]: hostDeviceIndex };
    const used = new Set<number>([hostDeviceIndex]);
    const peers = syncClient.getSnapshot().peers;
    for (const peer of peers) {
      let chosen = peerDeviceMapRef.current[peer.peerId];
      if (chosen === undefined || used.has(chosen)) {
        chosen = 0;
        while (used.has(chosen) && chosen < 5) chosen += 1;
      }
      map[peer.peerId] = chosen;
      used.add(chosen);
    }
    peerDeviceMapRef.current = map;
    return map;
  }, [syncClient]);

  const broadcastLobbyConfig = useCallback((c: CareerSave, m: GameMode, reliable = false) => {
    const snap = syncClient.getSnapshot();
    if (!snap.connected || snap.role !== 'host') return;
    if (liveRoomRef.current) return; // Managed by live:state in live lobby mode
    const peerDeviceMap = buildPeerDeviceMap(c.multiDevice.myDeviceIndex);
    const pkt = {
      type: 'lobby:config' as const,
      roomCode: syncClient.getRoomCode(),
      senderId: syncClient.getLocalPeerId(),
      seq: syncClient.nextSeq(),
      mode: m,
      battleVariant: m === 'battle' ? c.battleVariant : undefined,
      selectedCupId: c.selectedCupId,
      circuitId: c.selectedCircuitId,
      engineClass: c.engineClass,
      lapsCount: c.lapsCount,
      multiDevice: c.multiDevice,
      players: c.players,
      peerDeviceMap,
    };
    if (reliable) {
      syncClient.sendReliable(pkt, 2, 180);
    } else {
      syncClient.send(pkt);
    }
  }, [buildPeerDeviceMap, syncClient]);

  // Host automatically pushes legacy lobby settings only when NOT inside LiveLobbyScreen
  useEffect(() => {
    if (screen !== 'title' || applyingRemoteLobbyRef.current || liveRoom) return;
    if (!syncSnap.connected || syncSnap.role !== 'host') return;
    broadcastLobbyConfig(career, mode, false);
  }, [
    broadcastLobbyConfig,
    career,
    liveRoom,
    mode,
    screen,
    syncSnap.connected,
    syncSnap.peers.length,
    syncSnap.role,
  ]);

  const startRaceFlow = useCallback((overrideMode?: GameMode, overrideCircuit?: string, resetGp = true) => {
    const engine = engineRef.current;
    if (!engine) return;
    const activeSync = syncClient.getSnapshot();
    if (activeSync.connected && !activeSync.protocolReady) {
      setRacePrepareStatus('Mettez à jour tous les téléphones avant de lancer la course.');
      return;
    }
    let c = careerRef.current;
    let m = overrideMode ?? modeRef.current;
    let targetCircuit = overrideCircuit ?? c.selectedCircuitId;

    // If user picked split mode while multiDevice is still 1P, default to 2P on 1 device
    if (m === 'split' && c.multiDevice.totalPlayers < 2) {
      const md: MultiDeviceConfig = {
        totalPlayers: 2,
        totalDevices: 1,
        splitDeviceIndices: [0],
        myDeviceIndex: 0,
        roomCode: c.multiDevice.roomCode,
        devices: allocateDevices(2, 1, [0]),
      };
      c = { ...c, multiDevice: md };
      setCareer(c);
    }

    // Keep the chosen mode (grand-prix, single, battle, split) active when multiple local players share this device.
    // KartEngine automatically splits the viewport based on career.multiDevice.myDeviceIndex.

    if (m === 'grand-prix' && resetGp) {
      const cup = getCupById(c.selectedCupId);
      targetCircuit = cup.circuitIds[0];
      setGpIndex(0);
      setGpPoints({});
    }

    activeCircuitIdRef.current = targetCircuit;
    const laps = m === 'grand-prix' || m === 'time-trial' ? 3 : c.lapsCount;
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    setFinishCelebration(false);
    setSummary(null);
    setShowGarage(false);
    setShowMultiDevice(false);
    setShowRecords(false);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const syncSnapNow = syncClient.getSnapshot();
    let launchCareer = c;
    let peerDeviceMap: Record<string, number> | undefined;
    if (syncSnapNow.connected && syncSnapNow.role === 'host') {
      peerDeviceMap = buildPeerDeviceMap(c.multiDevice.myDeviceIndex);
      const neededDevices = Math.max(c.multiDevice.totalDevices, syncSnapNow.peers.length + 1);
      const neededPlayers = Math.max(c.multiDevice.totalPlayers, neededDevices);
      if (neededDevices !== c.multiDevice.totalDevices || neededPlayers !== c.multiDevice.totalPlayers) {
        const md: MultiDeviceConfig = {
          ...c.multiDevice,
          totalPlayers: Math.min(6, neededPlayers),
          totalDevices: Math.min(6, neededDevices),
          devices: allocateDevices(Math.min(6, neededPlayers), Math.min(6, neededDevices), c.multiDevice.splitDeviceIndices),
        };
        launchCareer = { ...c, multiDevice: md };
        careerRef.current = launchCareer;
        setCareer(launchCareer);
      }
    }

    if (syncSnapNow.connected && syncSnapNow.role === 'host') {
      const raceId = `${syncClient.getLocalPeerId()}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      prepareSynchronizedRace(
        {
          type: 'race:start',
          roomCode: syncClient.getRoomCode(),
          senderId: syncClient.getLocalPeerId(),
          seq: syncClient.nextSeq(),
          raceId,
          circuitId: targetCircuit,
          selectedCupId: launchCareer.selectedCupId,
          mode: m,
          battleVariant: m === 'battle' ? launchCareer.battleVariant : undefined,
          engineClass: launchCareer.engineClass,
          lapsCount: laps,
          startAtEpochMs: 0,
          multiDevice: launchCareer.multiDevice,
          players: launchCareer.players,
          peerDeviceMap,
        },
        engine
      );
    } else {
      engine.startRace(targetCircuit, m, launchCareer.engineClass, laps, launchCareer, launchCareer.battleVariant);
      setScreen('playing');
    }
  }, [buildPeerDeviceMap, prepareSynchronizedRace, syncClient]);

  useEffect(() => {
    const unsub = syncClient.onPacket((pkt) => {
      const snap = syncClient.getSnapshot();

      // === LIVE ROOM AUTHORITATIVE PROTOCOL ===
      if (pkt.type === 'live:state' && snap.role === 'guest') {
        const incoming = pkt.room;
        const prev = liveRoomRef.current;
        if (prev && incoming.roomCode === prev.roomCode && incoming.version <= prev.version) {
          return;
        }
        liveRoomRef.current = incoming;
        setLiveRoom(incoming);
        setShowMultiDevice(false);

        const nextCareer = buildCareerFromLiveRoom(
          careerRef.current,
          incoming,
          syncClient.getLocalPeerId()
        );
        careerRef.current = nextCareer;
        setCareer(nextCareer);
        setMode(incoming.mode);

        if (incoming.phase === 'mode-select' || incoming.phase === 'split-choice') {
          setShowPreRaceSelect(false);
          if (screenRef.current !== 'title') {
            setFinishCelebration(false);
            setSummary(null);
            setScreen('title');
            engineRef.current?.loadCircuit(incoming.circuitId, 'title', nextCareer, { mode: incoming.mode });
          } else {
            engineRef.current?.loadCircuit(incoming.circuitId, 'title', nextCareer, { mode: incoming.mode });
          }
        } else if (incoming.phase === 'player-select') {
          if (prev?.phase === 'racing') {
            preparedRaceIdRef.current = null;
            setRacePrepareStatus(null);
            engineRef.current?.loadCircuit(incoming.circuitId, 'title', nextCareer, { mode: incoming.mode });
          }
          setShowPreRaceSelect(true);
        }
        return;
      }

      if (pkt.type === 'live:device-choice' && snap.role === 'host') {
        const cur = liveRoomRef.current;
        if (!cur) return;
        const withDev = upsertLiveDevice(
          cur,
          pkt.senderId,
          pkt.label || 'Invité',
          false,
          Date.now(),
          careerRef.current.players
        );
        const { room: nextRoom, advancedToPlayerSelect } = applyDeviceChoice(
          withDev,
          pkt.senderId,
          pkt.splitCount,
          pkt.confirmed,
          careerRef.current.players
        );
        commitHostLiveRoom(nextRoom, true);
        if (advancedToPlayerSelect) {
          const nextCareer = buildCareerFromLiveRoom(careerRef.current, nextRoom, syncClient.getLocalPeerId());
          careerRef.current = nextCareer;
          setCareer(nextCareer);
          setShowPreRaceSelect(true);
        }
        return;
      }

      if (pkt.type === 'live:player-update' && snap.role === 'host') {
        const cur = liveRoomRef.current;
        if (!cur) return;
        const { room: nextRoom, allReady } = applyPlayerUpdate(
          cur,
          pkt.senderId,
          pkt.localIndex,
          {
            name: pkt.name,
            characterId: pkt.characterId,
            kartId: pkt.kartId,
            ready: pkt.ready,
          }
        );
        commitHostLiveRoom(nextRoom, true);
        if (allReady) {
          launchLiveRaceFromHost(nextRoom, nextRoom.circuitId, true);
        }
        return;
      }

      // Host: when a peer says hello, register in liveRoom & broadcast live:state immediately
      if (pkt.type === 'peer:hello' && snap.role === 'host') {
        const cur = liveRoomRef.current;
        if (cur) {
          const nextRoom = upsertLiveDevice(
            cur,
            pkt.senderId,
            pkt.name || 'Invité',
            false,
            Date.now(),
            careerRef.current.players
          );
          if (nextRoom !== cur) {
            commitHostLiveRoom(nextRoom, true);
          } else {
            broadcastLiveRoom(cur, false);
          }
          return;
        }
      }

      if (pkt.type === 'peer:leave' && snap.role === 'host') {
        const cur = liveRoomRef.current;
        if (cur) {
          const nextRoom = removeLiveDevice(cur, pkt.senderId);
          if (nextRoom !== cur) {
            commitHostLiveRoom(nextRoom, true);
          }
        }
        return;
      }

      // Legacy fallback: host pushes lobby:config if liveRoom isn't active
      if (pkt.type === 'peer:hello' && snap.role === 'host') {
        const c = careerRef.current;
        const peerMap = buildPeerDeviceMap(c.multiDevice.myDeviceIndex);
        const neededDevices = Math.min(6, Math.max(c.multiDevice.totalDevices, Object.keys(peerMap).length));
        const neededPlayers = Math.min(6, Math.max(c.multiDevice.totalPlayers, neededDevices));
        const nextDevices =
          neededDevices !== c.multiDevice.totalDevices || neededPlayers !== c.multiDevice.totalPlayers
            ? allocateDevices(neededPlayers, neededDevices, c.multiDevice.splitDeviceIndices)
            : c.multiDevice.devices;
        const assignedDeviceIdx = peerMap[pkt.senderId];
        const guestSlotIdx = assignedDeviceIdx !== undefined ? nextDevices[assignedDeviceIdx]?.playerSlots[0] : undefined;
        let nextPlayers = c.players;
        const trimmedName = pkt.name?.trim();
        let playersChanged = false;
        if (guestSlotIdx !== undefined && trimmedName && c.players[guestSlotIdx] && c.players[guestSlotIdx].name !== trimmedName) {
          nextPlayers = c.players.map((pl, idx) =>
            idx === guestSlotIdx ? { ...pl, name: trimmedName.slice(0, 14) } : pl
          );
          playersChanged = true;
        }
        let nextCareer = c;
        if (neededDevices !== c.multiDevice.totalDevices || neededPlayers !== c.multiDevice.totalPlayers || playersChanged) {
          nextCareer = {
            ...c,
            players: nextPlayers,
            multiDevice: {
              ...c.multiDevice,
              totalPlayers: neededPlayers,
              totalDevices: neededDevices,
              devices: nextDevices,
            },
          };
          careerRef.current = nextCareer;
          setCareer(nextCareer);
        }
        broadcastLobbyConfig(nextCareer, modeRef.current, false);
        return;
      }

      if (pkt.type === 'lobby:config' && snap.role === 'guest' && !liveRoomRef.current) {
        const myId = syncClient.getLocalPeerId();
        const prevCareer = careerRef.current;
        const prevSeat = prevCareer.multiDevice.devices[prevCareer.multiDevice.myDeviceIndex] ?? prevCareer.multiDevice.devices[0];
        const prevMySlot = prevSeat?.playerSlots[0] ?? 0;
        const prevMyName = prevCareer.players[prevMySlot]?.name?.trim();
        const assignedIdx = pkt.peerDeviceMap?.[myId];
        const nextMd: MultiDeviceConfig = {
          ...pkt.multiDevice,
          myDeviceIndex:
            assignedIdx !== undefined
              ? Math.max(0, Math.min(pkt.multiDevice.devices.length - 1, assignedIdx))
              : Math.max(0, Math.min(pkt.multiDevice.devices.length - 1, prevCareer.multiDevice.myDeviceIndex)),
        };
        const nextMySlot = nextMd.devices[nextMd.myDeviceIndex]?.playerSlots[0] ?? 0;
        const mergedPlayers =
          pkt.players && pkt.players.length > 0
            ? pkt.players.map((pl, idx) =>
                idx === nextMySlot && prevMyName && !/^Joueur\s+\d+$/i.test(prevMyName)
                  ? { ...pl, name: prevMyName }
                  : pl
              )
            : prevCareer.players;
        applyingRemoteLobbyRef.current = true;
        const nextCareer: CareerSave = {
          ...prevCareer,
          selectedCupId: pkt.selectedCupId ?? prevCareer.selectedCupId,
          selectedCircuitId: pkt.circuitId,
          engineClass: pkt.engineClass,
          lapsCount: pkt.lapsCount,
          battleVariant: pkt.battleVariant ?? prevCareer.battleVariant,
          multiDevice: nextMd,
          players: mergedPlayers,
        };
        careerRef.current = nextCareer;
        setCareer(nextCareer);
        setMode(pkt.mode);
        syncClient.setLocalIdentity(
          nextCareer.players[nextMySlot]?.name ?? 'Invité',
          nextMd.myDeviceIndex
        );
        if (screenRef.current === 'title') {
          engineRef.current?.loadCircuit(pkt.circuitId, 'title', nextCareer, { mode: pkt.mode });
        }
        window.setTimeout(() => {
          applyingRemoteLobbyRef.current = false;
        }, 0);
        return;
      }

      if (pkt.type === 'race:prepared' && snap.role === 'host') {
        const pending = pendingRacePreparationRef.current;
        if (!pending || pkt.raceId !== pending.packet.raceId || !pending.expectedPeerIds.has(pkt.senderId)) {
          return;
        }
        pending.preparedPeerIds.add(pkt.senderId);
        setRacePrepareStatus(
          `Course préparée : ${pending.preparedPeerIds.size}/${pending.expectedPeerIds.size} téléphone(s)…`
        );
        releaseHostRace();
        return;
      }

      if (pkt.type === 'race:started') return;

      if (pkt.type === 'race:prepare' && snap.role === 'guest') {
        const engine = engineRef.current;
        if (!engine || !pkt.raceId) return;
        if (preparedRaceIdRef.current === pkt.raceId) {
          syncClient.sendReliable(
            {
              type: 'race:prepared',
              roomCode: syncClient.getRoomCode(),
              senderId: syncClient.getLocalPeerId(),
              seq: syncClient.nextSeq(),
              raceId: pkt.raceId,
            },
            3,
            140
          );
          return;
        }
        const nextCareer = buildCareerFromRacePacket(careerRef.current, pkt, syncClient.getLocalPeerId());
        careerRef.current = nextCareer;
        setCareer(nextCareer);
        setMode(pkt.mode);
        activeCircuitIdRef.current = pkt.circuitId;
        if (pkt.liveRoom) {
          liveRoomRef.current = pkt.liveRoom;
          setLiveRoom(pkt.liveRoom);
        }
        if (finishTimerRef.current !== null) {
          window.clearTimeout(finishTimerRef.current);
          finishTimerRef.current = null;
        }
        setFinishCelebration(false);
        setSummary(null);
        setShowGarage(false);
        setShowMultiDevice(false);
        setShowRecords(false);
        setShowPreRaceSelect(false);
        setRacePrepareStatus('Préparation du circuit…');
        engine.prepareRace(
          pkt.circuitId,
          pkt.mode,
          pkt.engineClass,
          pkt.lapsCount,
          nextCareer,
          pkt.battleVariant
        );
        preparedRaceIdRef.current = pkt.raceId;
        setRacePrepareStatus('Circuit prêt, attente du départ de l’hôte…');
        syncClient.sendReliable(
          {
            type: 'race:prepared',
            roomCode: syncClient.getRoomCode(),
            senderId: syncClient.getLocalPeerId(),
            seq: syncClient.nextSeq(),
            raceId: pkt.raceId,
          },
          4,
          140
        );
        return;
      }

      if (pkt.type !== 'race:start') return;
      if (snap.role !== 'guest') return;
      const engine = engineRef.current;
      if (!engine) return;
      const myId = syncClient.getLocalPeerId();
      if (pkt.liveRoom) {
        liveRoomRef.current = pkt.liveRoom;
        setLiveRoom(pkt.liveRoom);
      }
      const nextCareer = buildCareerFromRacePacket(careerRef.current, pkt, myId);

      careerRef.current = nextCareer;
      setCareer(nextCareer);
      setMode(pkt.mode);
      activeCircuitIdRef.current = pkt.circuitId;
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
        finishTimerRef.current = null;
      }
      setFinishCelebration(false);
      setSummary(null);
      setShowGarage(false);
      setShowMultiDevice(false);
      setShowRecords(false);
      setShowPreRaceSelect(false);

      const hostNowEstimate = Date.now() + syncClient.getClockOffsetMs();
      const startDelayMs = Math.max(0, Math.min(4000, pkt.startAtEpochMs - hostNowEstimate));
      const preparedForThisRace = Boolean(pkt.raceId && preparedRaceIdRef.current === pkt.raceId);
      if (preparedForThisRace) {
        if (!engine.releasePreparedRace(startDelayMs)) {
          setRacePrepareStatus('Le circuit préparé n’est plus disponible. Relancez la course.');
          return;
        }
      } else {
        engine.startRace(
          pkt.circuitId,
          pkt.mode,
          pkt.engineClass,
          pkt.lapsCount,
          nextCareer,
          pkt.battleVariant,
          startDelayMs
        );
      }
      preparedRaceIdRef.current = null;
      setRacePrepareStatus(null);
      if (pkt.raceId) {
        syncClient.sendReliable(
          {
            type: 'race:started',
            roomCode: syncClient.getRoomCode(),
            senderId: syncClient.getLocalPeerId(),
            seq: syncClient.nextSeq(),
            raceId: pkt.raceId,
          },
          3,
          140
        );
      }
      setScreen('playing');
    });
    return () => {
      unsub();
    };
  }, [broadcastLiveRoom, broadcastLobbyConfig, buildPeerDeviceMap, commitHostLiveRoom, launchLiveRaceFromHost, releaseHostRace, syncClient]);

  const handleNextAfterResults = useCallback(() => {
    const c = careerRef.current;
    const curLive = liveRoomRef.current;
    if (curLive && curLive.hostPeerId === syncClient.getLocalPeerId()) {
      if (modeRef.current === 'grand-prix' && summary && !summary.cupComplete) {
        const cup = getCupById(curLive.selectedCupId);
        const nextIdx = gpIndexRef.current + 1;
        const nextCircuitId = cup.circuitIds[nextIdx];
        setGpIndex(nextIdx);
        launchLiveRaceFromHost(curLive, nextCircuitId, false);
      } else {
        const nextRoom = returnLiveRoomToModeSelect(curLive);
        commitHostLiveRoom(nextRoom, true);
        setFinishCelebration(false);
        setSummary(null);
        setShowPreRaceSelect(false);
        setScreen('title');
      }
      return;
    }
    if (modeRef.current === 'grand-prix' && summary && !summary.cupComplete) {
      const cup = getCupById(c.selectedCupId);
      const nextIdx = gpIndexRef.current + 1;
      const nextCircuitId = cup.circuitIds[nextIdx];
      setGpIndex(nextIdx);
      activeCircuitIdRef.current = nextCircuitId;
      setSummary(null);
      engineRef.current?.startRace(nextCircuitId, 'grand-prix', c.engineClass, 3, c);
      setScreen('playing');
    } else {
      startRaceFlow(modeRef.current, activeCircuitIdRef.current, true);
    }
  }, [commitHostLiveRoom, launchLiveRaceFromHost, startRaceFlow, summary, syncClient]);

  const handleReturnToLiveLobby = useCallback(() => {
    const curLive = liveRoomRef.current;
    if (curLive && curLive.hostPeerId === syncClient.getLocalPeerId()) {
      const nextRoom = returnLiveRoomToModeSelect(curLive);
      commitHostLiveRoom(nextRoom, true);
    }
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    setFinishCelebration(false);
    setSummary(null);
    setShowPreRaceSelect(false);
    setScreen('title');
    const c = careerRef.current;
    engineRef.current?.loadCircuit(c.selectedCircuitId, 'title', c, { mode: modeRef.current });
  }, [commitHostLiveRoom, syncClient]);

  const handleLeaveLiveRoom = useCallback(() => {
    liveRoomRef.current = null;
    setLiveRoom(null);
    setShowPreRaceSelect(false);
    setShowMultiDevice(false);
    void syncClient.disconnect();
    const c = careerRef.current;
    if (screenRef.current !== 'title') {
      setFinishCelebration(false);
      setSummary(null);
      setScreen('title');
      engineRef.current?.loadCircuit(c.selectedCircuitId, 'title', c, { mode: modeRef.current });
    }
  }, [syncClient]);

  const handleQuitToTitle = useCallback(() => {
    if (liveRoomRef.current) {
      handleLeaveLiveRoom();
      return;
    }
    const c = careerRef.current;
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    setFinishCelebration(false);
    setSummary(null);
    setScreen('title');
    engineRef.current?.loadCircuit(c.selectedCircuitId, 'title', c, { mode: modeRef.current });
  }, [handleLeaveLiveRoom]);

  const togglePause = useCallback(() => {
    if (screenRef.current === 'playing') {
      engineRef.current?.setPaused(true);
      setScreen('paused');
    } else if (screenRef.current === 'paused') {
      engineRef.current?.setPaused(false);
      setScreen('playing');
    }
  }, []);

  const cycleCamera = useCallback(() => {
    setCareer((prev) => {
      const next = CAMERA_CYCLE[(CAMERA_CYCLE.indexOf(prev.cameraMode) + 1) % CAMERA_CYCLE.length];
      engineRef.current?.setCameraMode(next);
      return { ...prev, cameraMode: next };
    });
  }, []);

  const toggleAudio = useCallback(() => {
    setCareer((prev) => {
      const next = !prev.audioEnabled;
      engineRef.current?.setAudioEnabled(next);
      return { ...prev, audioEnabled: next };
    });
  }, []);

  const toggleAutoThrottle = useCallback(() => {
    setCareer((prev) => {
      const next = !prev.autoThrottle;
      engineRef.current?.setAutoThrottle(next);
      return { ...prev, autoThrottle: next };
    });
  }, []);

  const toggleSmartSteering = useCallback(() => {
    setCareer((prev) => {
      const next = !prev.smartSteering;
      engineRef.current?.setSmartSteering(next);
      return { ...prev, smartSteering: next };
    });
  }, []);

  const handleRestartRace = useCallback(() => {
    startRaceFlow(modeRef.current, activeCircuitIdRef.current, false);
  }, [startRaceFlow]);

  const handleRecover = useCallback((localIdx: number) => {
    engineRef.current?.triggerRecover(localIdx);
  }, []);

  const handleTouch = useCallback(
    (
      localIdx: number,
      ctrl: 'left' | 'right' | 'throttle' | 'brake' | 'drift' | 'item',
      active: boolean,
      throwDir?: 'forward' | 'backward' | 'auto'
    ) => {
      engineRef.current?.setTouchControl(localIdx, ctrl, active, throwDir);
    },
    []
  );

  const handleTouchJoystick = useCallback((localIdx: number, steerAnalog: number, driveAnalog: number) => {
    engineRef.current?.setTouchJoystick(localIdx, steerAnalog, driveAnalog);
  }, []);

  const openPreRaceSelect = useCallback(() => {
    if (modeRef.current === 'split' && careerRef.current.multiDevice.totalPlayers < 2) {
      setCareer((prev) => ({
        ...prev,
        multiDevice: {
          totalPlayers: 2,
          totalDevices: 1,
          splitDeviceIndices: [0],
          myDeviceIndex: 0,
          roomCode: prev.multiDevice.roomCode,
          devices: allocateDevices(2, 1, [0]),
        },
      }));
    }
    setShowPreRaceSelect(true);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const k = e.key.toLowerCase();
      if (
        screenRef.current === 'title' &&
        !showGarage &&
        !showMultiDevice &&
        !showRecords &&
        !showPreRaceSelect &&
        (k === 'enter' || k === ' ')
      ) {
        e.preventDefault();
        openPreRaceSelect();
      } else if (
        (screenRef.current === 'playing' || screenRef.current === 'paused') &&
        (k === 'escape' || k === 'p')
      ) {
        e.preventDefault();
        togglePause();
      } else if (screenRef.current === 'playing' && k === 'c') {
        cycleCamera();
      } else if (k === 'm') {
        toggleAudio();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cycleCamera, openPreRaceSelect, showGarage, showMultiDevice, showPreRaceSelect, showRecords, toggleAudio, togglePause]);

  const handleSelectCircuitPreview = (id: string) => {
    activeCircuitIdRef.current = id;
    setCareer((prev) => {
      const next = { ...prev, selectedCircuitId: id };
      engineRef.current?.loadCircuit(id, 'title', next, { mode });
      return next;
    });
  };

  const handleSelectCup = (id: CupId) => {
    const cup = getCupById(id);
    setCareer((prev) => {
      const next = { ...prev, selectedCupId: id, selectedCircuitId: cup.circuitIds[0] };
      engineRef.current?.loadCircuit(cup.circuitIds[0], 'title', next, { mode });
      return next;
    });
  };

  const updatePlayer = (slotIndex: number, patch: Partial<CareerSave['players'][number]>, refresh3D = false) => {
    setCareer((prev) => {
      const players = prev.players.map((pl, idx) => (idx === slotIndex ? { ...pl, ...patch } : pl));
      const next = { ...prev, players };
      const mySeat = prev.multiDevice.devices[prev.multiDevice.myDeviceIndex] ?? prev.multiDevice.devices[0];
      const myPrimarySlot = mySeat?.playerSlots[0] ?? 0;
      if (patch.name !== undefined && slotIndex === myPrimarySlot) {
        syncClient.setLocalIdentity(patch.name, prev.multiDevice.myDeviceIndex);
      }
      const curLive = liveRoomRef.current;
      if (curLive && curLive.phase === 'player-select' && mySeat) {
        const localIdx = mySeat.playerSlots.indexOf(slotIndex);
        if (localIdx === 0 || localIdx === 1) {
          const livePatch = {
            name: patch.name,
            characterId: patch.characterId,
            kartId: patch.kartId,
          };
          if (curLive.hostPeerId === syncClient.getLocalPeerId()) {
            const { room: nextRoom } = applyPlayerUpdate(
              curLive,
              syncClient.getLocalPeerId(),
              localIdx,
              livePatch
            );
            commitHostLiveRoom(nextRoom, true);
          } else {
            syncClient.sendReliable(
              {
                type: 'live:player-update',
                roomCode: syncClient.getRoomCode(),
                senderId: syncClient.getLocalPeerId(),
                seq: syncClient.nextSeq(),
                localIndex: localIdx,
                ...livePatch,
              },
              2,
              140
            );
          }
        }
      }
      if (refresh3D) {
        engineRef.current?.loadCircuit(next.selectedCircuitId, 'title', next, { mode });
      }
      return next;
    });
  };

  const handleLivePlayerReady = useCallback(
    (localIndex: 0 | 1, ready: boolean) => {
      const cur = liveRoomRef.current;
      if (!cur) return;
      if (cur.hostPeerId === syncClient.getLocalPeerId()) {
        const { room: nextRoom, allReady } = applyPlayerUpdate(
          cur,
          syncClient.getLocalPeerId(),
          localIndex,
          { ready }
        );
        commitHostLiveRoom(nextRoom, true);
        if (allReady) {
          launchLiveRaceFromHost(nextRoom, nextRoom.circuitId, true);
        }
      } else {
        syncClient.sendReliable(
          {
            type: 'live:player-update',
            roomCode: syncClient.getRoomCode(),
            senderId: syncClient.getLocalPeerId(),
            seq: syncClient.nextSeq(),
            localIndex,
            ready,
          },
          2,
          140
        );
      }
    },
    [commitHostLiveRoom, launchLiveRaceFromHost, syncClient]
  );

  const handleLiveDeviceSplitChoice = useCallback(
    (splitCount: 1 | 2, confirmed: boolean) => {
      const cur = liveRoomRef.current;
      if (!cur) return;
      const myName = careerRef.current.players[0]?.name || 'Joueur';
      if (cur.hostPeerId === syncClient.getLocalPeerId()) {
        const { room: nextRoom, advancedToPlayerSelect } = applyDeviceChoice(
          cur,
          syncClient.getLocalPeerId(),
          splitCount,
          confirmed,
          careerRef.current.players
        );
        commitHostLiveRoom(nextRoom, true);
        if (advancedToPlayerSelect) {
          const nextCareer = buildCareerFromLiveRoom(
            careerRef.current,
            nextRoom,
            syncClient.getLocalPeerId()
          );
          careerRef.current = nextCareer;
          setCareer(nextCareer);
          setShowPreRaceSelect(true);
        }
      } else {
        syncClient.sendReliable(
          {
            type: 'live:device-choice',
            roomCode: syncClient.getRoomCode(),
            senderId: syncClient.getLocalPeerId(),
            seq: syncClient.nextSeq(),
            splitCount,
            confirmed,
            label: myName,
          },
          2,
          140
        );
      }
    },
    [commitHostLiveRoom, syncClient]
  );

  const mySeat = career.multiDevice.devices[career.multiDevice.myDeviceIndex] ?? career.multiDevice.devices[0];
  const myPrimarySlot = mySeat?.playerSlots[0] ?? 0;

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#0b1018]">
      <div ref={mountRef} data-testid="kart-canvas" className="h-full w-full" />

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1018]/95 p-6 text-center text-sm text-slate-200">
          Contexte graphique temporairement interrompu — restauration en cours…
        </div>
      )}

      {racePrepareStatus && (
        <div
          role="status"
          className="fixed left-1/2 top-4 z-[70] w-[min(92vw,34rem)] -translate-x-1/2 rounded-xl border border-amber-300/50 bg-slate-950/90 px-4 py-3 text-center text-sm font-semibold text-amber-100 shadow-xl"
        >
          {racePrepareStatus}
        </div>
      )}

      {screen === 'title' && (
        <TitleOverlay
          career={career}
          mode={mode}
          onModeChange={setMode}
          onSelectCircuit={handleSelectCircuitPreview}
          onSelectCup={handleSelectCup}
          onSelectEngineClass={(cls: EngineClass) => setCareer((p) => ({ ...p, engineClass: cls }))}
          onSelectBattleVariant={(v: BattleVariant) => setCareer((p) => ({ ...p, battleVariant: v }))}
          onSelectLaps={(laps: number) => setCareer((p) => ({ ...p, lapsCount: laps }))}
          onStart={openPreRaceSelect}
          onEnterSolo={() => {
            setMode((prev) => (prev === 'split' || prev === 'battle' ? 'grand-prix' : prev));
            setCareer((prev) => {
              if (!syncClient.getSnapshot().connected && prev.multiDevice.totalPlayers > 1 && prev.multiDevice.totalDevices === 1) {
                return {
                  ...prev,
                  multiDevice: {
                    ...prev.multiDevice,
                    totalPlayers: 1,
                    totalDevices: 1,
                    splitDeviceIndices: [],
                    myDeviceIndex: 0,
                    devices: allocateDevices(1, 1, []),
                  },
                };
              }
              return prev;
            });
          }}
          onSelectSplitLocal={() => {
            setMode('split');
            setCareer((prev) => {
              if (prev.multiDevice.totalDevices === 1 && prev.multiDevice.totalPlayers === 2 && prev.multiDevice.devices[0]?.split) {
                return prev;
              }
              return {
                ...prev,
                multiDevice: {
                  ...prev.multiDevice,
                  totalPlayers: 2,
                  totalDevices: 1,
                  splitDeviceIndices: [0],
                  myDeviceIndex: 0,
                  devices: allocateDevices(2, 1, [0]),
                },
              };
            });
          }}
          onOpenGarage={() => setShowGarage(true)}
          onOpenMultiDevice={() => setShowMultiDevice(true)}
          onOpenRecords={() => setShowRecords(true)}
          onToggleAudio={toggleAudio}
          onToggleAutoThrottle={toggleAutoThrottle}
          onToggleSmartSteering={toggleSmartSteering}
          onRenamePlayer={(name) => updatePlayer(myPrimarySlot, { name }, false)}
          syncBadge={syncSnap.connected ? `BT · ${syncSnap.peers.length + 1}` : null}
          apkUpdate={apkUpdate}
          apkStatus={apkStatus}
          onCheckApkUpdate={handleCheckApkUpdate}
          onInstallApkUpdate={triggerApkInstall}
        />
      )}

      {(screen === 'playing' || screen === 'paused') && (
        <GameHud
          mode={mode}
          huds={hudList}
          circuitName={getCircuitById(activeCircuitIdRef.current).name}
          minimapTrack={minimapTrack}
          minimapRacers={minimapRacers}
          splitOrientation={career.splitOrientation}
          cameraMode={career.cameraMode}
          audioEnabled={career.audioEnabled}
          autoThrottle={career.autoThrottle}
          onPause={togglePause}
          onRestart={handleRestartRace}
          onToggleAudio={toggleAudio}
          onToggleAutoThrottle={toggleAutoThrottle}
          onCycleCamera={cycleCamera}
          onRecover={handleRecover}
          onTouch={handleTouch}
          onTouchJoystick={handleTouchJoystick}
        />
      )}

      {screen === 'paused' && (
        <PauseModal
          circuitName={mode === 'battle' ? 'Arène Bataille' : getCircuitById(activeCircuitIdRef.current).name}
          autoThrottle={career.autoThrottle}
          smartSteering={career.smartSteering}
          onToggleAutoThrottle={toggleAutoThrottle}
          onToggleSmartSteering={toggleSmartSteering}
          onResume={togglePause}
          onRestart={() => startRaceFlow(mode, activeCircuitIdRef.current, false)}
          onQuit={handleQuitToTitle}
        />
      )}

      {screen === 'gameover' && summary && finishCelebration && (
        <FinishCelebrationOverlay
          summary={summary}
          onContinue={() => {
            if (finishTimerRef.current !== null) {
              window.clearTimeout(finishTimerRef.current);
              finishTimerRef.current = null;
            }
            setFinishCelebration(false);
            if (summary.cupComplete && summary.cupStandings && summary.cupStandings.length > 0) {
              engineRef.current?.showGrandPrixPodium(summary.cupStandings.slice(0, 3));
            }
          }}
        />
      )}

      {screen === 'gameover' && summary && !finishCelebration && (
        <ResultsModal
          summary={summary}
          onNext={handleNextAfterResults}
          onRestart={() => {
            if (liveRoomRef.current && liveRoomRef.current.hostPeerId === syncClient.getLocalPeerId()) {
              launchLiveRaceFromHost(liveRoomRef.current, activeCircuitIdRef.current, false);
            } else {
              startRaceFlow(mode, activeCircuitIdRef.current, false);
            }
          }}
          onQuit={handleQuitToTitle}
          isLive={Boolean(liveRoom)}
          isLiveHost={Boolean(liveRoom && liveRoom.hostPeerId === syncClient.getLocalPeerId())}
          onReturnToLiveLobby={handleReturnToLiveLobby}
        />
      )}

      {screen === 'title' && liveRoom && !showPreRaceSelect && (liveRoom.phase === 'mode-select' || liveRoom.phase === 'split-choice') && (
        <LiveLobbyScreen
          room={liveRoom}
          localPeerId={syncClient.getLocalPeerId()}
          isHost={liveRoom.hostPeerId === syncClient.getLocalPeerId()}
          splitOrientation={career.splitOrientation}
          statusText={syncSnap.statusText}
          lastError={syncSnap.lastError}
          protocolReady={syncSnap.protocolReady}
          legacyPeerCount={syncSnap.legacyPeerCount}
          onUpdateMode={(m: LiveLobbyMode) => {
            const cur = liveRoomRef.current;
            if (!cur || cur.hostPeerId !== syncClient.getLocalPeerId()) return;
            const next = setLiveModeSettings(cur, { mode: m });
            commitHostLiveRoom(next, true);
            setMode(m);
          }}
          onUpdateCup={(cupId: CupId) => {
            const cur = liveRoomRef.current;
            if (!cur || cur.hostPeerId !== syncClient.getLocalPeerId()) return;
            const cup = getCupById(cupId);
            const next = setLiveModeSettings(cur, { selectedCupId: cupId, circuitId: cup.circuitIds[0] });
            commitHostLiveRoom(next, true);
          }}
          onUpdateCircuit={(circuitId: string) => {
            const cur = liveRoomRef.current;
            if (!cur || cur.hostPeerId !== syncClient.getLocalPeerId()) return;
            const next = setLiveModeSettings(cur, { circuitId });
            commitHostLiveRoom(next, true);
            engineRef.current?.loadCircuit(circuitId, 'title', careerRef.current, { mode: next.mode });
          }}
          onUpdateEngineClass={(engineClass: EngineClass) => {
            const cur = liveRoomRef.current;
            if (!cur || cur.hostPeerId !== syncClient.getLocalPeerId()) return;
            const next = setLiveModeSettings(cur, { engineClass });
            commitHostLiveRoom(next, true);
          }}
          onUpdateLaps={(lapsCount: number) => {
            const cur = liveRoomRef.current;
            if (!cur || cur.hostPeerId !== syncClient.getLocalPeerId()) return;
            const next = setLiveModeSettings(cur, { lapsCount });
            commitHostLiveRoom(next, true);
          }}
          onUpdateBattleVariant={(battleVariant: BattleVariant) => {
            const cur = liveRoomRef.current;
            if (!cur || cur.hostPeerId !== syncClient.getLocalPeerId()) return;
            const next = setLiveModeSettings(cur, { battleVariant });
            commitHostLiveRoom(next, true);
          }}
          onHostContinueToSplit={() => {
            const cur = liveRoomRef.current;
            if (!cur || cur.hostPeerId !== syncClient.getLocalPeerId()) return;
            const next = advanceHostToSplitChoice(cur);
            commitHostLiveRoom(next, true);
          }}
          onHostBackToMode={() => {
            const cur = liveRoomRef.current;
            if (!cur || cur.hostPeerId !== syncClient.getLocalPeerId()) return;
            const next = returnLiveRoomToModeSelect(cur);
            commitHostLiveRoom(next, true);
          }}
          onDeviceSplitChoice={handleLiveDeviceSplitChoice}
          onSplitOrientation={(o: SplitOrientation) => setCareer((p) => ({ ...p, splitOrientation: o }))}
          onLeave={handleLeaveLiveRoom}
        />
      )}

      {showMultiDevice && (
        <MultiDeviceModal
          config={career.multiDevice}
          players={career.players}
          splitOrientation={career.splitOrientation}
          syncClient={syncClient}
          onChange={(nextMd) => {
            setCareer((prev) => ({ ...prev, multiDevice: nextMd }));
          }}
          onSplitOrientation={(o: SplitOrientation) => setCareer((p) => ({ ...p, splitOrientation: o }))}
          onHostStarted={() => {
            const c = careerRef.current;
            const defaultMode: LiveLobbyMode =
              modeRef.current === 'battle' || modeRef.current === 'single' ? modeRef.current : 'grand-prix';
            const room = createInitialLiveRoom(
              syncClient.getRoomCode(),
              syncClient.getLocalPeerId(),
              c.players[0]?.name || 'Hôte',
              {
                mode: defaultMode,
                battleVariant: c.battleVariant,
                selectedCupId: c.selectedCupId,
                circuitId: c.selectedCircuitId,
                engineClass: c.engineClass,
                lapsCount: c.lapsCount,
              }
            );
            liveRoomRef.current = room;
            setLiveRoom(room);
            setShowMultiDevice(false);
          }}
          onJoinStarted={() => {
            // Stay ready to transition straight to LiveLobbyScreen on first live:state packet!
          }}
          onOpenLiveLobby={() => {
            setShowMultiDevice(false);
          }}
          onOpenGarage={() => {
            setShowMultiDevice(false);
            const seat =
              careerRef.current.multiDevice.devices[careerRef.current.multiDevice.myDeviceIndex] ??
              careerRef.current.multiDevice.devices[0];
            if (seat && seat.playerSlots.length >= 2) {
              setShowPreRaceSelect(true);
            } else {
              setShowGarage(true);
            }
          }}
          onClose={() => setShowMultiDevice(false)}
        />
      )}

      {showGarage && (
        <GarageModal
          career={career}
          onClose={() => setShowGarage(false)}
          onSelectKart={(slotIdx, kartId) => updatePlayer(slotIdx, { kartId }, true)}
          onSelectCharacter={(slotIdx, characterId) => updatePlayer(slotIdx, { characterId }, true)}
          onRename={(slotIdx, name) => updatePlayer(slotIdx, { name }, false)}
          onUnlockKart={(kartId) => setCareer((p) => unlockKart(p, kartId))}
          onSplitOrientation={(o: SplitOrientation) => setCareer((p) => ({ ...p, splitOrientation: o }))}
          onToggleAutoThrottle={toggleAutoThrottle}
        />
      )}

      {showRecords && <RecordsModal career={career} onClose={() => setShowRecords(false)} />}

      {showPreRaceSelect && (
        <PreRaceSelectModal
          career={career}
          launchLabel={
            mode === 'grand-prix'
              ? `Lancer ${getCupById(career.selectedCupId).name}`
              : mode === 'battle'
              ? 'Lancer la Bataille'
              : mode === 'time-trial'
              ? 'Lancer le Chrono'
              : 'Lancer la course !'
          }
          localSlots={mySeat?.playerSlots ?? [0]}
          splitOrientation={career.splitOrientation}
          onSplitOrientation={(o: SplitOrientation) => setCareer((p) => ({ ...p, splitOrientation: o }))}
          onSelectCharacter={(slotIdx, characterId) => updatePlayer(slotIdx, { characterId }, true)}
          onSelectKart={(slotIdx, kartId) => updatePlayer(slotIdx, { kartId }, true)}
          onRename={(slotIdx, name) => updatePlayer(slotIdx, { name }, false)}
          onUnlockKart={(kartId) => setCareer((p) => unlockKart(p, kartId))}
          onCancel={() => {
            if (liveRoom) {
              handleLeaveLiveRoom();
            } else {
              setShowPreRaceSelect(false);
            }
          }}
          onConfirmLaunch={() => {
            setShowPreRaceSelect(false);
            startRaceFlow();
          }}
          liveRoom={liveRoom && liveRoom.phase === 'player-select' ? liveRoom : null}
          onLivePlayerReady={handleLivePlayerReady}
        />
      )}
    </div>
  );
}
