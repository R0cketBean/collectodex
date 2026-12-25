/// <reference types="vite/client" />

// pdf.js liefert für das Worker-Modul keine Typen; es wird nur geladen, nicht aufgerufen.
declare module 'pdfjs-dist/build/pdf.worker.mjs';

/** Version aus package.json, beim Bauen eingesetzt (vite.config.ts). */
declare const __APP_VERSION__: string;
/** Zeitpunkt des Builds (ISO), unterscheidet Teststände mit gleicher Version. */
declare const __BUILD_TIME__: string;
