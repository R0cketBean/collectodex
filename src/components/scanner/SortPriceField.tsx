import React, { useRef, useState } from 'react';
import { formatEur } from '../../services/tcgdex';
import type { StackEntry } from '../../utils/scanStack';
import type { SortPriceBasis } from '../../utils/catalogSettings';
import { basisPrice, otherBasis, parseThreshold, SORT_PRICE_LABEL, sortPrice } from '../../utils/sortStack';

// Stückpreis beim Sichten: der eingestellte Preis (Schnitt
// oder „ab“) groß, der andere klein darunter. Ein Klick macht
// daraus ein Eingabefeld für einen eigenen Preis; leer gelassen gilt wieder
// der Cardmarket-Wert.

const toText = (v: number | undefined) => (v === undefined ? '' : v.toFixed(2).replace('.', ','));

const SortPriceField: React.FC<{
  entry: StackEntry;
  basis: SortPriceBasis;
  size?: 'small' | 'large';
  onOwnPrice: (key: string, price: number | null) => void;
}> = ({ entry, basis, size = 'small', onOwnPrice }) => {
  const [text, setText] = useState<string | null>(null);
  const cancelled = useRef(false);
  const price = sortPrice(entry, basis);
  const other = basisPrice(entry.price, entry.variant, otherBasis(basis));
  const large = size === 'large';
  const valueClass = large ? 'text-2xl font-bold' : 'text-sm font-medium';

  const commit = () => {
    const raw = text;
    setText(null);
    if (cancelled.current || raw === null) return;
    // Nur angesehen, nichts geändert: kein eigener Preis.
    if (raw === toText(price?.value)) return;
    if (raw.trim() === '') {
      if (entry.ownPrice !== undefined) onOwnPrice(entry.key, null);
      return;
    }
    const value = parseThreshold(raw);
    if (value !== null) onOwnPrice(entry.key, value);
  };

  if (text !== null) {
    return (
      <input
        autoFocus
        value={text}
        inputMode="decimal"
        aria-label={`${entry.name}: eigener Preis in Euro`}
        placeholder={basis === 'low' ? 'ab' : 'Schnitt'}
        onChange={(e) => setText(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Escape') cancelled.current = true;
          if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
        }}
        className={`w-24 rounded border border-gray-300 bg-white px-2 py-0.5 text-right tabular-nums text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 ${valueClass}`}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        cancelled.current = false;
        setText(toText(price?.value));
      }}
      aria-label={`${entry.name}: eigenen Preis eintragen`}
      title={`${price ? `${SORT_PRICE_LABEL[price.source]} – ` : ''}klicken, um einen eigenen Preis einzutragen`}
      className="flex-shrink-0 text-right tabular-nums hover:underline"
    >
      <span className={`block ${valueClass}`}>
        {entry.price === undefined && !price ? '…' : formatEur(price?.value ?? null)}
      </span>
      {price && (
        <span className="block text-xs font-normal opacity-75">
          {price.source === 'own' ? 'eigener Preis' : other ? `${other.source === 'avg30' ? 'Ø' : SORT_PRICE_LABEL[other.source]} ${formatEur(other.value)}` : ''}
        </span>
      )}
    </button>
  );
};

export default SortPriceField;
