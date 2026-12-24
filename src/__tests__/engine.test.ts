import { describe, expect, it } from 'vitest';
import {
  DECK_COMPOSITION,
  TOTAL_DECK_SIZE,
  createSeededRng,
  createShuffledDeck,
  rollLimitDie,
} from '../game/deck';
import { applyAction, createMatch, startRound } from '../game/engine';
import {
  computeAnte,
  getBetBounds,
  getHandSum,
  getOrderedSeatIdsFrom,
  getRoundBetCap,
  resolveShowdown,
} from '../game/rules';
import { CARD_VALUES, type Card, type CardValue, type GameState } from '../game/types';

function makeCard(id: string, value: CardValue, revealed = false, source: 'initial' | 'hit' = 'initial'): Card {
  return { id, value, revealed, source };
}

function totalChips(state: GameState): number {
  return state.players.reduce((sum, p) => sum + p.chips, 0) + state.pot;
}

describe('deck', () => {
  it('contains exactly 35 cards matching the official composition', () => {
    const rng = createSeededRng(42);
    const deck = createShuffledDeck(rng);
    expect(deck.length).toBe(TOTAL_DECK_SIZE);
    expect(TOTAL_DECK_SIZE).toBe(35);

    const counts: Record<number, number> = {};
    const ids = new Set<string>();
    for (const c of deck) {
      counts[c.value] = (counts[c.value] ?? 0) + 1;
      ids.add(c.id);
    }

    expect(ids.size).toBe(35);
    for (const v of CARD_VALUES) {
      expect(counts[v]).toBe(DECK_COMPOSITION[v]);
    }
  });

  it('rolls limit die strictly within 5..12 and covers all faces', () => {
    const rng = createSeededRng(12345);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) {
      const face = rollLimitDie(rng);
      expect(face).toBeGreaterThanOrEqual(5);
      expect(face).toBeLessThanOrEqual(12);
      expect(Number.isInteger(face)).toBe(true);
      seen.add(face);
    }
    expect(seen.size).toBe(8);
  });
});

describe('rules & ante', () => {
  it('escalates ante every 10 rounds', () => {
    expect(computeAnte(1)).toBe(1);
    expect(computeAnte(10)).toBe(1);
    expect(computeAnte(11)).toBe(2);
    expect(computeAnte(20)).toBe(2);
    expect(computeAnte(21)).toBe(3);
    expect(computeAnte(30)).toBe(3);
    expect(computeAnte(31)).toBe(4);
  });

  it('orders seats clockwise wrapping around startId', () => {
    const state = createMatch(
      { playerCount: 4, startingChips: 30, difficulty: 'normal', endMode: 'last_standing' },
      createSeededRng(1),
    );
    const orderFrom2 = getOrderedSeatIdsFrom(state.players, state.players[2].id);
    expect(orderFrom2).toEqual([
      state.players[2].id,
      state.players[3].id,
      state.players[0].id,
      state.players[1].id,
    ]);
  });

  it('handles all-in ante when player has fewer chips than ante', () => {
    const base = createMatch(
      { playerCount: 3, startingChips: 30, difficulty: 'normal', endMode: 'last_standing' },
      createSeededRng(7),
    );
    const prepared: GameState = {
      ...base,
      roundNumber: 10, // next round is 11 -> ante = 2
      players: base.players.map((p, idx) =>
        idx === 0 ? { ...p, chips: 1 } : { ...p, chips: 20 },
      ),
      pot: 0,
      lastShowdown: null,
    };

    const next = startRound(prepared, createSeededRng(8));
    expect(next.roundNumber).toBe(11);
    expect(next.ante).toBe(2);
    expect(next.lastActionToast?.playerId).toBe('system');
    expect(next.lastActionToast?.text).toContain('R11');
    expect(next.players[0].chips).toBe(0);
    expect(next.players[0].committedThisRound).toBe(1);
    expect(next.players[1].chips).toBe(18);
    expect(next.players[1].committedThisRound).toBe(2);
    expect(next.pot).toBe(5); // 1 + 2 + 2
    expect(totalChips(next)).toBe(41);
    expect(getRoundBetCap(next)).toBe(1);

    // Short-stacked all-in player can still CHECK cleanly without deadlock, and cannot fold
    const bounds0 = getBetBounds(next, next.players[0].id);
    expect(bounds0.canCheck).toBe(true);
    expect(bounds0.canCall).toBe(false);
    expect(bounds0.canRaise).toBe(false);
    expect(bounds0.canFold).toBe(false);

    // Non-all-in player who already posted 2 also has no raise possible (cap 1 < currentBet 2)
    const bounds1 = getBetBounds(next, next.players[1].id);
    expect(bounds1.roundBetCap).toBe(1);
    expect(bounds1.canRaise).toBe(false);
    expect(bounds1.canCheck).toBe(true);
    expect(bounds1.canFold).toBe(false);
  });

  it('emits playerId system for round-start toast in createMatch', () => {
    const s = createMatch(
      { playerCount: 4, startingChips: 30, difficulty: 'normal', endMode: 'last_standing' },
      createSeededRng(99),
    );
    expect(s.lastActionToast?.playerId).toBe('system');
    expect(s.lastActionToast?.text).toBe(`R1 시작 · 한계 ${s.limit}`);
  });
});

