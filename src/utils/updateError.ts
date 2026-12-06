// Fehler der Update-Prüfung (electron-updater) in eine kurze, verständliche
// Meldung übersetzen. Die Rohmeldung kann eine komplette HTML-Fehlerseite von
// GitHub enthalten (z. B. 502 „Unicorn!“); die vollständige Meldung steht
// weiterhin im Protokoll des Main-Prozesses.

export interface UpdateErrorInfo {
  /** Kurze Meldung für die Oberfläche. */
  message: string;
  /** Vorübergehend (Server, Netz): später einfach erneut versuchen. */
  transient: boolean;
}

const MAX_LENGTH = 160;

const SERVER_ERROR = /\b(500|502|503|504)\b|unicorn|taking too long to load|bad gateway|service unavailable|gateway time-?out/i;
const NETWORK_ERROR =
  /ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|net::ERR_[A-Z_]+|socket hang up|network|netzwerk/i;
const RATE_LIMIT = /\b(403|429)\b|rate limit/i;
const NOT_FOUND = /\b404\b|cannot find latest|no published versions|latest(-mac)?\.yml/i;
const SIGNATURE = /code ?sign|signature|not signed/i;

/** Erste aussagekräftige Zeile ohne HTML, gekürzt. */
const shorten = (raw: string): string => {
  const firstLine =
    raw
      .replace(/<[^>]*>/g, ' ')
      .split(/\r?\n|\\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0) ?? '';
  return firstLine.length > MAX_LENGTH ? `${firstLine.slice(0, MAX_LENGTH - 1).trimEnd()}…` : firstLine;
};

export const describeUpdateError = (raw: string | null | undefined): UpdateErrorInfo => {
  const text = (raw ?? '').trim();
  if (!text || text === 'unbekannt') {
    return { message: 'Beim Prüfen oder Laden des Updates ist ein Fehler aufgetreten.', transient: false };
  }
  // Reihenfolge zählt: Netz- und Serverfehler zuerst, denn deren Rohtext enthält oft auch eine URL zu latest.yml.
  if (NETWORK_ERROR.test(text)) {
    return {
      message: 'Keine Verbindung zu GitHub. Prüfe die Internetverbindung und versuche es später erneut.',
      transient: true,
    };
  }
  if (SERVER_ERROR.test(text)) {
    return { message: 'GitHub ist gerade nicht erreichbar. Bitte versuche es in ein paar Minuten erneut.', transient: true };
  }
  if (RATE_LIMIT.test(text)) {
    return { message: 'GitHub hat gerade zu viele Anfragen erhalten. Bitte versuche es später erneut.', transient: true };
  }
  if (SIGNATURE.test(text)) {
    return {
      message: 'Das Update ließ sich nicht überprüfen (Signatur). Lade die neue Version bitte von der GitHub-Seite.',
      transient: false,
    };
  }
  if (NOT_FOUND.test(text)) {
    return {
      message: 'Die neue Version ist auf GitHub noch nicht vollständig verfügbar. Bitte versuche es später erneut.',
      transient: true,
    };
  }
  return { message: shorten(text), transient: false };
};
