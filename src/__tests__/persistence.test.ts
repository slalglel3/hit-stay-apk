import { describe, expect, it } from 'vitest';
import type { GameState, RoundLogEntry } from '../game/types';
import {
  ACTIVE_MATCH_KEY,
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  MAX_RECENT_LOGS,
  SETTINGS_KEY,
  STATS_KEY,
  type StorageLike,
  isSpectatingRound,
  loadActiveMatch,
  loadSettings,
  loadStats,
  recordMatchEndStats,
  recordRoundStats,
  resetStats,
  saveActiveMatch,
  saveSettings,
  saveStats,
} from '../storage/persistence';
import { setSoundEnabled, soundSynth, triggerHaptic } from '../audio/soundSynth';

class MockStorage implements StorageLike {
  private map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  dump(): Map<string, string> {
    return this.map;
  }
}

function makeSampleState(overrides?: Partial<GameState>): GameState {
  return {
    version: 1,
    config: {
      playerCount: 4,
      startingChips: 30,
      difficulty: 'normal',
      endMode: 'last_standing',
      selectedPersonas: ['calculator', 'bluffer', 'cautious'],
    },
    roundNumber: 3,
    ante: 1,
    limit: 9,
    pot: 0,
    currentBet: 4,
    firstPlayerId: 'p0',
    activeTurnPlayerId: null,
    phase: 'SHOWDOWN',
    deck: [
      { id: 'c-1-0', value: 1, revealed: false, source: 'initial' },
      { id: 'c--1-0', value: -1, revealed: false, source: 'initial' },
    ],
    players: [
      {
        id: 'p0',
        name: '나',
        isHuman: true,
        seatIndex: 0,
        chips: 34,
        eliminated: false,
        folded: false,
        stayed: true,
        hand: [
          { id: 'c-5-0', value: 5, revealed: true, source: 'initial' },
          { id: 'c-3-0', value: 3, revealed: false, source: 'initial' },
          { id: 'c-1-1', value: 1, revealed: false, source: 'initial' },
        ],
        committedThisRound: 4,
        actedThisBetting: true,
      },
      {
        id: 'p1',
        name: '이성',
        isHuman: false,
        persona: 'calculator',
        seatIndex: 1,
        chips: 28,
        eliminated: false,
        folded: false,
        stayed: true,
        hand: [
          { id: 'c-4-0', value: 4, revealed: true, source: 'initial' },
          { id: 'c-2-0', value: 2, revealed: false, source: 'initial' },
          { id: 'c-2-1', value: 2, revealed: false, source: 'initial' },
        ],
        committedThisRound: 4,
        actedThisBetting: true,
      },
      {
        id: 'p2',
        name: '여우',
        isHuman: false,
        persona: 'bluffer',
        seatIndex: 2,
        chips: 29,
        eliminated: false,
        folded: true,
        stayed: false,
        hand: [
          { id: 'c-6-0', value: 6, revealed: true, source: 'initial' },
          { id: 'c-1-2', value: 1, revealed: false, source: 'initial' },
          { id: 'c-1-3', value: 1, revealed: false, source: 'initial' },
        ],
        committedThisRound: 1,
        actedThisBetting: true,
      },
      {
        id: 'p3',
        name: '방패',
        isHuman: false,
        persona: 'cautious',
        seatIndex: 3,
        chips: 29,
        eliminated: false,
        folded: false,
        stayed: true,
        hand: [
          { id: 'c-7-0', value: 7, revealed: true, source: 'initial' },
          { id: 'c-3-1', value: 3, revealed: false, source: 'initial' },
          { id: 'c-1-4', value: 1, revealed: false, source: 'initial' },
        ],
        committedThisRound: 4,
        actedThisBetting: true,
      },
    ],
    lastShowdown: {
      reason: 'best_hand',
      winners: [{ playerId: 'p0', name: '나', payout: 13, remainderBonus: 0 }],
      rankings: [
        {
          playerId: 'p0',
          name: '나',
          folded: false,
          cards: [
            { id: 'c-5-0', value: 5, revealed: true, source: 'initial' },
            { id: 'c-3-0', value: 3, revealed: false, source: 'initial' },
            { id: 'c-1-1', value: 1, revealed: false, source: 'initial' },
          ],
          sum: 9,
          cardCount: 3,
          isBust: false,
          diffFromLimit: 0,
          payout: 13,
        },
      ],
      potDistributed: 13,
    },
    roundStartHumanChips: 25,
    logs: [
      {
        roundNumber: 3,
        ante: 1,
        limit: 9,
        pot: 13,
        reason: 'best_hand',
        winnerNames: ['나'],
        humanDelta: 9,
        humanSum: 9,
        humanBust: false,
        humanFolded: false,
      },
    ],
    lastActionToast: { playerId: 'p0', text: '승리!', seq: 7 },
    ...overrides,
  };
}