describe('betting bounds & raise reset', () => {
  function moveToBetting1(seed = 10): GameState {
    let s = createMatch(
      { playerCount: 3, startingChips: 30, difficulty: 'normal', endMode: 'last_standing' },
      createSeededRng(seed),
    );
    const rng = createSeededRng(seed + 1);
    while (s.phase === 'CHOOSE_REVEAL') {
      const pid = s.activeTurnPlayerId!;
      const p = s.players.find((pl) => pl.id === pid)!;
      s = applyAction(s, { type: 'CHOOSE_REVEAL', playerId: pid, cardId: p.hand[0].id }, rng);
    }
    return s;
  }

  it('caps raising at minimum remaining stack (roundBetCap) and handles 0-chip players', () => {
    let s = moveToBetting1(11);
    // Give one player 0 chips left (after ante = 1)
    s = {
      ...s,
      players: s.players.map((p, idx) => (idx === 1 ? { ...p, chips: 0 } : p)),
    };
    const b0 = getBetBounds(s, s.players[0].id);
    expect(b0.roundBetCap).toBe(1);
    expect(b0.canRaise).toBe(false);
    expect(b0.canCheck).toBe(true);
    expect(b0.canFold).toBe(false);

    // Free check / 0-chip fold attempt is blocked immutably
    expect(applyAction(s, { type: 'BET_FOLD', playerId: s.activeTurnPlayerId! })).toBe(s);
    const b1 = getBetBounds(s, s.players[1].id);
    expect(b1.canFold).toBe(false);

    // Illegal raise attempt returns exact same state reference
    const attempted = applyAction(s, {
      type: 'BET_RAISE',
      playerId: s.activeTurnPlayerId!,
      targetTotalBet: 2,
    });
    expect(attempted).toBe(s);

    // All players checking advances smoothly to HIT_STAY
    let cur = s;
    for (let i = 0; i < 3; i++) {
      cur = applyAction(cur, { type: 'BET_CHECK', playerId: cur.activeTurnPlayerId! });
    }
    expect(cur.phase).toBe('HIT_STAY');
  });

  it('resets other active players actedThisBetting on raise and validates targetTotalBet', () => {
    let s = moveToBetting1(12);
    const first = s.activeTurnPlayerId!;
    // First player checks
    s = applyAction(s, { type: 'BET_CHECK', playerId: first });
    expect(s.players.find((p) => p.id === first)!.actedThisBetting).toBe(true);

    const second = s.activeTurnPlayerId!;
    const bounds = getBetBounds(s, second);
    expect(bounds.canRaise).toBe(true);

    // Non-integer raise rejected immutably
    expect(
      applyAction(s, { type: 'BET_RAISE', playerId: second, targetTotalBet: bounds.minRaiseTo + 0.5 }),
    ).toBe(s);
    // Out-of-bounds raise rejected immutably
    expect(
      applyAction(s, { type: 'BET_RAISE', playerId: second, targetTotalBet: bounds.maxRaiseTo + 1 }),
    ).toBe(s);

    // Legal raise to 5
    const raised = applyAction(s, { type: 'BET_RAISE', playerId: second, targetTotalBet: 5 });
    expect(raised.currentBet).toBe(5);
    expect(raised.players.find((p) => p.id === second)!.actedThisBetting).toBe(true);
    expect(raised.players.find((p) => p.id === first)!.actedThisBetting).toBe(false);
    expect(totalChips(raised)).toBe(90);

    // Remaining two players call -> moves to HIT_STAY
    const afterCall1 = applyAction(raised, {
      type: 'BET_CALL',
      playerId: raised.activeTurnPlayerId!,
    });
    expect(afterCall1.phase).toBe('BETTING_1');
    const afterCall2 = applyAction(afterCall1, {
      type: 'BET_CALL',
      playerId: afterCall1.activeTurnPlayerId!,
    });
    expect(afterCall2.phase).toBe('HIT_STAY');
    expect(afterCall2.pot).toBe(15); // 3 * 5
    expect(totalChips(afterCall2)).toBe(90);
  });

  it('transitions straight to SHOWDOWN when all other players fold facing a raise', () => {
    let s = moveToBetting1(13);
    const initialTotal = totalChips(s);
    const raiser = s.activeTurnPlayerId!;
    const bounds = getBetBounds(s, raiser);
    // Free check forbids folding
    expect(bounds.canFold).toBe(false);
    expect(applyAction(s, { type: 'BET_FOLD', playerId: raiser })).toBe(s);

    // First player raises so others face a bet (toCall > 0 -> canFold === true)
    s = applyAction(s, { type: 'BET_RAISE', playerId: raiser, targetTotalBet: bounds.minRaiseTo });
    const f1 = s.activeTurnPlayerId!;
    expect(getBetBounds(s, f1).canFold).toBe(true);
    s = applyAction(s, { type: 'BET_FOLD', playerId: f1 });
    expect(s.phase).toBe('BETTING_1');
    const f2 = s.activeTurnPlayerId!;
    expect(getBetBounds(s, f2).canFold).toBe(true);
    s = applyAction(s, { type: 'BET_FOLD', playerId: f2 });
    expect(s.phase).toBe('SHOWDOWN');
    expect(s.lastShowdown?.reason).toBe('all_folded');
    expect(s.lastShowdown?.winners).toHaveLength(1);
    expect(s.lastShowdown?.winners[0].playerId).toBe(raiser);
    expect(s.pot).toBe(0);
    expect(s.activeTurnPlayerId).toBeNull();
    expect(totalChips(s)).toBe(initialTotal);
  });
});

