import React from 'react';
import { createPortal } from 'react-dom';
import { isMobileApp } from '../../utils/platform';

/**
 * Hülle für alles, was den ganzen Bildschirm abdeckt (Dialoge, Bildansicht).
 *
 * Auf dem iPhone scrollt nur der Inhaltsbereich, und Apples Web-Ansicht
 * schneidet `position: fixed` dort an dessen Rand ab: Das Schließen-Kreuz
 * verschwindet hinter der Kopfzeile, die Leiste unten reagiert nicht mehr.
 * Deshalb hängen Dialoge dort direkt am Dokument. Am Desktop ändert sich nichts.
 */
const Overlay: React.FC<{ children: React.ReactNode }> = ({ children }) =>
  isMobileApp() ? createPortal(<div className="cdx-overlay">{children}</div>, document.body) : <>{children}</>;

export default Overlay;
