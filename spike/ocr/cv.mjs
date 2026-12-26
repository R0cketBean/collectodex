import { createRequire } from 'node:module';
const mod = createRequire(import.meta.url)('@techstark/opencv-js');
// Das Modul ist selbst „thenable“ und löst sich mit sich selbst auf: await darauf liefe endlos.
await new Promise((ready) => { if (mod.Mat) ready(); else if (typeof mod.then === 'function') mod.then(() => ready()); else mod.onRuntimeInitialized = () => ready(); });
delete mod.then;
export const cv = mod;
export const M = (type, r, c, d) => cv.matFromArray(r, c, type, d);
/** Viereck (tl,tr,br,bl) entzerren. */
export function warp(src, q, w, h, flags = cv.INTER_LINEAR) {
  const a = M(cv.CV_32FC2, 4, 1, q.flat()), b = M(cv.CV_32FC2, 4, 1, [0, 0, w, 0, w, h, 0, h]);
  const t = cv.getPerspectiveTransform(a, b), out = new cv.Mat();
  cv.warpPerspective(src, out, t, new cv.Size(w, h), flags, cv.BORDER_REPLICATE); a.delete(); b.delete(); t.delete(); return out;
}
// OpenCV fängt Ausnahmen selbst ab und druckt dabei sein ganzes Skript; hier kurz und lesbar.
for (const ev of ['uncaughtException', 'unhandledRejection']) { process.removeAllListeners(ev); process.on(ev, (e) => { console.error('FEHLER', typeof e === 'number' ? cv.exceptionFromPtr?.(e)?.msg ?? e : String(e?.stack ?? e).split('\n').map((l) => l.slice(0, 200)).slice(-8).join('\n')); process.exit(1); }); }
