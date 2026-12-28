export type ToastDir = 'down' | 'up-in' | 'in-left' | 'in-right';

export interface SeatLayoutSpec {
  left: string;
  top: string;
  scale: number;
  compact: boolean;
  toastDir: ToastDir;
}

export interface FanTransform {
  rotateDeg: number;
  translateY: number;
  marginLeft: number;
}

/**
 * Symmetric 3/4 high-angle arc seat coordinates (% of CasinoTable box)
 * keyed by opponent count (2 = 3p, 3 = 4p, 4 = 5p).
 */
export const SEAT_LAYOUT: Readonly<Record<number, readonly SeatLayoutSpec[]>> = {
  2: [
    { left: '22%', top: '21%', scale: 0.94, compact: false, toastDir: 'down' },
    { left: '78%', top: '21%', scale: 0.94, compact: false, toastDir: 'down' },
  ],
  3: [
    { left: '18%', top: '35%', scale: 0.94, compact: true, toastDir: 'in-right' },
    { left: '50%', top: '13%', scale: 0.86, compact: true, toastDir: 'down' },
    { left: '82%', top: '35%', scale: 0.94, compact: true, toastDir: 'in-left' },
  ],
  4: [
    { left: '22%', top: '15%', scale: 0.87, compact: true, toastDir: 'down' },
    { left: '17%', top: '53%', scale: 0.97, compact: true, toastDir: 'up-in' },
    { left: '78%', top: '15%', scale: 0.87, compact: true, toastDir: 'down' },
    { left: '83%', top: '53%', scale: 0.97, compact: true, toastDir: 'up-in' },
  ],
};

export function getSeatLayout(opponentCount: number): SeatLayoutSpec[] {
  const exact = SEAT_LAYOUT[opponentCount];
  if (exact) {
    return exact.map((spec) => ({ ...spec }));
  }

  if (opponentCount <= 0) return [];
  if (opponentCount === 1) {
    return [{ left: '50%', top: '12%', scale: 0.9, compact: false, toastDir: 'down' }];
  }

  // Symmetric fallback arc for unexpected opponent counts (> 4)
  const count = Math.floor(opponentCount);
  const result: SeatLayoutSpec[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1); // 0..1
    const leftPct = Math.round((16 + t * 68) * 10) / 10;
    const distFromCenter = Math.abs(t - 0.5) * 2; // 0 at center, 1 at edges
    const topPct = Math.round((10 + distFromCenter * 24) * 10) / 10;
    const scale = Math.round((0.86 + distFromCenter * 0.1) * 100) / 100;
    const toastDir: ToastDir =
      t < 0.35 ? 'in-right' : t > 0.65 ? 'in-left' : 'down';
    result.push({
      left: `${leftPct}%`,
      top: `${topPct}%`,
      scale,
      compact: true,
      toastDir,
    });
  }
  return result;
}

/**
 * Returns the concise display name before any parenthetical persona tag
 * (e.g. '여우(블러프)' -> '여우') for narrow mobile seats.
 */
export function getShortSeatName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '';
  const parenIdx = trimmed.indexOf('(');
  return (parenIdx > 0 ? trimmed.slice(0, parenIdx) : trimmed).trim();
}

/**
 * Splits opponent cards into rows of at most maxPerRow (default 3)
 * so 4–6 HIT cards render cleanly as [3,1] / [3,2] / [3,3] with every number legible.
 */
export function getOpponentCardRows<T>(cards: readonly T[], maxPerRow = 3): T[][] {
  if (cards.length === 0) return [];
  const step = Math.max(1, Math.floor(maxPerRow));
  const rows: T[][] = [];
  for (let i = 0; i < cards.length; i += step) {
    rows.push(cards.slice(i, i + step));
  }
  return rows;
}

/**
 * Selects player CardView size tier: always 'lg' (<=3 cards) or 'md' (4+ cards)
 * so hand numerals and badges remain crisp and readable at any card count.
 */
