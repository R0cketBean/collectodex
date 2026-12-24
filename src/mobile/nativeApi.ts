import { registerPlugin } from '@capacitor/core';
import { STORAGE_KEYS } from '../services/StorageService';
import type { ElectronAPI, OcrResult } from '../types/electron';
import type { CatalogLang } from '../types/models';

// iPhone-Umsetzung der Schnittstelle, über die die Oberfläche sonst mit
// Electron spricht (window.electronAPI). So bleiben Seiten und Hooks auf
// beiden Geräten dieselben. Gegenstück: ios/App/App/NativePlugin.swift.

export interface NativeBridge {
  storeGet(options: { key: string }): Promise<{ json: string | null }>;
  storeSet(options: { key: string; json: string }): Promise<void>;
  saveImage(options: { dataUrl: string }): Promise<{ ref: string | null }>;
  readImage(options: { ref: string }): Promise<{ dataUrl: string | null }>;
  saveThumbnail(options: { ref: string; dataUrl: string }): Promise<{ ref: string | null }>;
  openURL(options: { url: string }): Promise<{ opened: boolean }>;
  warmUpScanner(): Promise<void>;
  recognizeCard(options: { dataUrl: string; lang?: CatalogLang }): Promise<OcrResult>;
}

const KEYS = new Set<string>(Object.values(STORAGE_KEYS));
const checkKey = (key: string) => {
  if (!KEYS.has(key)) throw new Error(`Unbekannter Schlüssel: ${key}`);
};
const never = () => () => undefined;

export const createNativeApi = (bridge: NativeBridge): ElectronAPI => ({
  storeGet: async (key) => {
    checkKey(key);
    const { json } = await bridge.storeGet({ key });
    return json === null ? null : JSON.parse(json);
  },
  storeSet: async (key, data) => {
    checkKey(key);
    await bridge.storeSet({ key, json: JSON.stringify(data ?? null) });
    return true;
  },
  openExternalURL: async (url) => (await bridge.openURL({ url })).opened,

  saveImage: async (dataUrl) => (await bridge.saveImage({ dataUrl })).ref,
  readImage: async (ref) => (await bridge.readImage({ ref })).dataUrl,
  saveThumbnail: async (ref, dataUrl) => (await bridge.saveThumbnail({ ref, dataUrl })).ref,

  isScannerAvailable: async () => true,
  warmUpScanner: async () => {
    await bridge.warmUpScanner();
    return true;
  },
  recognizeCard: (dataUrl, lang) => bridge.recognizeCard({ dataUrl, lang }),

  // Updates kommen über TestFlight bzw. den App Store.
  onUpdateAvailable: never,
  onUpdateProgress: never,
  onUpdateDownloaded: never,
  onUpdateError: never,
  onUpdateNone: never,
  downloadUpdate: async () => false,
  installUpdate: async () => false,
  checkForUpdates: async () => ({ supported: false }),
  getAppVersion: async () => __APP_VERSION__,

  // Automatische Sicherungen in einen Ordner gibt es nur am Mac/PC.
  chooseBackupFolder: async () => null,
  writeBackup: async () => ({ ok: false, error: 'Auf dem iPhone nicht verfügbar.' }),
  openBackupFolder: async () => false,
});

export const connectNative = () => {
  window.electronAPI = createNativeApi(registerPlugin<NativeBridge>('CollectODexNative'));
  // Schaltet die Handy-Grundeinstellungen in index.css ein.
  document.documentElement.classList.add('cdx-mobile');
};
