import { describe, expect, it } from 'vitest';
import { describeUpdateError } from './updateError';

// Echte Meldung von electron-updater bei der GitHub-Störung am 2026-12-06 (gekürzt).
const UNICORN_502 =
  '502 "method: GET url: https://github.com/R0cketBean/collectodex/releases.atom\\n\\n Data:\\n <!DOCTYPE html>\\n<html lang=\\"en\\">\\n <head>\\n <title>Unicorn! &middot; GitHub</title>\\n </head>\\n <body><h1>This page is taking too long to load.</h1></body></html>" Headers: { "content-type": "text/html" }';

describe('describeUpdateError', () => {
  it('macht aus einer GitHub-Fehlerseite (502) eine kurze Meldung', () => {
    const info = describeUpdateError(UNICORN_502);
    expect(info).toEqual({
      message: 'GitHub ist gerade nicht erreichbar. Bitte versuche es in ein paar Minuten erneut.',
      transient: true,
    });
    expect(info.message).not.toMatch(/<|DOCTYPE|Unicorn/);
  });

  it.each(['503 Service Unavailable', 'HttpError: 504 Gateway Timeout', 'HttpError: 500 "method: GET url: …/latest-mac.yml"'])(
    'erkennt Serverfehler: %s',
    (raw) => expect(describeUpdateError(raw).message).toMatch(/GitHub ist gerade nicht erreichbar/)
  );

  it.each([
    'net::ERR_INTERNET_DISCONNECTED',
    'getaddrinfo ENOTFOUND github.com',
    'connect ETIMEDOUT 140.82.121.4:443',
    'net::ERR_NAME_NOT_RESOLVED https://github.com/R0cketBean/collectodex/releases/download/v1.3.0/latest-mac.yml',
  ])('erkennt fehlende Verbindung: %s', (raw) => {
    const info = describeUpdateError(raw);
    expect(info.message).toMatch(/Keine Verbindung zu GitHub/);
    expect(info.transient).toBe(true);
  });

  it('erkennt Ratenbegrenzung', () => {
    expect(describeUpdateError('HttpError: 403 rate limit exceeded').message).toMatch(/zu viele Anfragen/);
  });

  it('erkennt eine noch unvollständige Version', () => {
    expect(describeUpdateError('Cannot find latest-mac.yml in the latest release artifacts').message).toMatch(
      /noch nicht vollständig/
    );
    expect(describeUpdateError('HttpError: 404 "method: GET url: …"').transient).toBe(true);
  });

  it('erkennt Signaturfehler', () => {
    const info = describeUpdateError('Could not get code signature for running application');
    expect(info.message).toMatch(/Signatur/);
    expect(info.transient).toBe(false);
  });

  it('kürzt Unbekanntes auf die erste Zeile ohne HTML', () => {
    expect(describeUpdateError('Etwas Seltsames\nmit Stacktrace\n  at foo()').message).toBe('Etwas Seltsames');
    expect(describeUpdateError(`<b>Fehler</b> ${'x'.repeat(300)}`).message.length).toBeLessThanOrEqual(160);
  });

  it('hat einen Standardtext für leere Meldungen', () => {
    expect(describeUpdateError(undefined).message).toMatch(/Fehler aufgetreten/);
    expect(describeUpdateError('unbekannt').message).toMatch(/Fehler aufgetreten/);
  });
});