describe('showdown 3-tier resolution', () => {
  function baseState(): GameState {
    const s = createMatch(
      { playerCount: 4, startingChips: 30, difficulty: 'normal', endMode: 'last_standing' },
      createSeededRng(100),
    );
    return {
      ...s,
      limit: 8,
      pot: 11,
      firstPlayerId: s.players[1].id, // seat 1 is dealer/first
    };
  }

  it('picks highest non-bust sum (tier 1)', () => {
    const b = baseState();
    const s: GameState = {
      ...b,
      players: [
        { ...b.players[0], hand: [makeCard('a', 5), makeCard('b', 4)] }, // 9 (bust)
        { ...b.players[1], hand: [makeCard('c', 3), makeCard('d', 4)] }, // 7
        { ...b.players[2], hand: [makeCard('e', 5), makeCard('f', 3)] }, // 8 (winner)
        { ...b.players[3], hand: [makeCard('g', 2), makeCard('h', 4)] }, // 6
      ],
    };
    const res = resolveShowdown(s);
    expect(res.reason).toBe('best_hand');
    expect(res.winners).toEqual([
      { playerId: b.players[2].id, name: b.players[2].name, payout: 11, remainderBonus: 0 },
    ]);
    expect(res.potDistributed).toBe(11);
  });

  it('breaks sum tie using most cards (tier 2)', () => {
    const b = baseState();
    const s: GameState = {
      ...b,
      players: [
        { ...b.players[0], hand: [makeCard('a', 5), makeCard('b', 3)] }, // 8, 2 cards
        { ...b.players[1], hand: [makeCard('c', 3), makeCard('d', 3), makeCard('e', 2)] }, // 8, 3 cards (winner)
        { ...b.players[2], hand: [makeCard('f', 4), makeCard('g', 3)] }, // 7
        { ...b.players[3], folded: true, hand: [makeCard('h', 7), makeCard('i', 1)] }, // folded
      ],
    };
    const res = resolveShowdown(s);
    expect(res.reason).toBe('best_hand');
    expect(res.winners).toHaveLength(1);
    expect(res.winners[0].playerId).toBe(b.players[1].id);
    expect(res.winners[0].payout).toBe(11);
  });

  it('splits full tie equally with remainder going clockwise from firstPlayerId (tier 3)', () => {
    const b = baseState(); // firstPlayerId = seat 1, pot = 11
    const s: GameState = {
      ...b,
      players: [
        { ...b.players[0], hand: [makeCard('a', 4), makeCard('b', 4)] }, // 8, 2 cards (3rd from seat 1)
        { ...b.players[1], folded: true, hand: [makeCard('c', 1)] },
        { ...b.players[2], hand: [makeCard('d', 5), makeCard('e', 3)] }, // 8, 2 cards (1st from seat 1)
        { ...b.players[3], hand: [makeCard('f', 6), makeCard('g', 2)] }, // 8, 2 cards (2nd from seat 1)
      ],
    };
    const res = resolveShowdown(s);
    expect(res.reason).toBe('tie_split');
    expect(res.potDistributed).toBe(11);
    // 11 / 3 = 3 rem 2 -> seat 2 (+1=4), seat 3 (+1=4), seat 0 (+0=3)
    expect(res.winners.map((w) => [w.playerId, w.payout, w.remainderBonus])).toEqual([
      [b.players[2].id, 4, 1],
      [b.players[3].id, 4, 1],
      [b.players[0].id, 3, 0],
    ]);
  });

  it('handles all-bust equal split with remainder clockwise from firstPlayerId', () => {
    const b = baseState(); // firstPlayerId = seat 1, pot = 11
    const s: GameState = {
      ...b,
      pot: 10,
      players: [
        { ...b.players[0], hand: [makeCard('a', 7), makeCard('b', 6)] }, // 13 bust
        { ...b.players[1], hand: [makeCard('c', 5), makeCard('d', 4)] }, // 9 bust
        { ...b.players[2], hand: [makeCard('e', 6), makeCard('f', 3)] }, // 9 bust
        { ...b.players[3], folded: true, hand: [makeCard('g', 1)] },
      ],
    };
    const res = resolveShowdown(s);
    expect(res.reason).toBe('all_bust');
    expect(res.potDistributed).toBe(10);
    // 10 / 3 = 3 rem 1 -> seat 1 gets 4, seat 2 gets 3, seat 0 gets 3
    expect(res.winners.map((w) => [w.playerId, w.payout, w.remainderBonus])).toEqual([
      [b.players[1].id, 4, 1],
      [b.players[2].id, 3, 0],
      [b.players[0].id, 3, 0],
    ]);
  });
});

