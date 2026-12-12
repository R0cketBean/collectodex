// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CardModal from './CardModal';

const photo = 'data:image/webp;base64,AA';
const show = (localId: string, withPhoto?: string) =>
  render(
    <CardModal
      card={{ id: `M4-${localId}`, localId, name: 'Testkarte' }}
      setId="M4"
      lang="ja"
      photo={withPhoto}
      ownership={{ variants: [], entryVariants: [], items: [] }}
      categories={[]}
      onToggle={vi.fn()}
      onAdd={vi.fn()}
      onUnlink={vi.fn()}
      onDelete={vi.fn()}
      onClose={vi.fn()}
    />
  );

describe('Bild in der Kartenansicht', () => {
  it('zeigt das eigene Scan-Foto, wenn der Katalog kein Bild hat', () => {
    show('081', photo);
    expect(screen.getByAltText('Dein Scan von Testkarte').getAttribute('src')).toBe(photo);
    expect(screen.queryByText('Kein Bild')).toBeNull();
  });

  it('bleibt ohne Foto beim Hinweis „Kein Bild“', () => {
    show('081');
    expect(screen.getByText('Kein Bild')).toBeTruthy();
  });

  it('zieht ein vorhandenes Katalogbild dem Foto vor', () => {
    show('042', photo);
    expect(screen.getByAltText('Testkarte').getAttribute('src')).toContain('/me/me04/042/');
    expect(screen.queryByAltText('Dein Scan von Testkarte')).toBeNull();
  });
});
