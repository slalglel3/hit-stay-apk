export type ChipDenom = 10 | 5 | 1;

export interface ChipBreakdown {
  d10: number;
  d5: number;
  d1: number;
}

export function decomposeChipAmount(amount: number): ChipBreakdown {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { d10: 0, d5: 0, d1: 0 };
  }
  const safe = Math.max(0, Math.floor(amount));
  const d10 = Math.floor(safe / 10);
  const rem10 = safe % 10;
  const d5 = Math.floor(rem10 / 5);
  const d1 = rem10 % 5;
  return { d10, d5, d1 };
}

/**
 * Flight-animation helper: decomposes amount into 10 -> 5 -> 1 chips while
 * capping the total sprite count at maxChips (default 8), preserving larger
 * denominations first so visual value remains faithful.
 */
export function buildFlightChipDenoms(amount: number, maxChips = 8): ChipDenom[] {
  if (!Number.isFinite(amount) || !Number.isFinite(maxChips)) return [];
  const safe = Math.max(0, Math.floor(amount));
  const cap = Math.max(0, Math.floor(maxChips));
  if (safe === 0 || cap === 0) return [];

  const { d10, d5, d1 } = decomposeChipAmount(safe);
  const total = d10 + d5 + d1;
  if (total <= cap) {
    return [
      ...Array<ChipDenom>(d10).fill(10),
      ...Array<ChipDenom>(d5).fill(5),
      ...Array<ChipDenom>(d1).fill(1),
    ];
  }

  const out: ChipDenom[] = [];
  const keep10 = Math.min(d10, cap);
  for (let i = 0; i < keep10; i++) out.push(10);

  const leftAfter10 = cap - out.length;
  if (leftAfter10 > 0) {
    const keep5 = Math.min(d5, leftAfter10);
    for (let i = 0; i < keep5; i++) out.push(5);
  }

  const leftAfter5 = cap - out.length;
  if (leftAfter5 > 0) {
    const keep1 = Math.min(d1, leftAfter5);
    for (let i = 0; i < keep1; i++) out.push(1);
  }

  return out;
}
