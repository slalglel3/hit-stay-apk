import { createShuffledDeck, rollLimitDie, type Rng } from './deck';
import {
  computeAnte,
  getActivePlayers,
  getAlivePlayers,
  getBetBounds,
  getHandSum,
  getOrderedSeatIdsFrom,
  isBettingComplete,
  isBust,
  resolveShowdown,
} from './rules';
import {
  AI_PERSONAS,
  PERSONA_NAMES,
  type GameAction,
  type GameState,
  type MatchConfig,
  type Persona,
  type PlayerState,
  type RoundLogEntry,
} from './types';

const MAX_LOG_ENTRIES = 50;

function shuffleCopy<T>(items: readonly T[], rng: Rng): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const raw = rng();
    const u = Number.isFinite(raw) ? Math.max(0, Math.min(1 - Number.EPSILON, raw)) : 0;
    const j = Math.floor(u * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function buildAiPersonas(aiCount: number, selected: Persona[] | undefined, rng: Rng): Persona[] {
  const chosen: Persona[] = [];
  const used = new Set<Persona>();

  if (selected) {
    for (const p of selected) {
      if (chosen.length >= aiCount) break;
      if (AI_PERSONAS.includes(p) && !used.has(p)) {
        chosen.push(p);
        used.add(p);
      }
    }
  }

  const remaining = shuffleCopy(
    AI_PERSONAS.filter((p) => !used.has(p)),
    rng,
  );
  for (const p of remaining) {
    if (chosen.length >= aiCount) break;
    chosen.push(p);
    used.add(p);
  }

  // Fallback only if aiCount > AI_PERSONAS.length (impossible for 3..5 players, defensive)
  let idx = 0;
  while (chosen.length < aiCount) {
    chosen.push(AI_PERSONAS[idx % AI_PERSONAS.length]);
    idx++;
  }

  return chosen;
}

function getNextIdAfter(
  players: readonly PlayerState[],
  currentId: string,
  predicate: (p: PlayerState) => boolean,
): string | null {
  const ordered = getOrderedSeatIdsFrom(players, currentId, predicate);
  const after = ordered.find((id) => id !== currentId);
  return after ?? null;
}

function getFirstIdFrom(
  players: readonly PlayerState[],
  startId: string,
  predicate: (p: PlayerState) => boolean,
): string | null {
  const ordered = getOrderedSeatIdsFrom(players, startId, predicate);
  return ordered[0] ?? null;
}

function withToast(state: GameState, playerId: string, text: string): GameState {
  const nextSeq = (state.lastActionToast?.seq ?? 0) + 1;
  return {
    ...state,
    lastActionToast: { playerId, text, seq: nextSeq },
  };
}

function enterShowdown(state: GameState): GameState {
  const showdown = resolveShowdown(state);
  const payoutMap = new Map(showdown.winners.map((w) => [w.playerId, w.payout]));

  const updatedPlayers = state.players.map((p) => {
    const payout = payoutMap.get(p.id) ?? 0;
    if (payout === 0) return p;
    return { ...p, chips: p.chips + payout };
  });

  const human = updatedPlayers.find((p) => p.isHuman);
  const humanSum = human ? getHandSum(human.hand) : 0;
  const humanBust = human ? isBust(humanSum, state.limit) : false;
  const humanFolded = human ? human.folded : false;
  const humanDelta = human ? human.chips - state.roundStartHumanChips : 0;

  const logEntry: RoundLogEntry = {
    roundNumber: state.roundNumber,
    ante: state.ante,
    limit: state.limit,
    pot: state.pot,
    reason: showdown.reason,
    winnerNames: showdown.winners.map((w) => w.name),
    humanDelta,
    humanSum,
    humanBust,
    humanFolded,
  };

  const nextLogs = [...state.logs, logEntry].slice(-MAX_LOG_ENTRIES);

  return {
    ...state,
    players: updatedPlayers,
    pot: 0,
    phase: 'SHOWDOWN',
    activeTurnPlayerId: null,
    lastShowdown: showdown,
    logs: nextLogs,
  };
}

function enterBettingPhase(state: GameState, phase: 'BETTING_1' | 'BETTING_2'): GameState {
  const active = getActivePlayers(state);
  if (active.length <= 1) {
    return enterShowdown(state);
  }

  const players = state.players.map((p) => ({
    ...p,
    actedThisBetting: false,
  }));

  const firstActiveId = getFirstIdFrom(players, state.firstPlayerId, (p) => !p.eliminated && !p.folded);
  return {
    ...state,
    players,
    phase,
    activeTurnPlayerId: firstActiveId,
  };
}

function advanceAfterBet(state: GameState, actorId: string): GameState {
  if (getActivePlayers(state).length <= 1) {
    return enterShowdown(state);
  }

  if (isBettingComplete(state)) {
    if (state.phase === 'BETTING_1') {
      const firstHitId = getFirstIdFrom(
        state.players,
        state.firstPlayerId,
        (p) => !p.eliminated && !p.folded && !p.stayed,
      );
      if (!firstHitId) {
        return enterBettingPhase(state, 'BETTING_2');
      }
      return {
        ...state,
        phase: 'HIT_STAY',
        activeTurnPlayerId: firstHitId,
      };
    }
    return enterShowdown(state);
  }

  const nextTurnId = getNextIdAfter(
    state.players,
    actorId,
    (p) =>
      !p.eliminated &&
      !p.folded &&
      (!p.actedThisBetting || (p.committedThisRound < state.currentBet && p.chips > 0)),
  );

  if (!nextTurnId) {
    // Fallback to any other active player if somehow unmatched, else complete
    const fallback = getNextIdAfter(state.players, actorId, (p) => !p.eliminated && !p.folded);
    if (!fallback) {
      return state.phase === 'BETTING_1'
        ? enterBettingPhase(state, 'BETTING_2')
        : enterShowdown(state);
    }
    return { ...state, activeTurnPlayerId: fallback };
  }

  return {
    ...state,
    activeTurnPlayerId: nextTurnId,
  };
}

/**
 * Starts a new round on the given match state.
 * - For round 0 -> 1, keeps state.firstPlayerId (if alive).
 * - For round >= 1, rotates firstPlayerId clockwise to the next alive player.
 */
export function startRound(state: GameState, rng: Rng = Math.random): GameState {
  const aliveBefore = getAlivePlayers(state);
  if (aliveBefore.length <= 1) {
    return {
      ...state,
      phase: 'MATCH_END',
      activeTurnPlayerId: null,
    };
  }

  const isFirstRound = state.roundNumber === 0;
  const nextRoundNumber = state.roundNumber + 1;

  let nextFirstPlayerId = state.firstPlayerId;
  if (isFirstRound) {
    const aliveMatch = getFirstIdFrom(state.players, state.firstPlayerId, (p) => !p.eliminated);
    nextFirstPlayerId = aliveMatch ?? aliveBefore[0].id;
  } else {
    const rotated = getNextIdAfter(state.players, state.firstPlayerId, (p) => !p.eliminated);
    nextFirstPlayerId = rotated ?? aliveBefore[0].id;
  }

  const humanBefore = state.players.find((p) => p.isHuman);
  const roundStartHumanChips = humanBefore ? humanBefore.chips : 0;

  const ante = computeAnte(nextRoundNumber);
  let pot = 0;
  let currentBet = 0;

  const playersWithAnte: PlayerState[] = state.players.map((p) => {
    if (p.eliminated) {
      return {
        ...p,
        folded: true,
        stayed: true,
        hand: [],
        committedThisRound: 0,
        actedThisBetting: true,
      };
    }

    const pay = Math.min(p.chips, ante);
    pot += pay;
    if (pay > currentBet) currentBet = pay;

    return {
      ...p,
      chips: p.chips - pay,
      folded: false,
      stayed: false,
      hand: [],
      committedThisRound: pay,
      actedThisBetting: false,
    };
  });

  const limit = rollLimitDie(rng);
  const deck = createShuffledDeck(rng);
  let deckIdx = 0;

  const dealOrder = getOrderedSeatIdsFrom(playersWithAnte, nextFirstPlayerId, (p) => !p.eliminated);
  const handMap = new Map<string, PlayerState['hand']>();
  for (const id of dealOrder) {
    handMap.set(id, []);
  }

  // Deal 3 private initial cards per alive player
  for (let c = 0; c < 3; c++) {
    for (const id of dealOrder) {
      const card = deck[deckIdx++];
      if (card) {
        handMap.get(id)!.push({ ...card, revealed: false, source: 'initial' });
      }
    }
  }

  const playersDealt = playersWithAnte.map((p) => {
    const dealt = handMap.get(p.id);
    return dealt ? { ...p, hand: dealt } : p;
  });

  return {
    ...state,
    roundNumber: nextRoundNumber,
    ante,
    limit,
    pot,
    currentBet,
    firstPlayerId: nextFirstPlayerId,
    activeTurnPlayerId: nextFirstPlayerId,
    phase: 'CHOOSE_REVEAL',
    deck: deck.slice(deckIdx),
    players: playersDealt,
    lastShowdown: null,
    roundStartHumanChips,
    lastActionToast: {
      playerId: nextFirstPlayerId,
      text: `R${nextRoundNumber} 시작 · 한계 ${limit}`,
      seq: (state.lastActionToast?.seq ?? 0) + 1,
    },
  };
}

/**
 * Creates a fresh match state and immediately begins round 1.
 */
export function createMatch(config: MatchConfig, rng: Rng = Math.random): GameState {
  const aiCount = config.playerCount - 1;
  const personas = buildAiPersonas(aiCount, config.selectedPersonas, rng);

  const players: PlayerState[] = [
    {
      id: 'human',
      name: '나',
      isHuman: true,
      seatIndex: 0,
      chips: config.startingChips,
      eliminated: false,
      folded: false,
      stayed: false,
      hand: [],
      committedThisRound: 0,
      actedThisBetting: false,
    },
  ];

  for (let i = 0; i < aiCount; i++) {
    const persona = personas[i];
    players.push({
      id: `ai-${i + 1}`,
      name: PERSONA_NAMES[persona],
      isHuman: false,
      persona,
      seatIndex: i + 1,
      chips: config.startingChips,
      eliminated: false,
      folded: false,
      stayed: false,
      hand: [],
      committedThisRound: 0,
      actedThisBetting: false,
    });
  }

  const raw = rng();
  const u = Number.isFinite(raw) ? Math.max(0, Math.min(1 - Number.EPSILON, raw)) : 0;
  const firstIdx = Math.floor(u * players.length);
  const firstPlayerId = players[firstIdx].id;

  const baseState: GameState = {
    version: 1,
    config: {
      ...config,
      selectedPersonas: config.selectedPersonas ? [...config.selectedPersonas] : undefined,
    },
    roundNumber: 0,
    ante: 1,
    limit: 8,
    pot: 0,
    currentBet: 0,
    firstPlayerId,
    activeTurnPlayerId: firstPlayerId,
    phase: 'CHOOSE_REVEAL',
    deck: [],
    players,
    lastShowdown: null,
    roundStartHumanChips: config.startingChips,
    logs: [],
    lastActionToast: null,
  };

  return startRound(baseState, rng);
}

/**
 * Pure, immutable state reducer. Invalid turns or illegal actions return state unchanged.
 */
export function applyAction(
  state: GameState,
  action: GameAction,
  rng: Rng = Math.random,
): GameState {
  if (action.type === 'NEXT_ROUND') {
    if (state.phase !== 'SHOWDOWN') return state;

    const updatedPlayers = state.players.map((p) =>
      p.chips <= 0 ? { ...p, eliminated: true, folded: true, stayed: true } : p,
    );

    const aliveCount = updatedPlayers.filter((p) => !p.eliminated).length;
    const anyEliminated = updatedPlayers.some((p) => p.eliminated);

    const shouldEnd =
      aliveCount <= 1 || (state.config.endMode === 'first_bust_out' && anyEliminated);

    if (shouldEnd) {
      return {
        ...state,
        players: updatedPlayers,
        phase: 'MATCH_END',
        activeTurnPlayerId: null,
      };
    }

    return startRound({ ...state, players: updatedPlayers }, rng);
  }

  // All other actions require matching activeTurnPlayerId
  if (state.activeTurnPlayerId !== action.playerId) return state;

  const player = state.players.find((p) => p.id === action.playerId);
  if (!player || player.eliminated || player.folded) return state;

  switch (action.type) {
    case 'CHOOSE_REVEAL': {
      if (state.phase !== 'CHOOSE_REVEAL') return state;
      if (player.hand.some((c) => c.revealed)) return state;
      const cardIdx = player.hand.findIndex((c) => c.id === action.cardId);
      if (cardIdx < 0) return state;

      const updatedHand = player.hand.map((c, idx) =>
        idx === cardIdx ? { ...c, revealed: true } : c,
      );
      const revealedVal = player.hand[cardIdx].value;

      const updatedPlayers = state.players.map((p) =>
        p.id === player.id ? { ...p, hand: updatedHand } : p,
      );

      const nextState = withToast(
        { ...state, players: updatedPlayers },
        player.id,
        `${player.name} 공개: ${revealedVal}`,
      );

      const nextToReveal = getNextIdAfter(
        updatedPlayers,
        player.id,
        (p) => !p.eliminated && !p.folded && !p.hand.some((c) => c.revealed),
      );

      if (nextToReveal) {
        return { ...nextState, activeTurnPlayerId: nextToReveal };
      }

      return enterBettingPhase(nextState, 'BETTING_1');
    }

    case 'BET_CHECK': {
      if (state.phase !== 'BETTING_1' && state.phase !== 'BETTING_2') return state;
      const bounds = getBetBounds(state, player.id);
      if (!bounds.canCheck) return state;

      const updatedPlayers = state.players.map((p) =>
        p.id === player.id ? { ...p, actedThisBetting: true } : p,
      );
      const nextState = withToast(
        { ...state, players: updatedPlayers },
        player.id,
        `${player.name} 체크`,
      );
      return advanceAfterBet(nextState, player.id);
    }

    case 'BET_CALL': {
      if (state.phase !== 'BETTING_1' && state.phase !== 'BETTING_2') return state;
      const bounds = getBetBounds(state, player.id);
      if (!bounds.canCall || bounds.toCall <= 0 || player.chips < bounds.toCall) return state;

      const pay = bounds.toCall;
      const updatedPlayers = state.players.map((p) =>
        p.id === player.id
          ? {
              ...p,
              chips: p.chips - pay,
              committedThisRound: p.committedThisRound + pay,
              actedThisBetting: true,
            }
          : p,
      );

      const nextState = withToast(
        {
          ...state,
          players: updatedPlayers,
          pot: state.pot + pay,
        },
        player.id,
        `${player.name} 콜 (${pay})`,
      );
      return advanceAfterBet(nextState, player.id);
    }

    case 'BET_RAISE': {
      if (state.phase !== 'BETTING_1' && state.phase !== 'BETTING_2') return state;
      const bounds = getBetBounds(state, player.id);
      if (!bounds.canRaise) return state;

      const target = action.targetTotalBet;
      if (
        !Number.isInteger(target) ||
        target < bounds.minRaiseTo ||
        target > bounds.maxRaiseTo
      ) {
        return state;
      }

      const pay = target - player.committedThisRound;
      if (pay <= 0 || pay > player.chips) return state;

      const updatedPlayers = state.players.map((p) => {
        if (p.id === player.id) {
          return {
            ...p,
            chips: p.chips - pay,
            committedThisRound: target,
            actedThisBetting: true,
          };
        }
        if (!p.eliminated && !p.folded) {
          return { ...p, actedThisBetting: false };
        }
        return p;
      });

      const raiseAmount = target - state.currentBet;
      const nextState = withToast(
        {
          ...state,
          players: updatedPlayers,
          pot: state.pot + pay,
          currentBet: target,
        },
        player.id,
        `${player.name} 레이즈 +${raiseAmount} (총 ${target})`,
      );
      return advanceAfterBet(nextState, player.id);
    }

    case 'BET_FOLD': {
      if (state.phase !== 'BETTING_1' && state.phase !== 'BETTING_2') return state;
      const bounds = getBetBounds(state, player.id);
      if (!bounds.canFold) return state;

      const updatedPlayers = state.players.map((p) =>
        p.id === player.id ? { ...p, folded: true, stayed: true, actedThisBetting: true } : p,
      );

      const nextState = withToast(
        { ...state, players: updatedPlayers },
        player.id,
        `${player.name} 폴드`,
      );
      return advanceAfterBet(nextState, player.id);
    }

    case 'HIT': {
      if (state.phase !== 'HIT_STAY') return state;
      if (player.stayed) return state;

      // Deck exhaustion auto-STAY rule
      if (state.deck.length === 0) {
        return applyAction(state, { type: 'STAY', playerId: player.id }, rng);
      }

      const drawn = state.deck[0];
      const nextDeck = state.deck.slice(1);
      const revealedCard = { ...drawn, revealed: true, source: 'hit' as const };

      const updatedPlayers = state.players.map((p) =>
        p.id === player.id ? { ...p, hand: [...p.hand, revealedCard] } : p,
      );

      const nextState = withToast(
        {
          ...state,
          deck: nextDeck,
          players: updatedPlayers,
        },
        player.id,
        `${player.name} HIT: ${revealedCard.value}`,
      );

      const nextTurnId =
        getNextIdAfter(updatedPlayers, player.id, (p) => !p.eliminated && !p.folded && !p.stayed) ??
        player.id;

      return {
        ...nextState,
        activeTurnPlayerId: nextTurnId,
      };
    }

    case 'STAY': {
      if (state.phase !== 'HIT_STAY') return state;
      if (player.stayed) return state;

      const updatedPlayers = state.players.map((p) =>
        p.id === player.id ? { ...p, stayed: true } : p,
      );

      const nextState = withToast(
        { ...state, players: updatedPlayers },
        player.id,
        `${player.name} STAY`,
      );

      const nextTurnId = getNextIdAfter(
        updatedPlayers,
        player.id,
        (p) => !p.eliminated && !p.folded && !p.stayed,
      );

      if (!nextTurnId) {
        return enterBettingPhase(nextState, 'BETTING_2');
      }

      return {
        ...nextState,
        activeTurnPlayerId: nextTurnId,
      };
    }
  }
}
