import type {
  Card,
  CardValue,
  Difficulty,
  GameState,
  MatchConfig,
  MatchEndMode,
  Persona,
  PlayerState,
  RoundLogEntry,
  RoundPhase,
  ShowdownResult,
} from '../game/types';

export const ACTIVE_MATCH_KEY = 'hitstay.activeMatch.v1';
export const STATS_KEY = 'hitstay.stats.v1';
export const SETTINGS_KEY = 'hitstay.settings.v1';
export const MAX_RECENT_LOGS = 50;

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface DifficultyStats {
  matches: number;
  wins: number;
  rounds: number;
  busts: number;
}

export interface PlayerStats {
  version: 1;
  totalMatches: number;
  totalWins: number;
  totalRounds: number;
  totalBusts: number;
  bestSinglePot: number;
  byDifficulty: Record<Difficulty, DifficultyStats>;
  recentLogs: RoundLogEntry[];
}

export interface AppSettings {
  version: 1;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  aiSpeed: 'normal' | 'fast';
  showProbInCounter: boolean;
  defaultPlayerCount: 3 | 4 | 5;
  defaultChips: 15 | 30 | 50;
  defaultDifficulty: Difficulty;
  defaultEndMode: MatchEndMode;
}

export const DEFAULT_SETTINGS: AppSettings = {
  version: 1,
  soundEnabled: true,
  hapticsEnabled: true,
  aiSpeed: 'normal',
  showProbInCounter: false,
  defaultPlayerCount: 4,
  defaultChips: 30,
  defaultDifficulty: 'normal',
  defaultEndMode: 'last_standing',
};

export const DEFAULT_STATS: PlayerStats = {
  version: 1,
  totalMatches: 0,
  totalWins: 0,
  totalRounds: 0,
  totalBusts: 0,
  bestSinglePot: 0,
  byDifficulty: {
    easy: { matches: 0, wins: 0, rounds: 0, busts: 0 },
    normal: { matches: 0, wins: 0, rounds: 0, busts: 0 },
    master: { matches: 0, wins: 0, rounds: 0, busts: 0 },
  },
  recentLogs: [],
};

const VALID_CARD_VALUES = new Set<number>([-1, 1, 2, 3, 4, 5, 6, 7]);
const VALID_DIFFICULTIES = new Set<string>(['easy', 'normal', 'master']);
const VALID_PERSONAS = new Set<string>(['calculator', 'bluffer', 'cautious', 'aggressive']);
const VALID_END_MODES = new Set<string>(['last_standing', 'first_bust_out']);
const VALID_PHASES = new Set<string>([
  'CHOOSE_REVEAL',
  'BETTING_1',
  'HIT_STAY',
  'BETTING_2',
  'SHOWDOWN',
  'MATCH_END',
]);
const VALID_REASONS = new Set<string>(['all_folded', 'all_bust', 'best_hand', 'tie_split']);
const VALID_PLAYER_COUNTS = new Set<number>([3, 4, 5]);
const VALID_CHIPS = new Set<number>([15, 30, 50]);

function createDefaultSettings(): AppSettings {
  return { ...DEFAULT_SETTINGS };
}

function createDefaultStats(): PlayerStats {
  return {
    version: 1,
    totalMatches: 0,
    totalWins: 0,
    totalRounds: 0,
    totalBusts: 0,
    bestSinglePot: 0,
    byDifficulty: {
      easy: { matches: 0, wins: 0, rounds: 0, busts: 0 },
      normal: { matches: 0, wins: 0, rounds: 0, busts: 0 },
      master: { matches: 0, wins: 0, rounds: 0, busts: 0 },
    },
    recentLogs: [],
  };
}

function resolveStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
    return null;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return isFiniteNumber(value) && Number.isInteger(value) && value >= 0;
}

function isCardValue(value: unknown): value is CardValue {
  return isFiniteNumber(value) && VALID_CARD_VALUES.has(value);
}

function isCard(value: unknown): value is Card {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    isCardValue(value.value) &&
    typeof value.revealed === 'boolean' &&
    (value.source === 'initial' || value.source === 'hit')
  );
}

function isDifficulty(value: unknown): value is Difficulty {
  return typeof value === 'string' && VALID_DIFFICULTIES.has(value);
}

function isPersona(value: unknown): value is Persona {
  return typeof value === 'string' && VALID_PERSONAS.has(value);
}

