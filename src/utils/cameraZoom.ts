// Digitaler Zoom des Kartenscanners: nutzt nur die Mitte des Kamerabilds, in
// voller Auflösung. Den optischen Zoom des iPhones gibt Apple für Mac-Apps
// nicht frei (AVCaptureDevice.videoZoomFactor fehlt unter macOS).

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;
export const ZOOM_STEP = 0.1;

/** Gespeicherten oder eingestellten Wert auf den erlaubten Bereich bringen. */
export const coerceZoom = (value: unknown): number => {
  const n = typeof value === 'string' && value.trim() === '' ? NaN : Number(value ?? NaN);
  if (!Number.isFinite(n)) return MIN_ZOOM;
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, n)) * 10) / 10;
};

export interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Mittiger Ausschnitt eines Bilds bei diesem Zoom, in ganzen Pixeln. */
export const zoomCrop = (width: number, height: number, zoom: number): Crop => {
  const w = Math.round(width / zoom);
  const h = Math.round(height / zoom);
  return { x: Math.floor((width - w) / 2), y: Math.floor((height - h) / 2), width: w, height: h };
};

export const formatZoom = (zoom: number): string => `${zoom.toFixed(1).replace('.', ',')}×`;
