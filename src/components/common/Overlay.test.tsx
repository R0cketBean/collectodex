import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Overlay from './Overlay';

const mobile = vi.hoisted(() => ({ on: false }));
vi.mock('../../utils/platform', () => ({ isMobileApp: () => mobile.on }));

const showInMain = () =>
  render(
    <main>
      <Overlay>
        <div role="dialog">Fenster</div>
      </Overlay>
    </main>
  );

describe('Hülle für Dialoge', () => {
  beforeEach(() => {
    mobile.on = false;
  });

  it('liegt auf dem iPhone außerhalb des scrollenden Inhalts', () => {
    mobile.on = true;
    showInMain();
    expect(screen.getByRole('dialog').closest('main')).toBeNull();
  });

  it('bleibt am Desktop, wo sie ist', () => {
    showInMain();
    expect(screen.getByRole('dialog').closest('main')).not.toBeNull();
  });

  it('umschließt jedes bildschirmfüllende Fenster der mobilen Seiten', () => {
    // Liegen außerhalb des Inhaltsbereichs oder gibt es nur am Desktop.
    const exempt = [
      'FeedbackContext.tsx',
      'Layout.tsx',
      'GlobalSearch.tsx',
      'LoadingOverlay.tsx',
      'CardmarketImport.tsx',
      'CategoryManagement.tsx',
    ];
    const src = join(process.cwd(), 'src');
    const missing = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx') && !exempt.some((name) => f.endsWith(`/${name}`)))
      .filter((f) => {
        const code = readFileSync(join(src, f), 'utf8');
        return /className="[^"]*\bfixed\b[^"]*\binset-0\b/.test(code) && !code.includes('<Overlay>');
      });
    expect(missing).toEqual([]);
  });
});
