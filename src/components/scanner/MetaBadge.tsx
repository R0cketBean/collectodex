import React from 'react';
import { formatShare, type MetaUse } from '../../utils/metaUsage';

/** Schild für Karten, die gerade in Turnierdecks gespielt werden. */
const MetaBadge: React.FC<{ use: MetaUse | null; className?: string }> = ({ use, className = '' }) => {
  if (!use) return null;
  const copies = use.copies.toLocaleString('de-DE', { maximumFractionDigits: 1 });
  return (
    <span
      title={`In ${formatShare(use.share)} der Turnierdecks gespielt, dort im Schnitt ${copies}×`}
      className={`inline-block whitespace-nowrap rounded-full bg-sky-600 px-2 py-0.5 text-xs font-semibold text-white ${className}`}
    >
      Meta {formatShare(use.share)}
    </span>
  );
};

export default MetaBadge;
