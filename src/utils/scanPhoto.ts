// Fotos für den Kartenscanner unter Windows vorbereiten.
//
// Die Texterkennung dort liest nur JPEG und PNG und kennt die gespeicherte
// Drehung eines Handyfotos nicht. Das Fenster kann beides: Es zeichnet das
// Foto aufrecht neu. Auf dem Mac erledigt das Apples Bibliothek selbst.

import { fitWithin } from './imageStorage';

// Mehr Pixel bringen beim Lesen nichts (siehe WINDOWS_MAX_EDGE in public/cardOcr.js).
const MAX_EDGE = 3000;

const HEIC_HINT =
  'HEIC-Fotos kann Windows nicht lesen. Speichere das Foto als JPEG, oder stelle auf dem iPhone unter „Einstellungen“ → „Kamera“ → „Formate“ auf „Maximale Kompatibilität“.';

const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Bild nicht lesbar'));
    img.src = url;
  });

/** Foto (Data-URL) aufrecht und als JPEG; wirft mit einer verständlichen Meldung, wenn es sich nicht öffnen lässt. */
export const toReadablePhoto = async (dataUrl: string): Promise<string> => {
  if (/^data:image\/hei[cf]/i.test(dataUrl)) throw new Error(HEIC_HINT);
  let img: HTMLImageElement;
  try {
    img = await loadImage(dataUrl);
  } catch {
    throw new Error('Dieses Foto lässt sich nicht öffnen. Bitte ein JPEG oder PNG verwenden.');
  }
  const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight, MAX_EDGE);
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Das Foto konnte nicht umgewandelt werden.');
  // JPEG kennt keine Transparenz: weißer Grund statt schwarzem.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.95);
};
