export interface ApkUpdateInfo {
  versionCode: number;
  versionName: string;
}

export type ApkUpdateStatus =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'ready'
  | 'up-to-date'
  | 'no-wifi'
  | 'no-network'
  | 'signature-mismatch'
  | 'error';

export interface ApkUpdateState {
  status: ApkUpdateStatus;
  message: string;
  versionCode: number;
  versionName: string;
}

interface KartoucheUpdaterBridge {
  checkNow: () => void;
  installUpdate: () => void;
  getVersion: () => string;
  hasPendingUpdate: () => boolean;
  isWifiConnected: () => boolean;
}

declare global {
  interface Window {
    KartoucheUpdater?: KartoucheUpdaterBridge;
    _KartoucheUpdaterRaw?: KartoucheUpdaterBridge;
  }
}

function getApkUpdaterBridge(): KartoucheUpdaterBridge | null {
  if (typeof window === 'undefined') return null;
  if (window.KartoucheUpdater) return window.KartoucheUpdater;
  if (window._KartoucheUpdaterRaw) return window._KartoucheUpdaterRaw;
  return null;
}

export function isNativeApkEnvironment(): boolean {
  return getApkUpdaterBridge() !== null;
}

export function getInstalledApkVersion(): string | null {
  const bridge = getApkUpdaterBridge();
  if (!bridge) return null;
  try {
    const v = String(bridge.getVersion() || '').trim();
    return v || null;
  } catch {
    return null;
  }
}

export function hasPendingApkUpdate(): boolean {
  const bridge = getApkUpdaterBridge();
  if (!bridge) return false;
  try {
    return Boolean(bridge.hasPendingUpdate());
  } catch {
    return false;
  }
}

export function checkApkUpdateNow(): boolean {
  const bridge = getApkUpdaterBridge();
  if (!bridge) return false;
  try {
    bridge.checkNow();
    return true;
  } catch {
    return false;
  }
}

export function listenForApkUpdate(onReady: (info: ApkUpdateInfo) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<ApkUpdateInfo>).detail;
    if (detail && detail.versionCode > 0) {
      onReady({
        versionCode: detail.versionCode,
        versionName: detail.versionName || `1.0.${detail.versionCode}`,
      });
    }
  };
  window.addEventListener('kartouche:apk-update-ready', handler);
  return () => window.removeEventListener('kartouche:apk-update-ready', handler);
}

export function listenForApkUpdateStatus(onStatus: (state: ApkUpdateState) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<Partial<ApkUpdateState>>).detail;
    if (!detail || !detail.status) return;
    onStatus({
      status: detail.status,
      message: detail.message || '',
      versionCode: detail.versionCode || 0,
      versionName: detail.versionName || '',
    });
  };
  window.addEventListener('kartouche:apk-update-status', handler);
  return () => window.removeEventListener('kartouche:apk-update-status', handler);
}

export function triggerApkInstall(): void {
  const bridge = getApkUpdaterBridge();
  bridge?.installUpdate();
}
