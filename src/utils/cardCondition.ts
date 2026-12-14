// Kartenzustände, wie Cardmarket sie einteilt, bester zuerst. `id` ist der Wert
// für den Filter `minCondition` („dieser Zustand oder besser“).

export const CARD_CONDITIONS = [
  { code: 'mt', short: 'MT', label: 'Mint', id: 1 },
  { code: 'nm', short: 'NM', label: 'Near Mint', id: 2 },
  { code: 'ex', short: 'EX', label: 'Excellent', id: 3 },
  { code: 'gd', short: 'GD', label: 'Good', id: 4 },
  { code: 'lp', short: 'LP', label: 'Light Played', id: 5 },
  { code: 'pl', short: 'PL', label: 'Played', id: 6 },
  { code: 'po', short: 'PO', label: 'Poor', id: 7 },
] as const;

export type CardCondition = (typeof CARD_CONDITIONS)[number]['code'];

export const isCardCondition = (value: unknown): value is CardCondition =>
  CARD_CONDITIONS.some((c) => c.code === value);

export const conditionOf = (code: CardCondition) =>
  CARD_CONDITIONS.find((c) => c.code === code) as (typeof CARD_CONDITIONS)[number];
