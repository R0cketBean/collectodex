// OpenCV (WebAssembly) laden, dazu zwei kleine Helfer.

/** Liefert das fertig geladene OpenCV. */
const loadOpenCv = async () => {
  const mod = require('@techstark/opencv-js');
  // Das Modul ist selbst „thenable“ und löst sich mit sich selbst auf: Ein
  // await darauf liefe endlos. Deshalb nur auf das Signal warten.
  await new Promise((ready) => {
    if (mod.Mat) ready();
    else if (typeof mod.then === 'function') mod.then(() => ready());
    else mod.onRuntimeInitialized = () => ready();
  });
  delete mod.then;
  // Hüllen, damit das Modul nicht doch noch als Promise behandelt wird.
  return { cv: mod };
};

/** Entzerrt das Viereck `q` (oben links, oben rechts, unten rechts, unten links) auf w × h. */
const warp = (cv, src, q, w, h, flags) => {
  const from = cv.matFromArray(4, 1, cv.CV_32FC2, q.flat());
  const to = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, w, 0, w, h, 0, h]);
  const transform = cv.getPerspectiveTransform(from, to);
  const out = new cv.Mat();
  cv.warpPerspective(src, out, transform, new cv.Size(w, h), flags ?? cv.INTER_LINEAR, cv.BORDER_REPLICATE);
  for (const m of [from, to, transform]) m.delete();
  return out;
};

/** OpenCV wirft C++-Fehler als nackte Zahl; daraus einen lesbaren Text machen. */
const describeError = (cv, error) => {
  if (typeof error === 'number') {
    try {
      return String(cv.exceptionFromPtr(error).msg).slice(0, 300);
    } catch {
      return `OpenCV-Fehler ${error}`;
    }
  }
  return String(error?.message ?? error).slice(0, 300);
};

module.exports = { loadOpenCv, warp, describeError };