function isMatchEndMode(value: unknown): value is MatchEndMode {
  return typeof value === 'string' && VALID_END_MODES.has(value);
}

function isRoundPhase(value: unknown): value is RoundPhase {
  return typeof value === 'string' && VALID_PHASES.has(value);
}

function isMatchConfig(value: unknown): value is MatchConfig {
  if (!isRecord(value)) return false;
  if (!isFiniteNumber(value.playerCount) || !VALID_PLAYER_COUNTS.has(value.playerCount)) {
    return false;
  }
  if (!isFiniteNumber(value.startingChips) || !VALID_CHIPS.has(value.startingChips)) {
    return false;
  }
  if (!isDifficulty(value.difficulty) || !isMatchEndMode(value.endMode)) {
    return false;
  }
  if (value.selectedPersonas !== undefined) {
    if (!Array.isArray(value.selectedPersonas) || !value.selectedPersonas.every(isPersona)) {
      return false;
    }
  }
  return true;
}

function isPlayerState(value: unknown): value is PlayerState {
  if (!isRecord(value)) return false;
  if (
    typeof value.id !== 'string' ||
    value.id.length === 0 ||
    typeof value.name !== 'string' ||
    typeof value.isHuman !== 'boolean' ||
    !isNonNegativeInt(value.seatIndex) ||
    !isNonNegativeInt(value.chips) ||
    typeof value.eliminated !== 'boolean' ||
    typeof value.folded !== 'boolean' ||
    typeof value.stayed !== 'boolean' ||
    !Array.isArray(value.hand) ||
    !value.hand.every(isCard) ||
    !isNonNegativeInt(value.committedThisRound) ||
    typeof value.actedThisBetting !== 'boolean'
  ) {
    return false;
  }
  if (value.persona !== undefined && !isPersona(value.persona)) {
    return false;
  }
  return true;
}

function isRoundLogEntry(value: unknown): value is RoundLogEntry {
  if (!isRecord(value)) return false;
  return (
    isNonNegativeInt(value.roundNumber) &&
    isNonNegativeInt(value.ante) &&
    isFiniteNumber(value.limit) &&
    isNonNegativeInt(value.pot) &&
    typeof value.reason === 'string' &&
    VALID_REASONS.has(value.reason) &&
    Array.isArray(value.winnerNames) &&
    value.winnerNames.every((n) => typeof n === 'string') &&
    isFiniteNumber(value.humanDelta) &&
    isFiniteNumber(value.humanSum) &&
    typeof value.humanBust === 'boolean' &&
    typeof value.humanFolded === 'boolean'
  );
}

function isShowdownResult(value: unknown): value is ShowdownResult {
  if (!isRecord(value)) return false;
  if (
    typeof value.reason !== 'string' ||
    !VALID_REASONS.has(value.reason) ||
    !isNonNegativeInt(value.potDistributed) ||
    !Array.isArray(value.winners) ||
    !Array.isArray(value.rankings)
  ) {
    return false;
  }
  const winnersValid = value.winners.every(
    (w) =>
      isRecord(w) &&
      typeof w.playerId === 'string' &&
      typeof w.name === 'string' &&
      isNonNegativeInt(w.payout) &&
      isNonNegativeInt(w.remainderBonus),
  );
  const rankingsValid = value.rankings.every(
    (r) =>
      isRecord(r) &&
      typeof r.playerId === 'string' &&
      typeof r.name === 'string' &&
      typeof r.folded === 'boolean' &&
      Array.isArray(r.cards) &&
      r.cards.every(isCard) &&
      isFiniteNumber(r.sum) &&
      isNonNegativeInt(r.cardCount) &&
      typeof r.isBust === 'boolean' &&
      isFiniteNumber(r.diffFromLimit) &&
      isNonNegativeInt(r.payout),
  );
  return winnersValid && rankingsValid;
}

