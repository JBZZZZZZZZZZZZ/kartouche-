/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { ENGINE_CLASSES, getCircuitById, getCupById } from './game/catalog';
import { KartEngine } from './game/KartEngine';
import { LocalSyncClient } from './game/localSync';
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
import { OfflineIndicator } from './components/OfflineIndicator';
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
  const [contextLost, setContextLost] = useState(false);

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
    return () => {
      void syncClient.disconnect();
      syncClient.dispose();
    };
  }, [syncClient]);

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
    engine.startRace(targetCircuit, m, c.engineClass, laps, c, c.battleVariant);
    setScreen('playing');

    const syncSnap = syncClient.getSnapshot();
    if (syncSnap.connected && syncSnap.role === 'host') {
      syncClient.send({
        type: 'race:start',
        roomCode: syncClient.getRoomCode(),
        senderId: syncClient.getLocalPeerId(),
        seq: syncClient.nextSeq(),
        circuitId: targetCircuit,
        mode: m,
        battleVariant: m === 'battle' ? c.battleVariant : undefined,
        engineClass: c.engineClass,
        lapsCount: laps,
        startAtEpochMs: Date.now() + 200,
      });
    }
  }, [syncClient]);

  useEffect(() => {
    const unsub = syncClient.onPacket((pkt) => {
      if (pkt.type !== 'race:start') return;
      const engine = engineRef.current;
      if (!engine) return;
      const nextCareer: CareerSave = {
        ...careerRef.current,
        selectedCircuitId: pkt.circuitId,
        engineClass: pkt.engineClass,
        lapsCount: pkt.lapsCount,
        battleVariant: pkt.battleVariant ?? careerRef.current.battleVariant,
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
  }, [syncClient]);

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
      const syncSnap = syncClient.getSnapshot();
      if (syncSnap.connected && syncSnap.role === 'host') {
        syncClient.send({
          type: 'race:start',
          roomCode: syncClient.getRoomCode(),
          senderId: syncClient.getLocalPeerId(),
          seq: syncClient.nextSeq(),
          circuitId: nextCircuitId,
          mode: 'grand-prix',
          engineClass: c.engineClass,
          lapsCount: 3,
          startAtEpochMs: Date.now() + 200,
        });
      }
    } else {
      startRaceFlow(modeRef.current, activeCircuitIdRef.current, true);
    }
  }, [startRaceFlow, summary, syncClient]);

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
    (localIdx: number, ctrl: 'left' | 'right' | 'throttle' | 'brake' | 'drift' | 'item', active: boolean) => {
      engineRef.current?.setTouchControl(localIdx, ctrl, active);
    },
    []
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if (
        screenRef.current === 'title' &&
        !showGarage &&
        !showMultiDevice &&
        !showRecords &&
        (k === 'enter' || k === ' ')
      ) {
        e.preventDefault();
        startRaceFlow();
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
  }, [cycleCamera, showGarage, showMultiDevice, showRecords, startRaceFlow, toggleAudio, togglePause]);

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
      if (refresh3D) {
        engineRef.current?.loadCircuit(next.selectedCircuitId, 'title', next, { mode });
      }
      return next;
    });
  };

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
          onStart={() => startRaceFlow()}
          onOpenGarage={() => setShowGarage(true)}
          onOpenMultiDevice={() => setShowMultiDevice(true)}
          onOpenRecords={() => setShowRecords(true)}
          onToggleAudio={toggleAudio}
          onToggleAutoThrottle={toggleAutoThrottle}
          onToggleSmartSteering={toggleSmartSteering}
          onRenamePlayer={(name) => updatePlayer(0, { name }, false)}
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
            setShowGarage(true);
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
          onSelectPaint={(slotIdx, paintId) => updatePlayer(slotIdx, { paintId }, true)}
          onRename={(slotIdx, name) => updatePlayer(slotIdx, { name }, false)}
          onUnlockKart={(kartId) => setCareer((p) => unlockKart(p, kartId))}
          onSplitOrientation={(o: SplitOrientation) => setCareer((p) => ({ ...p, splitOrientation: o }))}
          onToggleAutoThrottle={toggleAutoThrottle}
        />
      )}

      {showRecords && <RecordsModal career={career} onClose={() => setShowRecords(false)} />}

      <OfflineIndicator />
    </div>
  );
}
