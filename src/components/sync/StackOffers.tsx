import React from 'react';
import { useFolderSync } from '../../hooks/useFolderSync';
import { secondaryButtonClass } from '../../utils/formStyles';
import type { StackOffer } from '../../utils/folderSync';
import { countStack } from '../../utils/mergeCollection';

const STACK_NAMES = { sortStack: 'Sichten-Stapel', scanStack: 'Sammel-Stapel' } as const;

/**
 * Stapel anderer Geräte, die sich hier weiterbearbeiten lassen. Steht auf der
 * Abgleich-Seite und im Scanner direkt über dem eigenen Stapel (`only`).
 */
const StackOffers: React.FC<{ only?: StackOffer['id'] }> = ({ only }) => {
  const { outcome, takeStack } = useFolderSync();
  const offers = (outcome?.stackOffers ?? []).filter((o) => !only || o.id === only);
  return (
    <>
      {offers.map((offer) => (
        <div
          key={`${offer.device.id}-${offer.id}`}
          className="mb-4 rounded-lg bg-blue-50 p-4 text-sm text-gray-800 dark:bg-gray-700 dark:text-gray-100"
        >
          <p>
            {STACK_NAMES[offer.id]} von {offer.device.name}: {countStack(offer.stack)} Karten
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            {offer.choice === 'append' && (
              <button type="button" className={secondaryButtonClass} onClick={() => void takeStack(offer, 'append')}>
                An den Stapel hier anhängen
              </button>
            )}
            <button type="button" className={secondaryButtonClass} onClick={() => void takeStack(offer, 'replace')}>
              {offer.choice === 'append' ? 'Stapel hier ersetzen' : 'Hier weiterbearbeiten'}
            </button>
            <button
              type="button"
              className="min-h-[2.75rem] text-sm underline sm:min-h-0"
              onClick={() => void takeStack(offer, 'keep')}
            >
              Ausblenden
            </button>
          </div>
        </div>
      ))}
    </>
  );
};

export default StackOffers;