function isValidGameState(value: unknown): value is GameState {
  if (!isRecord(value)) return false;
  if (value.version !== 1) return false;
  if (!isMatchConfig(value.config)) return false;
  if (
    !isNonNegativeInt(value.roundNumber) ||
    value.roundNumber < 1 ||
    !isNonNegativeInt(value.ante) ||
    value.ante < 1 ||
    !isFiniteNumber(value.limit) ||
    value.limit < 5 ||
    value.limit > 12 ||
    !isNonNegativeInt(value.pot) ||
    !isNonNegativeInt(value.currentBet) ||
    typeof value.firstPlayerId !== 'string' ||
    value.firstPlayerId.length === 0 ||
    !(value.activeTurnPlayerId === null || typeof value.activeTurnPlayerId === 'string') ||
    !isRoundPhase(value.phase) ||
    !Array.isArray(value.deck) ||
    !value.deck.every(isCard) ||
    !Array.isArray(value.players) ||
    value.players.length < 3 ||
    value.players.length > 5 ||
    !value.players.every(isPlayerState) ||
    !isNonNegativeInt(value.roundStartHumanChips) ||
    !Array.isArray(value.logs) ||
    !value.logs.every(isRoundLogEntry)
  ) {
    return false;
  }
  if (value.lastShowdown !== null && !isShowdownResult(value.lastShowdown)) {
    return false;
  }
  if (value.lastActionToast !== null) {
    if (
      !isRecord(value.lastActionToast) ||
      typeof value.lastActionToast.playerId !== 'string' ||
      typeof value.lastActionToast.text !== 'string' ||
      !isFiniteNumber(value.lastActionToast.seq)
    ) {
      return false;
    }
  }
  return true;
}

function isDifficultyStats(value: unknown): value is DifficultyStats {
  if (!isRecord(value)) return false;
  return (
    isNonNegativeInt(value.matches) &&
    isNonNegativeInt(value.wins) &&
    isNonNegativeInt(value.rounds) &&
    isNonNegativeInt(value.busts)
  );
}

function isValidStats(value: unknown): value is PlayerStats {
  if (!isRecord(value)) return false;
  if (value.version !== 1) return false;
  if (
    !isNonNegativeInt(value.totalMatches) ||
    !isNonNegativeInt(value.totalWins) ||
    !isNonNegativeInt(value.totalRounds) ||
    !isNonNegativeInt(value.totalBusts) ||
    !isNonNegativeInt(value.bestSinglePot) ||
    !isRecord(value.byDifficulty) ||
    !isDifficultyStats(value.byDifficulty.easy) ||
    !isDifficultyStats(value.byDifficulty.normal) ||
    !isDifficultyStats(value.byDifficulty.master) ||
    !Array.isArray(value.recentLogs) ||
    !value.recentLogs.every(isRoundLogEntry)
  ) {
    return false;
  }
  return true;
}

function isValidSettings(value: unknown): value is AppSettings {
  if (!isRecord(value)) return false;
  if (value.version !== 1) return false;
  return (
    typeof value.soundEnabled === 'boolean' &&
    typeof value.hapticsEnabled === 'boolean' &&
    (value.aiSpeed === 'normal' || value.aiSpeed === 'fast') &&
    typeof value.showProbInCounter === 'boolean' &&
    isFiniteNumber(value.defaultPlayerCount) &&
    VALID_PLAYER_COUNTS.has(value.defaultPlayerCount) &&
    isFiniteNumber(value.defaultChips) &&
    VALID_CHIPS.has(value.defaultChips) &&
    isDifficulty(value.defaultDifficulty) &&
    isMatchEndMode(value.defaultEndMode)
  );
}

export function loadActiveMatch(storage?: StorageLike): GameState | null {
  const store = resolveStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(ACTIVE_MATCH_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isValidGameState(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveActiveMatch(state: GameState | null, storage?: StorageLike): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    if (state === null) {
      store.removeItem(ACTIVE_MATCH_KEY);
    } else {
      store.setItem(ACTIVE_MATCH_KEY, JSON.stringify(state));
    }
    return true;
  } catch {
    return false;
  }
}

export function loadStats(storage?: StorageLike): PlayerStats {
  const store = resolveStorage(storage);
  if (!store) return createDefaultStats();
  try {
    const raw = store.getItem(STATS_KEY);
    if (!raw) return createDefaultStats();
    const parsed: unknown = JSON.parse(raw);
    if (!isValidStats(parsed)) return createDefaultStats();
    return {
      ...parsed,
      byDifficulty: {
        easy: { ...parsed.byDifficulty.easy },
        normal: { ...parsed.byDifficulty.normal },
        master: { ...parsed.byDifficulty.master },
      },
      recentLogs: parsed.recentLogs.slice(-MAX_RECENT_LOGS),
    };
  } catch {
    return createDefaultStats();
  }
}

export function saveStats(stats: PlayerStats, storage?: StorageLike): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    const capped: PlayerStats = {
      ...stats,
      version: 1,
      recentLogs: stats.recentLogs.slice(-MAX_RECENT_LOGS),
    };
    store.setItem(STATS_KEY, JSON.stringify(capped));
    return true;
  } catch {
    return false;
  }
}

