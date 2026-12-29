import { ACHIEVEMENTS, DEFAULT_PLAYERS, KART_CHASSIS } from './catalog';
import { createDefaultMultiDeviceConfig } from './trackMath';
import type { CareerSave, CupId, MedalTier } from './types';

const STORAGE_KEY = 'kartouche_career_v2';
const JOYSTICK_MIGRATION_KEY = 'kartouche_joy_v1';

export const MEDAL_ORDER: Record<MedalTier, number> = {
  none: 0,
  bronze: 1,
  silver: 2,
  gold: 3,
  platinum: 4,
};

export function createDefaultCareer(): CareerSave {
  return {
    totalCoins: 60,
    unlockedKartIds: ['falcon', 'viper-moto', 'dune-buggy'],
    totalRaces: 0,
    totalWins: 0,
    totalUltraDrifts: 0,
    totalCoinsCollected: 0,
    bestTimesByCircuit: {},
    bestLapsByCircuit: {},
    medalsByCircuit: {},
    cupTrophies: {},
    unlockedAchievements: [],
    ghostsByCircuit: {},
    players: DEFAULT_PLAYERS.map((p) => ({ ...p })),
    multiDevice: createDefaultMultiDeviceConfig(1, 1),
    autoThrottle: false,
    smartSteering: false,
    engineClass: '150cc',
    battleVariant: 'balloon',
    lapsCount: 3,
    splitOrientation: 'face-to-face',
    audioEnabled: true,
    cameraMode: 'dynamic',
    selectedCircuitId: 'canyon',
    selectedCupId: 'soleil',
  };
}

export function loadCareer(): CareerSave {
  if (typeof window === 'undefined') return createDefaultCareer();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultCareer();
    const parsed = JSON.parse(raw) as Partial<CareerSave>;
    const defaults = createDefaultCareer();
    const mergedPlayers = defaults.players.map((dp, i) => ({
      ...dp,
      ...(Array.isArray(parsed.players) && parsed.players[i] ? parsed.players[i] : {}),
    }));
    const md = parsed.multiDevice
      ? {
          ...defaults.multiDevice,
          ...parsed.multiDevice,
          devices:
            Array.isArray(parsed.multiDevice.devices) && parsed.multiDevice.devices.length > 0
              ? parsed.multiDevice.devices
              : defaults.multiDevice.devices,
        }
      : defaults.multiDevice;

    let autoThrottle = parsed.autoThrottle ?? defaults.autoThrottle;
    if (!window.localStorage.getItem(JOYSTICK_MIGRATION_KEY)) {
      autoThrottle = false;
      window.localStorage.setItem(JOYSTICK_MIGRATION_KEY, '1');
    }

    return {
      ...defaults,
      ...parsed,
      autoThrottle,
      players: mergedPlayers,
      multiDevice: md,
      unlockedKartIds: Array.isArray(parsed.unlockedKartIds)
        ? Array.from(new Set(['falcon', 'viper-moto', 'dune-buggy', ...parsed.unlockedKartIds]))
        : defaults.unlockedKartIds,
      bestTimesByCircuit: parsed.bestTimesByCircuit ?? {},
      bestLapsByCircuit: parsed.bestLapsByCircuit ?? {},
      medalsByCircuit: parsed.medalsByCircuit ?? {},
      cupTrophies: parsed.cupTrophies ?? {},
      unlockedAchievements: Array.isArray(parsed.unlockedAchievements) ? parsed.unlockedAchievements : [],
      ghostsByCircuit: parsed.ghostsByCircuit ?? {},
    };
  } catch {
    return createDefaultCareer();
  }
}

export function saveCareer(career: CareerSave): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(career));
  } catch {
    // Ignore storage quota errors
  }
}

export function countTotalTrophies(career: CareerSave): number {
  return Object.values(career.cupTrophies).reduce((sum, list) => sum + list.length, 0);
}

export function canUnlockKart(career: CareerSave, kartId: string): boolean {
  if (career.unlockedKartIds.includes(kartId)) return false;
  const def = KART_CHASSIS.find((k) => k.id === kartId);
  if (!def) return false;
  if (def.unlockTrophies && countTotalTrophies(career) >= def.unlockTrophies) return true;
  return career.totalCoins >= def.unlockCostCoins;
}

export function unlockKart(career: CareerSave, kartId: string): CareerSave {
  if (!canUnlockKart(career, kartId)) return career;
  const def = KART_CHASSIS.find((k) => k.id === kartId)!;
  const freeViaTrophies = def.unlockTrophies !== undefined && countTotalTrophies(career) >= def.unlockTrophies;
  return {
    ...career,
    totalCoins: freeViaTrophies ? career.totalCoins : Math.max(0, career.totalCoins - def.unlockCostCoins),
    unlockedKartIds: [...career.unlockedKartIds, kartId],
  };
}

export function evaluateNewAchievements(
  career: CareerSave,
  extraContext: {
    wonRace: boolean;
    won200cc: boolean;
    wonCupId?: CupId;
    gotGoldOrBetter: boolean;
    didUltraDriftInRace: boolean;
  }
): { updated: CareerSave; unlockedIds: string[] } {
  const existing = new Set(career.unlockedAchievements);
  const newlyUnlocked: string[] = [];
  let bonusCoins = 0;

  const grant = (id: string) => {
    if (!existing.has(id)) {
      existing.add(id);
      newlyUnlocked.push(id);
      const def = ACHIEVEMENTS.find((a) => a.id === id);
      if (def) bonusCoins += def.rewardCoins;
    }
  };

  if (extraContext.wonRace) grant('first-win');
  if (extraContext.didUltraDriftInRace || career.totalUltraDrifts >= 1) grant('ultra-drift');
  if (career.totalUltraDrifts >= 10) grant('drift-10');
  if (career.totalCoinsCollected >= 50) grant('coin-50');
  if (extraContext.wonCupId === 'soleil') grant('cup-soleil');
  if (extraContext.wonCupId === 'apex') grant('cup-apex');
  if (extraContext.wonCupId === 'saisons') grant('cup-saisons');
  if (extraContext.wonCupId === 'mirage') grant('cup-mirage');
  if (extraContext.gotGoldOrBetter) grant('gold-medal');
  if (extraContext.won200cc) grant('speed-200');

  return {
    updated: {
      ...career,
      totalCoins: career.totalCoins + bonusCoins,
      unlockedAchievements: Array.from(existing),
    },
    unlockedIds: newlyUnlocked,
  };
}
