import { describe, expect, it } from 'vitest';
import {
  chooseAiAction,
  chooseAiBetAction,
  chooseAiHitOrStay,
  estimateWinProbability,
} from '../game/ai';
import { createSeededRng } from '../game/deck';
import { applyAction, createMatch } from '../game/engine';
import { getBetBounds } from '../game/rules';
import type { Card, CardValue, Difficulty, GameState, MatchEndMode } from '../game/types';

function makeCard(id: string, value: CardValue, revealed = false): Card {
  return { id, value, revealed, source: 'initial' };
}

describe('AI simulation (1,000 full AI-vs-AI matches)', () => {
  it('completes 1,000 matches across 3/4/5 players x easy/normal/master x both end modes with 0 illegal actions and 100% chip conservation', () => {
    const playerCounts: (3 | 4 | 5)[] = [3, 4, 5];
    const difficulties: Difficulty[] = ['easy', 'normal', 'master'];
    const endModes: MatchEndMode[] = ['last_standing', 'first_bust_out'];
    const totalMatches = 1000;
    const maxActionsPerMatch = 6000;

    let completedMatches = 0;
    let totalActions = 0;

    for (let m = 0; m < totalMatches; m++) {
      const playerCount = playerCounts[m % playerCounts.length];
      const difficulty = difficulties[Math.floor(m / 3) % difficulties.length];
      const endMode = endModes[m % endModes.length];
      const startingChips = ([15, 30, 50] as const)[m % 3];
      const expectedChips = playerCount * startingChips;

      const rng = createSeededRng(10000 + m * 7919);
      let state = createMatch(
        { playerCount, startingChips, difficulty, endMode },
        rng,
      );

      let steps = 0;
      while (state.phase !== 'MATCH_END') {
        expect(steps).toBeLessThan(maxActionsPerMatch);

        const chipSum = state.players.reduce((acc, p) => acc + p.chips, 0) + state.pot;
        expect(chipSum).toBe(expectedChips);

        if (state.phase === 'SHOWDOWN') {
          const next = applyAction(state, { type: 'NEXT_ROUND' }, rng);
          expect(next).not.toBe(state);
          state = next;
        } else {
          const pid = state.activeTurnPlayerId;
          expect(pid).not.toBeNull();
          const action = chooseAiAction(state, pid!, rng);
          expect(action).not.toBeNull();

          if (
            action!.type === 'BET_CHECK' ||
            action!.type === 'BET_CALL' ||
            action!.type === 'BET_RAISE' ||
            action!.type === 'BET_FOLD'
          ) {
            const bounds = getBetBounds(state, pid!);
            if (action!.type === 'BET_CHECK') expect(bounds.canCheck).toBe(true);
            if (action!.type === 'BET_CALL') expect(bounds.canCall).toBe(true);
            if (action!.type === 'BET_FOLD') expect(bounds.canFold).toBe(true);
            if (action!.type === 'BET_RAISE') {
              expect(bounds.canRaise).toBe(true);
              expect(action!.targetTotalBet).toBeGreaterThanOrEqual(bounds.minRaiseTo);
              expect(action!.targetTotalBet).toBeLessThanOrEqual(bounds.maxRaiseTo);
            }
          }

          const next = applyAction(state, action!, rng);
          expect(next).not.toBe(state); // 0 illegal actions!
          state = next;
        }

        steps++;
        totalActions++;
      }

      const finalChipSum = state.players.reduce((acc, p) => acc + p.chips, 0) + state.pot;
      expect(finalChipSum).toBe(expectedChips);
      expect(state.pot).toBe(0);
      completedMatches++;
    }

    expect(completedMatches).toBe(1000);
    expect(totalActions).toBeGreaterThan(10000);
  }, 60000);
});