describe('HIT_STAY deck exhaustion, elimination & end modes', () => {
  it('auto-STAYs on HIT when deck is empty and advances to BETTING_2', () => {
    let s = createMatch(
      { playerCount: 3, startingChips: 30, difficulty: 'normal', endMode: 'last_standing' },
      createSeededRng(20),
    );
    while (s.phase === 'CHOOSE_REVEAL') {
      const pid = s.activeTurnPlayerId!;
      const p = s.players.find((pl) => pl.id === pid)!;
      s = applyAction(s, { type: 'CHOOSE_REVEAL', playerId: pid, cardId: p.hand[0].id });
    }
    while (s.phase === 'BETTING_1') {
      s = applyAction(s, { type: 'BET_CHECK', playerId: s.activeTurnPlayerId! });
    }
    expect(s.phase).toBe('HIT_STAY');

    // Empty the deck
    s = { ...s, deck: [] };
    const p1 = s.activeTurnPlayerId!;
    s = applyAction(s, { type: 'HIT', playerId: p1 });
    expect(s.players.find((p) => p.id === p1)!.stayed).toBe(true);
    expect(s.phase).toBe('HIT_STAY');

    const p2 = s.activeTurnPlayerId!;
    s = applyAction(s, { type: 'HIT', playerId: p2 });
    expect(s.players.find((p) => p.id === p2)!.stayed).toBe(true);

    const p3 = s.activeTurnPlayerId!;
    s = applyAction(s, { type: 'HIT', playerId: p3 });
    expect(s.phase).toBe('BETTING_2');
  });

  it('supports both first_bust_out and last_standing end modes', () => {
    const base = createMatch(
      { playerCount: 3, startingChips: 30, difficulty: 'normal', endMode: 'first_bust_out' },
      createSeededRng(33),
    );
    const showdownFirstBust: GameState = {
      ...base,
      phase: 'SHOWDOWN',
      activeTurnPlayerId: null,
      pot: 0,
      players: [
        { ...base.players[0], chips: 0 },
        { ...base.players[1], chips: 50 },
        { ...base.players[2], chips: 40 },
      ],
    };
    const endedFirstBust = applyAction(showdownFirstBust, { type: 'NEXT_ROUND' });
    expect(endedFirstBust.phase).toBe('MATCH_END');
    expect(endedFirstBust.players[0].eliminated).toBe(true);

    const showdownLastStanding: GameState = {
      ...showdownFirstBust,
      config: { ...base.config, endMode: 'last_standing' },
      firstPlayerId: base.players[0].id,
    };
    const continued = applyAction(showdownLastStanding, { type: 'NEXT_ROUND' }, createSeededRng(34));
    expect(continued.phase).toBe('CHOOSE_REVEAL');
    expect(continued.players[0].eliminated).toBe(true);
    expect(continued.firstPlayerId).toBe(base.players[1].id); // rotated past eliminated seat 0

    // When only 1 alive remains, last_standing ends
    const oneLeft: GameState = {
      ...showdownLastStanding,
      players: [
        { ...base.players[0], chips: 0, eliminated: true },
        { ...base.players[1], chips: 0 },
        { ...base.players[2], chips: 90 },
      ],
    };
    const endedLastStanding = applyAction(oneLeft, { type: 'NEXT_ROUND' });
    expect(endedLastStanding.phase).toBe('MATCH_END');
  });

  it('rejects out-of-turn and invalid-phase actions without mutating state', () => {
    const s = createMatch(
      { playerCount: 3, startingChips: 30, difficulty: 'normal', endMode: 'last_standing' },
      createSeededRng(50),
    );
    const snapshot = JSON.stringify(s);
    const wrongPlayer = s.players.find((p) => p.id !== s.activeTurnPlayerId)!.id;

    expect(applyAction(s, { type: 'HIT', playerId: s.activeTurnPlayerId! })).toBe(s);
    expect(applyAction(s, { type: 'NEXT_ROUND' })).toBe(s);
    expect(
      applyAction(s, { type: 'CHOOSE_REVEAL', playerId: wrongPlayer, cardId: s.players[0].hand[0].id }),
    ).toBe(s);
    expect(
      applyAction(s, { type: 'CHOOSE_REVEAL', playerId: s.activeTurnPlayerId!, cardId: 'missing-id' }),
    ).toBe(s);
    expect(JSON.stringify(s)).toBe(snapshot);
    expect(getHandSum(s.players[0].hand)).toBe(
      s.players[0].hand.reduce((acc, c) => acc + c.value, 0),
    );
  });
});
