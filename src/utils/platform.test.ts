import { afterEach, describe, expect, it, vi } from 'vitest';
import { isMac, isWindows } from './platform';

describe('isMac / isWindows', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [{ platform: 'MacIntel' }, true, false],
    [{ platform: 'Win32' }, false, true],
    [{ platform: 'Linux x86_64' }, false, false],
    [{ platform: '', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }, false, true],
    [{ platform: '', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)' }, true, false],
  ])('erkennt %o', (navigator, mac, windows) => {
    vi.stubGlobal('navigator', navigator);
    expect([isMac(), isWindows()]).toEqual([mac, windows]);
  });
});
