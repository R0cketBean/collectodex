import { Capacitor } from '@capacitor/core';

/** Läuft die Oberfläche in der iPhone-App? Sonst Desktop-App oder Browser. */
export const isMobileApp = (): boolean => Capacitor.isNativePlatform();

const system = (): string => (typeof navigator === 'undefined' ? '' : navigator.platform || navigator.userAgent);

/** Läuft die Oberfläche auf einem Mac? */
export const isMac = (): boolean => /Mac/.test(system());

/** Läuft die Oberfläche unter Windows? */
export const isWindows = (): boolean => /^Win|Windows/.test(system());
