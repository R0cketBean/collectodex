import { Capacitor } from '@capacitor/core';

/** Läuft die Oberfläche in der iPhone-App? Sonst Desktop-App oder Browser. */
export const isMobileApp = (): boolean => Capacitor.isNativePlatform();
