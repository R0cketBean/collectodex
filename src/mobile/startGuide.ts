// Einstieg am iPhone: eine Frage beim ersten Start, danach drei Schritte, die
// sich selbst abhaken, und ein Hinweis vor dem ersten Scan. Am Mac/PC gibt es
// eigene Schritte (utils/onboarding.ts), weil dort anderes möglich ist.

const STORAGE_KEY = 'collectodex-iphone-einstieg';

export interface FirstStepsState {
  /** Antwort auf „Hast du schon eine Sammlung am Mac oder PC?“. */
  start: 'elsewhere' | 'new' | null;
  /** Karte „Erste Schritte“ ausgeblendet. */
  dismissed: boolean;
  /** Hinweis vor dem ersten Scan gelesen. */
  scannerSeen: boolean;
}

export const readFirstSteps = (): FirstStepsState => {
  let raw: Partial<FirstStepsState> | null = null;
  try {
    raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<FirstStepsState> | null;
  } catch {
    // Unlesbar: wie beim ersten Start.
  }
  return {
    start: raw?.start === 'elsewhere' || raw?.start === 'new' ? raw.start : null,
    dismissed: raw?.dismissed === true,
    scannerSeen: raw?.scannerSeen === true,
  };
};

export const updateFirstSteps = (change: Partial<FirstStepsState>): FirstStepsState => {
  const next = { ...readFirstSteps(), ...change };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ohne Speicher gilt die Wahl nur für diese Sitzung.
  }
  return next;
};

export interface FirstStepsFacts {
  itemCount: number;
  /** Karten in den Stapeln des Scanners. */
  scannedCount: number;
  /** Im Katalog abgehakte Karten. */
  ownedCount: number;
  /** Gemeinsamer Ordner eingerichtet. */
  connected: boolean;
}

export interface FirstStep {
  id: 'scan' | 'catalog' | 'sync';
  title: string;
  text: string;
  href: string;
  done: boolean;
}

/** Nur auf einem wirklich leeren Gerät fragen. */
export const asksForStart = (facts: FirstStepsFacts, state: FirstStepsState): boolean =>
  state.start === null && !facts.connected && facts.itemCount + facts.scannedCount + facts.ownedCount === 0;

/** Wer schon anderswo eine Sammlung hat, richtet zuerst den Abgleich ein. */
export const firstSteps = (facts: FirstStepsFacts, state: Pick<FirstStepsState, 'start'>): FirstStep[] => {
  const scan: FirstStep = {
    id: 'scan',
    title: 'Erste Karte scannen',
    text: 'Karte in den Rahmen halten, den Rest macht die App.',
    href: '/scanner',
    done: facts.itemCount > 0 || facts.scannedCount > 0,
  };
  const catalog: FirstStep = {
    id: 'catalog',
    title: 'Karten im Katalog abhaken',
    text: 'Set öffnen und den Kreis oben links auf der Karte antippen.',
    href: '/katalog',
    done: facts.ownedCount > 0,
  };
  const sync: FirstStep = {
    id: 'sync',
    title: 'Abgleich einrichten',
    text: 'Hält iPhone, Mac und PC auf demselben Stand.',
    href: '/abgleich',
    done: facts.connected,
  };
  return state.start === 'elsewhere' ? [sync, scan, catalog] : [scan, catalog, sync];
};

export const showsFirstSteps = (steps: FirstStep[], state: Pick<FirstStepsState, 'dismissed'>): boolean =>
  !state.dismissed && steps.some((s) => !s.done);
