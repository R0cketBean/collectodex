import { describe, expect, it } from 'vitest';
import { coerceZoom, formatZoom, zoomCrop } from './cameraZoom';

describe('zoomCrop', () => {
  it('lässt das Bild ohne Zoom unverändert', () => {
    expect(zoomCrop(3840, 2160, 1)).toEqual({ x: 0, y: 0, width: 3840, height: 2160 });
  });

  it('nimmt die Mitte, quer wie hochkant', () => {
    expect(zoomCrop(3840, 2160, 2)).toEqual({ x: 960, y: 540, width: 1920, height: 1080 });
    expect(zoomCrop(2160, 3840, 2)).toEqual({ x: 540, y: 960, width: 1080, height: 1920 });
  });

  it('bleibt bei jedem Schritt innerhalb des Bilds', () => {
    for (let z = 10; z <= 30; z++) {
      const c = zoomCrop(1921, 1079, z / 10);
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.x + c.width).toBeLessThanOrEqual(1921);
      expect(c.y + c.height).toBeLessThanOrEqual(1079);
    }
  });
});

describe('coerceZoom', () => {
  it('begrenzt auf 1 bis 3 und fängt Unbrauchbares ab', () => {
    expect(['1.7', '0.2', '9', null, '', 'x', undefined].map(coerceZoom)).toEqual([1.7, 1, 3, 1, 1, 1, 1]);
    expect(coerceZoom(1.2000000000000002)).toBe(1.2);
  });

  it('zeigt den Wert mit Komma', () => {
    expect(formatZoom(1.5)).toBe('1,5×');
  });
});