export function resetStats(storage?: StorageLike): PlayerStats {
  const fresh = createDefaultStats();
  saveStats(fresh, storage);
  return fresh;
}

export function loadSettings(storage?: StorageLike): AppSettings {
  const store = resolveStorage(storage);
  if (!store) return createDefaultSettings();
  try {
    const raw = store.getItem(SETTINGS_KEY);
    if (!raw) return createDefaultSettings();
    const parsed: unknown = JSON.parse(raw);
    if (!isValidSettings(parsed)) return createDefaultSettings();
    return { ...parsed };
  } catch {
    return createDefaultSettings();
  }
}

export function saveSettings(settings: AppSettings, storage?: StorageLike): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    store.setItem(SETTINGS_KEY, JSON.stringify({ ...settings, version: 1 }));
    return true;
  } catch {
    return false;
  }
}

export function isSpectatingRound(state: GameState, entry: RoundLogEntry): boolean {
  const human = state.players.find((p) => p.isHuman);
  if (!human) return false;
  return (
    human.eliminated &&
    state.roundStartHumanChips === 0 &&
    entry.humanDelta === 0 &&
    entry.humanSum === 0
  );
}

export function recordRoundStats(
  stats: PlayerStats,
  state: GameState,
  entry: RoundLogEntry,
): PlayerStats {
  const diff = state.config.difficulty;
  const prevDiff = stats.byDifficulty[diff];
  // Track net profit (entry.humanDelta) so huge raises winning small blinds or losing ties
  // never inflate bestSinglePot (key name preserved for version: 1 save compatibility).
  const netProfit = Math.max(0, entry.humanDelta);

  const nextRecentLogs = [...stats.recentLogs, { ...entry, winnerNames: [...entry.winnerNames] }].slice(
    -MAX_RECENT_LOGS,
  );

  return {
    version: 1,
    totalMatches: stats.totalMatches,
    totalWins: stats.totalWins,
    totalRounds: stats.totalRounds + 1,
    totalBusts: stats.totalBusts + (entry.humanBust ? 1 : 0),
    bestSinglePot: Math.max(stats.bestSinglePot, netProfit),
    byDifficulty: {
      easy: diff === 'easy'
        ? { ...prevDiff, rounds: prevDiff.rounds + 1, busts: prevDiff.busts + (entry.humanBust ? 1 : 0) }
        : { ...stats.byDifficulty.easy },
      normal: diff === 'normal'
        ? { ...prevDiff, rounds: prevDiff.rounds + 1, busts: prevDiff.busts + (entry.humanBust ? 1 : 0) }
        : { ...stats.byDifficulty.normal },
      master: diff === 'master'
        ? { ...prevDiff, rounds: prevDiff.rounds + 1, busts: prevDiff.busts + (entry.humanBust ? 1 : 0) }
        : { ...stats.byDifficulty.master },
    },
    recentLogs: nextRecentLogs,
  };
}

export function recordMatchEndStats(
  stats: PlayerStats,
  state: GameState,
  humanWon: boolean,
): PlayerStats {
  const diff = state.config.difficulty;
  const prevDiff = stats.byDifficulty[diff];

  return {
    version: 1,
    totalMatches: stats.totalMatches + 1,
    totalWins: stats.totalWins + (humanWon ? 1 : 0),
    totalRounds: stats.totalRounds,
    totalBusts: stats.totalBusts,
    bestSinglePot: stats.bestSinglePot,
    byDifficulty: {
      easy: diff === 'easy'
        ? { ...prevDiff, matches: prevDiff.matches + 1, wins: prevDiff.wins + (humanWon ? 1 : 0) }
        : { ...stats.byDifficulty.easy },
      normal: diff === 'normal'
        ? { ...prevDiff, matches: prevDiff.matches + 1, wins: prevDiff.wins + (humanWon ? 1 : 0) }
        : { ...stats.byDifficulty.normal },
      master: diff === 'master'
        ? { ...prevDiff, matches: prevDiff.matches + 1, wins: prevDiff.wins + (humanWon ? 1 : 0) }
        : { ...stats.byDifficulty.master },
    },
    recentLogs: stats.recentLogs.slice(-MAX_RECENT_LOGS),
  };
}
