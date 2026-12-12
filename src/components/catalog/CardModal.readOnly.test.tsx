// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import CardModal from './CardModal';
import type { Category } from '../../types/models';
import type { CardOwnership } from '../../utils/catalogOwnership';

const singles = { id: 'singles', name: 'Einzelkarten', attributes: [{ id: 'name', name: 'Name', type: 'text' }] } as unknown as Category;
const none: CardOwnership = { variants: [], entryVariants: [], items: [] };
const owned = {
  variants: ['normal'],
  entryVariants: ['normal'],
  items: [{ id: 'i1', categoryId: 'singles', values: {} }],
} as unknown as CardOwnership;

const show = (readOnly: boolean, ownership: CardOwnership) =>
  render(
    <MemoryRouter>
      <CardModal
        card={{ id: 'M4-081', localId: '081', name: 'Testkarte' }}
        setId="M4"
        lang="ja"
        ownership={ownership}
        categories={[singles]}
        readOnly={readOnly}
        onToggle={vi.fn()}
        onAdd={vi.fn()}
        onUnlink={vi.fn()}
        onDelete={vi.fn()}
        onClose={vi.fn()}
      />
    </MemoryRouter>
  );

const ACTIONS = ['Vorhanden', 'Eintrag löschen', 'Verknüpfung lösen', 'In Sammlung übernehmen'];

describe('Kartenansicht beim Sichten', () => {
  it('zeigt den Bestand nur an: kein Abhaken, Löschen oder Übernehmen', () => {
    show(true, owned);
    expect(screen.getByText('Schon in deiner Sammlung')).toBeTruthy();
    expect(screen.getByText(/Eintrag in „Einzelkarten“ öffnen/)).toBeTruthy();
    ACTIONS.forEach((label) => expect(screen.queryByText(label)).toBeNull());
  });

  it('schweigt über den Bestand, wenn die Karte nicht in der Sammlung ist', () => {
    show(true, none);
    expect(screen.queryByText('Dein Bestand')).toBeNull();
    expect(screen.queryByText(/Sammlung/)).toBeNull();
  });

  it('behält im Katalog und beim Sammeln alle Knöpfe', () => {
    show(false, owned);
    ACTIONS.forEach((label) => expect(screen.getByText(label)).toBeTruthy());
  });
});
