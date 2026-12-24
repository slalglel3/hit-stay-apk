import type { BetBounds, Card, GameState, PlayerState, ShowdownResult } from './types';

export function computeAnte(roundNumber: number): number {
  const safeRound = Math.max(1, Math.floor(roundNumber));
  return 1 + Math.floor((safeRound - 1) / 10);
}

export function getAlivePlayers(state: GameState): PlayerState[] {
  return state.players.filter((p) => !p.eliminated);
}

export function getActivePlayers(state: GameState): PlayerState[] {
  return state.players.filter((p) => !p.eliminated && !p.folded);
}

/**
 * Returns player IDs ordered clockwise (ascending seatIndex, wrapping around)
 * starting from startId (inclusive), optionally filtered by predicate.
 */
export function getOrderedSeatIdsFrom(
  players: readonly PlayerState[],
  startId: string,
  predicate?: (p: PlayerState) => boolean,
): string[] {
  if (players.length === 0) return [];
  const sorted = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
  const startIdx = sorted.findIndex((p) => p.id === startId);
  const offset = startIdx >= 0 ? startIdx : 0;

  const result: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[(offset + i) % sorted.length];
    if (!predicate || predicate(p)) {
      result.push(p.id);
    }
  }
  return result;
}

export function getHandSum(cards: readonly Card[]): number {
  let sum = 0;
  for (const c of cards) {
    sum += c.value;
  }
  return sum;
}

export function getVisibleSum(cards: readonly Card[]): number {
  let sum = 0;
  for (const c of cards) {
    if (c.revealed) sum += c.value;
  }
  return sum;
}

export function isBust(sum: number, limit: number): boolean {
  return sum > limit;
}

export function getRoundBetCap(state: GameState): number {
  const active = getActivePlayers(state);
  if (active.length === 0) return state.currentBet;
  return Math.min(...active.map((p) => p.committedThisRound + p.chips));
}

export function getBetBounds(state: GameState, playerId: string): BetBounds {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.eliminated || player.folded) {
    return {
      currentBet: state.currentBet,
      roundBetCap: state.currentBet,
      toCall: 0,
      canCheck: false,
      canCall: false,
      canRaise: false,
      minRaiseTo: state.currentBet + 1,
      maxRaiseTo: state.currentBet,
      canFold: false,
    };
  }

  const roundBetCap = getRoundBetCap(state);

  const rawToCall = Math.max(0, state.currentBet - player.committedThisRound);
  // If player is already all-in with 0 chips (e.g., short-stacked ante), allow check without deadlocking.
  const isAllIn = player.chips === 0;
  const toCall = isAllIn ? 0 : rawToCall;

  const canCheck = toCall === 0;
  const canCall = toCall > 0 && player.chips >= toCall;
  const minRaiseTo = state.currentBet + 1;
  const maxRaiseTo = roundBetCap;
  const canRaise = minRaiseTo <= roundBetCap && player.chips >= minRaiseTo - player.committedThisRound;

  return {
    currentBet: state.currentBet,
    roundBetCap,
    toCall,
    canCheck,
    canCall,
    canRaise,
    minRaiseTo,
    maxRaiseTo,
    canFold: toCall > 0,
  };
}

export function isBettingComplete(state: GameState): boolean {
  const active = getActivePlayers(state);
  if (active.length <= 1) return true;
  return active.every(
    (p) => p.actedThisBetting && (p.committedThisRound === state.currentBet || p.chips === 0),
  );
}

/**
 * Resolves the showdown payout and rankings according to exact HIT, STAY rules:
 * 1) Single active player -> all_folded
 * 2) Exclude busts; if all busted -> all_bust equal split + remainder clockwise from firstPlayerId
 * 3) Highest sum -> most cards -> tie_split equal split + remainder clockwise from firstPlayerId
 */
export function resolveShowdown(state: GameState): ShowdownResult {
  const alive = getAlivePlayers(state);
  const active = alive.filter((p) => !p.folded);

  const payoutById = new Map<string, number>();
  const bonusById = new Map<string, number>();

  let reason: ShowdownResult['reason'] = 'best_hand';
  let winnerIds: string[] = [];

  if (active.length === 1) {
    reason = 'all_folded';
    winnerIds = [active[0].id];
    payoutById.set(active[0].id, state.pot);
    bonusById.set(active[0].id, 0);
  } else if (active.length > 1) {
    const scored = active.map((p) => {
      const sum = getHandSum(p.hand);
      return {
        player: p,
        sum,
        cardCount: p.hand.length,
        bust: isBust(sum, state.limit),
      };
    });

    const nonBust = scored.filter((s) => !s.bust);

    if (nonBust.length === 0) {
      reason = 'all_bust';
      winnerIds = active.map((p) => p.id);
    } else {
      let bestSum = -Infinity;
      for (const s of nonBust) {
        if (s.sum > bestSum) bestSum = s.sum;
      }
      const topBySum = nonBust.filter((s) => s.sum === bestSum);

      let bestCount = -1;
      for (const s of topBySum) {
        if (s.cardCount > bestCount) bestCount = s.cardCount;
      }
      const topByCount = topBySum.filter((s) => s.cardCount === bestCount);

      winnerIds = topByCount.map((s) => s.player.id);
      reason = winnerIds.length > 1 ? 'tie_split' : 'best_hand';
    }

    const winnerSet = new Set(winnerIds);
    const orderedWinners = getOrderedSeatIdsFrom(
      state.players,
      state.firstPlayerId,
      (p) => winnerSet.has(p.id),
    );

    const n = orderedWinners.length;
    const base = n > 0 ? Math.floor(state.pot / n) : 0;
    const remainder = n > 0 ? state.pot % n : 0;

    for (let i = 0; i < n; i++) {
      const id = orderedWinners[i];
      const bonus = i < remainder ? 1 : 0;
      payoutById.set(id, base + bonus);
      bonusById.set(id, bonus);
    }
    winnerIds = orderedWinners;
  }

  const winners: ShowdownResult['winners'] = winnerIds.map((id) => {
    const p = state.players.find((pl) => pl.id === id);
    return {
      playerId: id,
      name: p ? p.name : id,
      payout: payoutById.get(id) ?? 0,
      remainderBonus: bonusById.get(id) ?? 0,
    };
  });

  const rankings: ShowdownResult['rankings'] = alive
    .map((p) => {
      const sum = getHandSum(p.hand);
      const bust = isBust(sum, state.limit);
      return {
        playerId: p.id,
        name: p.name,
        folded: p.folded,
        cards: p.hand.map((c) => ({ ...c })),
        sum,
        cardCount: p.hand.length,
        isBust: bust,
        diffFromLimit: state.limit - sum,
        payout: payoutById.get(p.id) ?? 0,
      };
    })
    .sort((a, b) => {
      if (a.folded !== b.folded) return a.folded ? 1 : -1;
      if (a.payout !== b.payout) return b.payout - a.payout;
      if (a.isBust !== b.isBust) return a.isBust ? 1 : -1;
      if (!a.isBust && !b.isBust) {
        if (a.sum !== b.sum) return b.sum - a.sum;
        return b.cardCount - a.cardCount;
      }
      // Both busted: closer to limit (smaller sum) first
      return a.sum - b.sum;
    });

  let potDistributed = 0;
  for (const w of winners) {
    potDistributed += w.payout;
  }

  return {
    reason,
    winners,
    rankings,
    potDistributed,
  };
}