function makeLogEntry(roundNumber: number, overrides?: Partial<RoundLogEntry>): RoundLogEntry {
  return {
    roundNumber,
    ante: 1 + Math.floor((roundNumber - 1) / 10),
    limit: 8,
    pot: 10,
    reason: 'best_hand',
    winnerNames: ['나'],
    humanDelta: 6,
    humanSum: 8,
    humanBust: false,
    humanFolded: false,
    ...overrides,
  };
}

describe('persistence: active match', () => {
  it('round-trips a valid GameState and clears when saved as null', () => {
    const store = new MockStorage();
    const state = makeSampleState();

    expect(loadActiveMatch(store)).toBeNull();
    expect(saveActiveMatch(state, store)).toBe(true);
    expect(loadActiveMatch(store)).toEqual(state);

    expect(saveActiveMatch(null, store)).toBe(true);
    expect(loadActiveMatch(store)).toBeNull();
  });

  it('returns null for corrupt JSON, wrong version, or invalid fields', () => {
    const store = new MockStorage();

    store.setItem(ACTIVE_MATCH_KEY, '{not valid json');
    expect(loadActiveMatch(store)).toBeNull();

    store.setItem(ACTIVE_MATCH_KEY, JSON.stringify({ ...makeSampleState(), version: 2 }));
    expect(loadActiveMatch(store)).toBeNull();

    store.setItem(ACTIVE_MATCH_KEY, JSON.stringify({ ...makeSampleState(), limit: 99 }));
    expect(loadActiveMatch(store)).toBeNull();

    store.setItem(
      ACTIVE_MATCH_KEY,
      JSON.stringify({
        ...makeSampleState(),
        deck: [{ id: 'bad', value: 42, revealed: false, source: 'initial' }],
      }),
    );
    expect(loadActiveMatch(store)).toBeNull();

    store.setItem(ACTIVE_MATCH_KEY, JSON.stringify([1, 2, 3]));
    expect(loadActiveMatch(store)).toBeNull();
  });
});

