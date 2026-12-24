import { CARD_VALUES, type Card, type CardValue } from './types';

export const DECK_COMPOSITION: Readonly<Record<CardValue, number>> = {
  7: 1,
  6: 2,
  5: 3,
  4: 4,
  3: 5,
  2: 6,
  1: 7,
  '-1': 7,
};

export const TOTAL_DECK_SIZE = 35;

export type Rng = () => number;

/**
 * Deterministic Mulberry32 PRNG for reproducible tests and simulations.
 */
export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function safeRandomUnit(rng: Rng): number {
  const val = rng();
  if (!Number.isFinite(val)) return 0;
  if (val <= 0) return 0;
  if (val >= 1) return 1 - Number.EPSILON;
  return val;
}

/**
 * Builds the standard 35-card HIT, STAY deck and shuffles it with Fisher-Yates.
 */
export function createShuffledDeck(rng: Rng = Math.random): Card[] {
  const deck: Card[] = [];

  for (const value of CARD_VALUES) {
    const count = DECK_COMPOSITION[value];
    for (let i = 0; i < count; i++) {
      deck.push({
        id: `c-${value}-${i}`,
        value,
        revealed: false,
        source: 'initial',
      });
    }
  }

  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(safeRandomUnit(rng) * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }

  return deck;
}

/**
 * Rolls the 8-sided limit die yielding an integer uniformly in [5, 12].
 */
export function rollLimitDie(rng: Rng = Math.random): number {
  return 5 + Math.floor(safeRandomUnit(rng) * 8);
}
