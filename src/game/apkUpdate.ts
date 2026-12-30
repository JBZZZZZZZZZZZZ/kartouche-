export interface ApkUpdateInfo {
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

export function triggerApkInstall(): void {
  window.KartoucheUpdater?.installUpdate();
}
