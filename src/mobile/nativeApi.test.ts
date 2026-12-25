import { describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../services/StorageService';
import { createNativeApi, type NativeBridge } from './nativeApi';

const bridgeWith = (files: Record<string, string> = {}) => {
  const bridge = {
    storeGet: vi.fn(async ({ key }: { key: string }) => ({ json: files[key] ?? null })),
    storeSet: vi.fn(async ({ key, json }: { key: string; json: string }) => {
      files[key] = json;
    }),
    openURL: vi.fn(async () => ({ opened: true })),
    recognizeCard: vi.fn(async () => ({ width: 1, height: 1, cardDetected: true, lines: [] })),
  };
  return { bridge, api: createNativeApi(bridge as unknown as NativeBridge) };
};

describe('iPhone-Anbindung', () => {
  it('speichert und liest dieselben Daten, Fehlendes ist null', async () => {
    const { api } = bridgeWith();
    const items = [{ id: 'a', values: { name: 'Glurak „ß“ 🔥' } }];
    expect(await api.storeGet(STORAGE_KEYS.ITEMS)).toBeNull();
    await api.storeSet(STORAGE_KEYS.ITEMS, items);
    expect(await api.storeGet(STORAGE_KEYS.ITEMS)).toEqual(items);
  });

  it('kennt nur die Schlüssel der App', async () => {
    const { api, bridge } = bridgeWith();
    await expect(api.storeGet('fremd')).rejects.toThrow('Unbekannter Schlüssel');
    await expect(api.storeSet('../x', 1)).rejects.toThrow('Unbekannter Schlüssel');
    expect(bridge.storeSet).not.toHaveBeenCalled();
  });

  it('alle Schlüssel passen zur Prüfung in LocalStore.swift', () => {
    for (const key of Object.values(STORAGE_KEYS)) expect(key).toMatch(/^[a-z_]{1,64}$/);
  });

  it('gibt die Kartensprache an die Texterkennung weiter', async () => {
    const { api, bridge } = bridgeWith();
    await api.recognizeCard!('data:image/jpeg;base64,AA', 'ja');
    expect(bridge.recognizeCard).toHaveBeenCalledWith({ dataUrl: 'data:image/jpeg;base64,AA', lang: 'ja' });
  });
});