describe('persistence: settings', () => {
  it('round-trips valid settings and falls back on corruption/version mismatch/invalid fields', () => {
    const store = new MockStorage();
    expect(loadSettings(store)).toEqual(DEFAULT_SETTINGS);

    const custom = {
      ...DEFAULT_SETTINGS,
      soundEnabled: false,
      hapticsEnabled: false,
      aiSpeed: 'fast' as const,
      showProbInCounter: true,
      defaultPlayerCount: 5 as const,
      defaultChips: 50 as const,
      defaultDifficulty: 'master' as const,
      defaultEndMode: 'first_bust_out' as const,
    };
    expect(saveSettings(custom, store)).toBe(true);
    expect(loadSettings(store)).toEqual(custom);

    store.setItem(SETTINGS_KEY, 'corrupt{{{');
    expect(loadSettings(store)).toEqual(DEFAULT_SETTINGS);

    store.setItem(SETTINGS_KEY, JSON.stringify({ ...custom, version: 99 }));
    expect(loadSettings(store)).toEqual(DEFAULT_SETTINGS);

    store.setItem(SETTINGS_KEY, JSON.stringify({ ...custom, defaultPlayerCount: 7 }));
    expect(loadSettings(store)).toEqual(DEFAULT_SETTINGS);

    store.setItem(SETTINGS_KEY, JSON.stringify({ ...custom, defaultChips: 100 }));
    expect(loadSettings(store)).toEqual(DEFAULT_SETTINGS);

    store.setItem(SETTINGS_KEY, JSON.stringify({ ...custom, aiSpeed: 'turbo' }));
    expect(loadSettings(store)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('persistence: stats & aggregation', () => {
  it('round-trips stats, handles reset, and falls back on corrupt/invalid data', () => {
    const store = new MockStorage();
    expect(loadStats(store)).toEqual(DEFAULT_STATS);

    const s1 = recordRoundStats(
      DEFAULT_STATS,
      makeSampleState(),
      makeLogEntry(1, { humanDelta: 9, humanBust: false }),
    );
    expect(saveStats(s1, store)).toBe(true);
    expect(loadStats(store)).toEqual(s1);

    const reset = resetStats(store);
    expect(reset).toEqual(DEFAULT_STATS);
    expect(loadStats(store)).toEqual(DEFAULT_STATS);

    store.setItem(STATS_KEY, 'not-json');
    expect(loadStats(store)).toEqual(DEFAULT_STATS);

    store.setItem(STATS_KEY, JSON.stringify({ ...DEFAULT_STATS, version: 2 }));
    expect(loadStats(store)).toEqual(DEFAULT_STATS);

    store.setItem(STATS_KEY, JSON.stringify({ ...DEFAULT_STATS, totalWins: -3 }));
    expect(loadStats(store)).toEqual(DEFAULT_STATS);

    store.setItem(
      STATS_KEY,
      JSON.stringify({
        ...DEFAULT_STATS,
        byDifficulty: { easy: { matches: 0, wins: 0, rounds: 0, busts: 0 } },
      }),
    );
    expect(loadStats(store)).toEqual(DEFAULT_STATS);
  });

  it('caps recentLogs at 50 entries rolling chronologically', () => {
    let stats = DEFAULT_STATS;
    const state = makeSampleState();

    for (let r = 1; r <= 65; r++) {
      stats = recordRoundStats(stats, state, makeLogEntry(r));
    }

    expect(stats.totalRounds).toBe(65);
    expect(stats.recentLogs).toHaveLength(MAX_RECENT_LOGS);
    expect(stats.recentLogs[0].roundNumber).toBe(16);
    expect(stats.recentLogs[MAX_RECENT_LOGS - 1].roundNumber).toBe(65);

    const store = new MockStorage();
    saveStats({ ...stats, recentLogs: Array.from({ length: 70 }, (_, i) => makeLogEntry(i + 1)) }, store);
    const loaded = loadStats(store);
    expect(loaded.recentLogs).toHaveLength(MAX_RECENT_LOGS);
    expect(loaded.recentLogs[0].roundNumber).toBe(21);
    expect(loaded.recentLogs[MAX_RECENT_LOGS - 1].roundNumber).toBe(70);
  });

  it('aggregates rounds, busts, bestSinglePot, matches, and wins per difficulty immutably', () => {
    const base = DEFAULT_STATS;
    const easyState = makeSampleState({
      config: { ...makeSampleState().config, difficulty: 'easy' },
      lastShowdown: {
        reason: 'best_hand',
        winners: [{ playerId: 'p0', name: '나', payout: 12, remainderBonus: 0 }],
        rankings: [],
        potDistributed: 12,
      },
    });
    const masterLoseState = makeSampleState({
      config: { ...makeSampleState().config, difficulty: 'master' },
      lastShowdown: {
        reason: 'best_hand',
        winners: [{ playerId: 'p1', name: '이성', payout: 20, remainderBonus: 0 }],
        rankings: [],
        potDistributed: 20,
      },
    });
    const masterWinState = makeSampleState({
      config: { ...makeSampleState().config, difficulty: 'master' },
      lastShowdown: {
        reason: 'best_hand',
        winners: [{ playerId: 'p0', name: '나', payout: 24, remainderBonus: 0 }],
        rankings: [],
        potDistributed: 24,
      },
    });

    let stats = recordRoundStats(base, easyState, makeLogEntry(1, { humanBust: false, humanDelta: 8 }));
    stats = recordRoundStats(stats, masterLoseState, makeLogEntry(2, { humanBust: true, humanDelta: -5 }));
    stats = recordRoundStats(stats, masterWinState, makeLogEntry(3, { humanBust: false, humanDelta: 15 }));
    stats = recordMatchEndStats(stats, easyState, true);
    stats = recordMatchEndStats(stats, masterLoseState, false);
    stats = recordMatchEndStats(stats, masterWinState, true);

    // Original stats object remains untouched
    expect(base.totalRounds).toBe(0);
    expect(base.totalMatches).toBe(0);
    expect(base.recentLogs).toHaveLength(0);

    expect(stats.totalRounds).toBe(3);
    expect(stats.totalBusts).toBe(1);
    // bestSinglePot tracks net profit (max humanDelta): 8, -5->0, 15 => 15
    expect(stats.bestSinglePot).toBe(15);
    expect(stats.totalMatches).toBe(3);
    expect(stats.totalWins).toBe(2);

    expect(stats.byDifficulty.easy).toEqual({ matches: 1, wins: 1, rounds: 1, busts: 0 });
    expect(stats.byDifficulty.normal).toEqual({ matches: 0, wins: 0, rounds: 0, busts: 0 });
    expect(stats.byDifficulty.master).toEqual({ matches: 2, wins: 1, rounds: 2, busts: 1 });
  });

  it('tracks bestSinglePot as net profit (never gross payout on small win or loss)', () => {
    const raiseWinState = makeSampleState({
      lastShowdown: {
        reason: 'all_folded',
        winners: [{ playerId: 'p0', name: '나', payout: 33, remainderBonus: 0 }],
        rankings: [],
        potDistributed: 33,
      },
    });
    const splitLossState = makeSampleState({
      lastShowdown: {
        reason: 'tie_split',
        winners: [{ playerId: 'p0', name: '나', payout: 6, remainderBonus: 0 }],
        rankings: [],
        potDistributed: 12,
      },
    });

    // Raised 30 to win +3 -> bestSinglePot should be 3, NOT 33
    const s1 = recordRoundStats(DEFAULT_STATS, raiseWinState, makeLogEntry(1, { humanDelta: 3, pot: 33 }));
    expect(s1.bestSinglePot).toBe(3);

    // Lost chips in split -> net profit 0, must not raise bestSinglePot
    const s2 = recordRoundStats(s1, splitLossState, makeLogEntry(2, { humanDelta: -4, pot: 12 }));
    expect(s2.bestSinglePot).toBe(3);
    const sLossOnly = recordRoundStats(DEFAULT_STATS, splitLossState, makeLogEntry(2, { humanDelta: -4, pot: 12 }));
    expect(sLossOnly.bestSinglePot).toBe(0);
  });

  it('identifies post-elimination spectating rounds while keeping the bust-out round counted', () => {
    const bustOutRoundState = makeSampleState({
      roundStartHumanChips: 3,
      players: makeSampleState().players.map((p) => (p.isHuman ? { ...p, chips: 0, eliminated: false } : p)),
    });
    expect(
      isSpectatingRound(
        bustOutRoundState,
        makeLogEntry(4, { humanDelta: -3, humanSum: 11, humanBust: true }),
      ),
    ).toBe(false);

    const spectatingState = makeSampleState({
      roundStartHumanChips: 0,
      players: makeSampleState().players.map((p) => (p.isHuman ? { ...p, chips: 0, eliminated: true, hand: [] } : p)),
    });
    expect(
      isSpectatingRound(
        spectatingState,
        makeLogEntry(5, { humanDelta: 0, humanSum: 0, humanBust: false, humanFolded: true }),
      ),
    ).toBe(true);
  });

  it('handles throwing storage gracefully', () => {
    const broken: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };

    expect(loadActiveMatch(broken)).toBeNull();
    expect(saveActiveMatch(makeSampleState(), broken)).toBe(false);
    expect(loadStats(broken)).toEqual(DEFAULT_STATS);
    expect(saveStats(DEFAULT_STATS, broken)).toBe(false);
    expect(loadSettings(broken)).toEqual(DEFAULT_SETTINGS);
    expect(saveSettings(DEFAULT_SETTINGS, broken)).toBe(false);
  });
});

describe('soundSynth & triggerHaptic safety in Node', () => {
  it('executes every sound method and haptic call safely without window/navigator.vibrate', () => {
    expect(() => {
      setSoundEnabled(true);
      soundSynth.unlock();
      soundSynth.playButtonTap();
      soundSynth.playCardDeal();
      soundSynth.playDieRoll();
      soundSynth.playChipClick();
      soundSynth.playHit();
      soundSynth.playStay();
      soundSynth.playFold();
      soundSynth.playBust();
      soundSynth.playWin();
      soundSynth.playLose();
      setSoundEnabled(false);
      soundSynth.playWin();
      triggerHaptic(20, true);
      triggerHaptic([10, 20, 30], false);
    }).not.toThrow();
  });
});