export function getPlayerCardSize(cardCount: number): 'lg' | 'md' {
  return cardCount <= 3 ? 'lg' : 'md';
}

/**
 * Computes responsive horizontal marginLeft (px) between fanned player cards
 * from the measured container width, keeping cards unclipped with subtle overlap
 * only when needed on very large hands (8+ cards).
 */
export function getDynamicFanMargin(
  cardCount: number,
  cardSize: 'lg' | 'md',
  availableWidthPx = 332,
): number {
  if (cardCount <= 1) return 0;
  const cardW = cardSize === 'lg' ? 62 : 48;
  const rawGap = (availableWidthPx - cardW * cardCount) / (cardCount - 1);
  return Math.floor(Math.max(-16, Math.min(8, rawGap)));
}

/**
 * Strips leading player name prefix from an action toast string so compact
 * opponent seat bubbles show action text only (e.g. '방패(신중) 체크' -> '체크').
 */
export function formatSeatToastAction(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const parenMatch = /^[^\s]+\([^)]*\)\s+(.+)$/.exec(trimmed);
  if (parenMatch) return parenMatch[1].trim();
  if (trimmed.startsWith('나 ')) return trimmed.slice(2).trim();
  return trimmed;
}

/**
 * Computes symmetric fan rotation, vertical arc drop, and overlap marginLeft
 * for the player's hand. Negative marginLeft is clamped >= -10px so '-1' body
 * numbers and '역전' markers stay clearly readable at 5–6+ cards.
 */
export function getFanTransform(
  index: number,
  total: number,
  isRevealPhase: boolean,
): FanTransform {
  if (total <= 1) {
    return { rotateDeg: 0, translateY: 0, marginLeft: 0 };
  }

  const safeIdx = Math.max(0, Math.min(total - 1, index));
  const halfSpan = (total - 1) / 2;
  const t = (safeIdx - halfSpan) / halfSpan; // -1..+1 symmetric

  let maxAngle = 9;
  if (total === 2) {
    maxAngle = isRevealPhase ? 2 : 4;
  } else if (total === 3) {
    maxAngle = isRevealPhase ? 3 : 5;
  } else if (total === 4) {
    maxAngle = isRevealPhase ? 3.5 : 7;
  } else {
    maxAngle = isRevealPhase ? 4.5 : 9;
  }

  const rawAngle = t * maxAngle;
  // Round to crisp 0.5deg steps while preserving exact symmetry (e.g. 3 -> -5,0,5; 4 -> -7,-2,2,7)
  const rotateDeg =
    total === 4 && !isRevealPhase
      ? Math.round(rawAngle)
      : Math.round(rawAngle * 2) / 2;

  const maxDrop = total >= 5 ? 6 : total === 4 ? 5 : 4;
  const translateY = Math.round(t * t * maxDrop * 10) / 10;

  let marginLeft = 0;
  if (safeIdx > 0) {
    if (total <= 3) {
      marginLeft = 0;
    } else if (total === 4) {
      marginLeft = -6;
    } else if (total === 5) {
      marginLeft = -8;
    } else {
      marginLeft = -10;
    }
  }

  return {
    rotateDeg: Object.is(rotateDeg, -0) ? 0 : rotateDeg,
    translateY: Object.is(translateY, -0) ? 0 : translateY,
    marginLeft,
  };
}

/**
 * Returns negative horizontal overlap margin (px) for opponent card rows
 * so 4–6 HIT cards stay cleanly inside inner seat widths (~84px compact / ~96px standard)
 * at 360px viewports without clipping or spilling past borders.
 */
export function getOpponentOverlapMargin(cardCount: number, compact: boolean): number {
  if (cardCount <= 3) return 0;
  const cardW = compact ? 26 : 30;
  const maxRowW = compact ? 84 : 96;
  const neededStep = (maxRowW - cardW) / Math.max(1, cardCount - 1);
  const rawMargin = Math.floor(neededStep - cardW);
  const upperClamp = compact ? -10 : -8;
  return Math.max(-22, Math.min(upperClamp, rawMargin));
}
