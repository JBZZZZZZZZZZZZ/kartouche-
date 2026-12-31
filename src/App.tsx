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
import { LocalSyncClient, type LocalSyncSnapshot } from './game/localSync';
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
import { MultiDeviceModal } from './components/MultiDeviceModal';
import { PreRaceSelectModal } from './components/PreRaceSelectModal';
import { RecordsModal } from './components/RecordsModal';
import { PauseModal, ResultsModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';

const CAMERA_CYCLE: CameraMode[] = ['dynamic', 'close', 'high'];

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
  const peerDeviceMapRef = useRef<Record<string, number>>({});
  const applyingRemoteLobbyRef = useRef(false);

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
          message: 'Version navigateur : la MÀJ auto Wi-Fi est active sur l’APK Android.',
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
              message: 'Aucune réponse. Vérifiez votre Wi-Fi ou GitHub Releases.',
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

    setSummary({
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
    });
    setScreen('gameover');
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
      void syncClient.disconnect();
      syncClient.dispose();
    };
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

  // Host automatically pushes lobby settings whenever they change on the title screen
  useEffect(() => {
    if (screen !== 'title' || applyingRemoteLobbyRef.current) return;
    if (!syncSnap.connected || syncSnap.role !== 'host') return;
    broadcastLobbyConfig(career, mode, false);
  }, [
    broadcastLobbyConfig,
    career,
    mode,
    screen,
    syncSnap.connected,
    syncSnap.peers.length,
    syncSnap.role,
  ]);

  const startRaceFlow = useCallback((overrideMode?: GameMode, overrideCircuit?: string, resetGp = true) => {
    const engine = engineRef.current;
    if (!engine) return;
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

    engine.startRace(targetCircuit, m, launchCareer.engineClass, laps, launchCareer, launchCareer.battleVariant);
    setScreen('playing');

    if (syncSnapNow.connected && syncSnapNow.role === 'host') {
      const raceId = `${syncClient.getLocalPeerId()}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      syncClient.sendReliable(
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
          startAtEpochMs: Date.now() + 250,
          multiDevice: launchCareer.multiDevice,
          players: launchCareer.players,
          peerDeviceMap,
        },
        3,
        180
      );
    }
  }, [buildPeerDeviceMap, syncClient]);

  useEffect(() => {
    const unsub = syncClient.onPacket((pkt) => {
      const snap = syncClient.getSnapshot();

      // Host: when a new guest sends peer:hello, assign unique device slot, apply guest name & push lobby config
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

      // Guest: keep lobby settings, device numbering, and player profiles synced with host (preserving own edited pseudo!)
      if (pkt.type === 'lobby:config' && snap.role === 'guest') {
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

      if (pkt.type !== 'race:start') return;
      const engine = engineRef.current;
      if (!engine) return;
      const myId = syncClient.getLocalPeerId();
      const baseMd = pkt.multiDevice ?? careerRef.current.multiDevice;
      const assignedIdx = pkt.peerDeviceMap?.[myId];
      const nextMd: MultiDeviceConfig = {
        ...baseMd,
        myDeviceIndex:
          assignedIdx !== undefined
            ? Math.max(0, Math.min(baseMd.devices.length - 1, assignedIdx))
            : Math.max(0, Math.min(baseMd.devices.length - 1, careerRef.current.multiDevice.myDeviceIndex)),
      };
      const nextCareer: CareerSave = {
        ...careerRef.current,
        selectedCupId: pkt.selectedCupId ?? careerRef.current.selectedCupId,
        selectedCircuitId: pkt.circuitId,
        engineClass: pkt.engineClass,
        lapsCount: pkt.lapsCount,
        battleVariant: pkt.battleVariant ?? careerRef.current.battleVariant,
        multiDevice: nextMd,
        players: pkt.players && pkt.players.length > 0 ? pkt.players : careerRef.current.players,
      };
      careerRef.current = nextCareer;
      setCareer(nextCareer);
      setMode(pkt.mode);
      activeCircuitIdRef.current = pkt.circuitId;
      setSummary(null);
      setShowGarage(false);
      setShowMultiDevice(false);
      setShowRecords(false);
      engine.startRace(
        pkt.circuitId,
        pkt.mode,
        pkt.engineClass,
        pkt.lapsCount,
        nextCareer,
        pkt.battleVariant
      );
      setScreen('playing');
    });
    return () => {
      unsub();
    };
  }, [broadcastLobbyConfig, buildPeerDeviceMap, syncClient]);

  const handleNextAfterResults = useCallback(() => {
    const c = careerRef.current;
    if (modeRef.current === 'grand-prix' && summary && !summary.cupComplete) {
      const cup = getCupById(c.selectedCupId);
      const nextIdx = gpIndexRef.current + 1;
      const nextCircuitId = cup.circuitIds[nextIdx];
      setGpIndex(nextIdx);
      activeCircuitIdRef.current = nextCircuitId;
      setSummary(null);
      engineRef.current?.startRace(nextCircuitId, 'grand-prix', c.engineClass, 3, c);
      setScreen('playing');
      const syncSnapNow = syncClient.getSnapshot();
      if (syncSnapNow.connected && syncSnapNow.role === 'host') {
        syncClient.sendReliable(
          {
            type: 'race:start',
            roomCode: syncClient.getRoomCode(),
            senderId: syncClient.getLocalPeerId(),
            seq: syncClient.nextSeq(),
            raceId: `${syncClient.getLocalPeerId()}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            circuitId: nextCircuitId,
            selectedCupId: c.selectedCupId,
            mode: 'grand-prix',
            engineClass: c.engineClass,
            lapsCount: 3,
            startAtEpochMs: Date.now() + 250,
            multiDevice: c.multiDevice,
            players: c.players,
            peerDeviceMap: buildPeerDeviceMap(c.multiDevice.myDeviceIndex),
          },
          3,
          180
        );
      }
    } else {
      startRaceFlow(modeRef.current, activeCircuitIdRef.current, true);
    }
  }, [buildPeerDeviceMap, startRaceFlow, summary, syncClient]);

  const handleQuitToTitle = useCallback(() => {
    const c = careerRef.current;
    setSummary(null);
    setScreen('title');
    engineRef.current?.loadCircuit(c.selectedCircuitId, 'title', c, { mode: modeRef.current });
  }, []);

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
      if (refresh3D) {
        engineRef.current?.loadCircuit(next.selectedCircuitId, 'title', next, { mode });
      }
      return next;
    });
  };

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

      {screen === 'gameover' && summary && (
        <ResultsModal
          summary={summary}
          onNext={handleNextAfterResults}
          onRestart={() => startRaceFlow(mode, activeCircuitIdRef.current, false)}
          onQuit={handleQuitToTitle}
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
          onCancel={() => setShowPreRaceSelect(false)}
          onConfirmLaunch={() => {
            setShowPreRaceSelect(false);
            startRaceFlow();
          }}
        />
      )}
    </div>
  );
}