describe('AI difficulty & persona behavior', () => {
  it('master AI chases -1 outs when busted by 1 in a -1 rich deck and big pot', () => {
    const base = createMatch(
      {
        playerCount: 3,
        startingChips: 30,
        difficulty: 'master',
        endMode: 'last_standing',
        selectedPersonas: ['calculator', 'cautious'],
      },
      createSeededRng(202),
    );

    const state: GameState = {
      ...base,
      phase: 'HIT_STAY',
      limit: 8,
      pot: 12,
      ante: 1,
      activeTurnPlayerId: base.players[1].id,
      players: [
        {
          ...base.players[0],
          hand: [makeCard('p0-1', 6, true), makeCard('p0-2', 5, true), makeCard('p0-3', 4, true)],
        },
        {
          ...base.players[1],
          persona: 'calculator',
          hand: [makeCard('p1-1', 7, true), makeCard('p1-2', 1, false), makeCard('p1-3', 1, false)], // sum = 9 (over by 1)
        },
        {
          ...base.players[2],
          hand: [makeCard('p2-1', 5, true), makeCard('p2-2', 6, true), makeCard('p2-3', 4, true)],
        },
      ],
    };

    const decision = chooseAiHitOrStay(state, base.players[1].id, createSeededRng(1));
    expect(decision).toBe('HIT');
  });

  it('always stays at exact limit', () => {
    const base = createMatch(
      { playerCount: 3, startingChips: 30, difficulty: 'master', endMode: 'last_standing' },
      createSeededRng(303),
    );
    const state: GameState = {
      ...base,
      phase: 'HIT_STAY',
      limit: 8,
      players: base.players.map((p, idx) =>
        idx === 1
          ? { ...p, hand: [makeCard('x', 5, true), makeCard('y', 2, false), makeCard('z', 1, false)] }
          : p,
      ),
    };
    expect(chooseAiHitOrStay(state, base.players[1].id, createSeededRng(5))).toBe('STAY');
  });

  it('never returns an illegal bet action when facing zero-chip cap', () => {
    const base = createMatch(
      { playerCount: 3, startingChips: 30, difficulty: 'master', endMode: 'last_standing' },
      createSeededRng(404),
    );
    const state: GameState = {
      ...base,
      phase: 'BETTING_1',
      currentBet: 5,
      players: base.players.map((p, idx) =>
        idx === 1
          ? { ...p, persona: 'aggressive', chips: 0, committedThisRound: 5 }
          : { ...p, committedThisRound: 5 },
      ),
    };
    const act = chooseAiBetAction(state, base.players[1].id, createSeededRng(9));
    expect(act.type).toBe('BET_CHECK');
  });

  it('gives 0 win probability and always folds a mathematically dead hand in BETTING_2 (including aggressive & easy)', () => {
    const difficulties: Difficulty[] = ['easy', 'normal', 'master'];
    for (const difficulty of difficulties) {
      const base = createMatch(
        {
          playerCount: 3,
          startingChips: 30,
          difficulty,
          endMode: 'last_standing',
          selectedPersonas: ['aggressive', 'cautious'],
        },
        createSeededRng(505),
      );
      const state: GameState = {
        ...base,
        phase: 'BETTING_2',
        limit: 8,
        pot: 50,
        currentBet: 2,
        activeTurnPlayerId: base.players[1].id,
        players: [
          {
            ...base.players[0],
            committedThisRound: 2,
            stayed: true,
            hand: [makeCard('p0-1', 4, true), makeCard('p0-2', 3, true), makeCard('p0-3', 1, true)], // revealed 8, 0% bust
          },
          {
            ...base.players[1],
            persona: 'aggressive',
            committedThisRound: 1, // toCall = 1 -> potOdds = 1/51 ≈ 0.0196 (< 0.06!)
            stayed: true,
            hand: [makeCard('p1-1', 7, true), makeCard('p1-2', 5, false), makeCard('p1-3', 1, false)], // sum = 13 (busted)
          },
          {
            ...base.players[2],
            folded: true,
            hand: [makeCard('p2-1', 2, true), makeCard('p2-2', 1, false), makeCard('p2-3', 1, false)],
          },
        ],
      };

      expect(estimateWinProbability(state, base.players[1].id, difficulty)).toBe(0);
      for (let seed = 0; seed < 30; seed++) {
        const act = chooseAiBetAction(state, base.players[1].id, createSeededRng(seed + 1));
        expect(act.type).toBe('BET_FOLD');
      }
    }
  });

  it('applies bounded, monotonic finite-deck correlation adjustment for 5-player master AI and preserves dead-hand 0', () => {
    const base = createMatch(
      {
        playerCount: 5,
        startingChips: 30,
        difficulty: 'master',
        endMode: 'last_standing',
      },
      createSeededRng(707),
    );

    const build5p = (myCards: Card[], opp0AllRevealedSafe = false): GameState => ({
      ...base,
      phase: 'BETTING_2',
      limit: 8,
      pot: 40,
      currentBet: 2,
      activeTurnPlayerId: base.players[1].id,
      players: base.players.map((p, idx) => {
        if (idx === 1) {
          return {
            ...p,
            persona: 'aggressive',
            committedThisRound: 1,
            stayed: true,
            hand: myCards,
          };
        }
        if (idx === 0 && opp0AllRevealedSafe) {
          return {
            ...p,
            committedThisRound: 2,
            stayed: true,
            hand: [makeCard('o0-1', 4, true), makeCard('o0-2', 3, true), makeCard('o0-3', 1, true)],
          };
        }
        return {
          ...p,
          committedThisRound: 2,
          stayed: true,
          hand: [
            makeCard(`o${idx}-1`, 3, true),
            makeCard(`o${idx}-2`, 2, false),
            makeCard(`o${idx}-3`, 1, false),
          ],
        };
      }),
    });

    const pLow = estimateWinProbability(
      build5p([makeCard('m1', 1, true), makeCard('m2', 1, false), makeCard('m3', 1, false)]),
      base.players[1].id,
      'master',
    );
    const pMid = estimateWinProbability(
      build5p([makeCard('m1', 3, true), makeCard('m2', 2, false), makeCard('m3', 1, false)]),
      base.players[1].id,
      'master',
    );
    const pHigh = estimateWinProbability(
      build5p([makeCard('m1', 4, true), makeCard('m2', 3, false), makeCard('m3', 1, false)]),
      base.players[1].id,
      'master',
    );

    expect(pLow).toBeGreaterThanOrEqual(0);
    expect(pHigh).toBeLessThanOrEqual(1);
    expect(pLow).toBeLessThan(pMid);
    expect(pMid).toBeLessThan(pHigh);

    // Dead hand in 5-player BETTING_2 still returns exact 0 and always folds
    const dead5p = build5p(
      [makeCard('d1', 7, true), makeCard('d2', 5, false), makeCard('d3', 1, false)],
      true,
    );
    expect(estimateWinProbability(dead5p, base.players[1].id, 'master')).toBe(0);
    for (let seed = 0; seed < 20; seed++) {
      expect(chooseAiBetAction(dead5p, base.players[1].id, createSeededRng(seed + 1)).type).toBe(
        'BET_FOLD',
      );
    }
  });
});
