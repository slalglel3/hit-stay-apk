import type { GameState } from '../game/types';
import { getShortSeatName } from '../utils/tableLayout';
import type { RoundVfxBanner, VfxDispatchEvent } from './useChipFlights';

export function buildChipsById(state: GameState): Record<string, number> {
  const map: Record<string, number> = {};
  for (const p of state.players) {
    map[p.id] = p.chips;
  }
  return map;
}

export function computeDidHumanWinMatch(state: GameState): boolean {
  const human = state.players.find((p) => p.isHuman);
  if (!human) return false;
  if (human.eliminated || human.chips <= 0) return false;
  const maxChips = Math.max(...state.players.map((p) => p.chips));
  return human.chips === maxChips;
}

export function buildPayoutTransfers(state: GameState): VfxDispatchEvent['transfers'] {
  const sd = state.lastShowdown;
  if (!sd) return [];
  return sd.winners
    .filter((w) => w.payout > 0)
    .map((w) => ({
      from: 'pot' as const,
      to: w.playerId,
      amount: w.payout,
      isBonus: w.remainderBonus > 0 ? true : undefined,
    }));
}

export function buildPayoutRollupSnapshot(
  prevState: GameState,
  nextState: GameState,
): {
  prevChipsById: Record<string, number>;
  prevPot: number;
  nextChipsById: Record<string, number>;
  nextPot: number;
} {
  const sd = nextState.lastShowdown;
  const payoutById: Record<string, number> = {};
  if (sd) {
    for (const w of sd.winners) {
      payoutById[w.playerId] = (payoutById[w.playerId] ?? 0) + w.payout;
    }
  }
  const nextChipsById = buildChipsById(nextState);
  const prevChipsById: Record<string, number> = {};
  for (const p of nextState.players) {
    prevChipsById[p.id] = Math.max(0, p.chips - (payoutById[p.id] ?? 0));
  }
  return {
    prevChipsById,
    prevPot: sd?.potDistributed ?? prevState.pot,
    nextChipsById,
    nextPot: nextState.pot,
  };
}

export function buildRoundPayoutBanner(nextState: GameState): RoundVfxBanner | undefined {
  const sd = nextState.lastShowdown;
  if (!sd) return undefined;

  const human = nextState.players.find((p) => p.isHuman);
  const winnerIds = sd.winners.map((w) => w.playerId);
  const bonusWinnerIds = sd.winners.filter((w) => w.remainderBonus > 0).map((w) => w.playerId);
  const humanWinner = human ? sd.winners.find((w) => w.playerId === human.id) : undefined;
  const humanLog = nextState.logs[nextState.logs.length - 1];
  const humanNetDelta =
    humanLog && humanLog.roundNumber === nextState.roundNumber
      ? humanLog.humanDelta
      : human
        ? human.chips - nextState.roundStartHumanChips
        : 0;

  const deltas: Record<string, number> = {};
  for (const w of sd.winners) {
    deltas[w.playerId] = w.payout;
  }
  if (human && !humanWinner && humanNetDelta < 0) {
    deltas[human.id] = humanNetDelta;
  }

  if (sd.reason === 'all_bust') {
    return {
      kind: 'all_bust',
      title: 'ALL BUST',
      subtitle: '전원 버스트 · 균등 분배',
      winnerIds,
      deltas,
      bonusWinnerIds,
    };
  }
  if (sd.reason === 'tie_split') {
    return {
      kind: 'split',
      title: 'SPLIT POT',
      subtitle: '동점 · 균등 분배',
      winnerIds,
      deltas,
      bonusWinnerIds,
    };
  }
  if (humanWinner) {
    return {
      kind: 'human_win',
      title: 'ROUND WIN',
      subtitle: `+${humanWinner.payout} 칩 획득`,
      winnerIds,
      deltas,
      bonusWinnerIds,
    };
  }
  const winnerNames = sd.winners.map((w) => getShortSeatName(w.name)).join(', ') || 'AI';
  return {
    kind: 'ai_win',
    title: `${winnerNames} 승리`,
    subtitle: humanNetDelta < 0 ? `내 칩 ${humanNetDelta}` : undefined,
    winnerIds,
    deltas,
    bonusWinnerIds,
  };
}

export function buildMatchEndBanner(nextState: GameState): RoundVfxBanner {
  const humanWon = computeDidHumanWinMatch(nextState);
  const human = nextState.players.find((p) => p.isHuman);
  const sd = nextState.lastShowdown;
  const bonusWinnerIds = sd
    ? sd.winners.filter((w) => w.remainderBonus > 0).map((w) => w.playerId)
    : [];

  if (humanWon && human) {
    return {
      kind: 'champion',
      title: 'CHAMPION!',
      subtitle: `최종 보유 ${human.chips} 칩`,
      winnerIds: [human.id],
      deltas: sd
        ? Object.fromEntries(sd.winners.map((w) => [w.playerId, w.payout]))
        : {},
      bonusWinnerIds,
    };
  }

  const maxChips = Math.max(...nextState.players.map((p) => p.chips));
  const topPlayers = nextState.players.filter((p) => p.chips === maxChips);
  const winnerIds =
    topPlayers.length > 0
      ? topPlayers.map((p) => p.id)
      : (sd?.winners.map((w) => w.playerId) ?? []);
  const winnerNames =
    topPlayers.map((p) => getShortSeatName(p.name)).join(', ') ||
    sd?.winners.map((w) => getShortSeatName(w.name)).join(', ') ||
    'AI';

  const deltas: Record<string, number> = {};
  if (sd) {
    for (const w of sd.winners) {
      deltas[w.playerId] = w.payout;
    }
  }
  if (human) {
    const humanLog = nextState.logs[nextState.logs.length - 1];
    const netDelta =
      humanLog && humanLog.roundNumber === nextState.roundNumber
        ? humanLog.humanDelta
        : human.chips - nextState.roundStartHumanChips;
    if (netDelta < 0 && deltas[human.id] === undefined) {
      deltas[human.id] = netDelta;
    }
  }

  return {
    kind: 'ai_win',
    title: `${winnerNames} 최종 우승`,
    subtitle: '매치 종료',
    winnerIds,
    deltas,
    bonusWinnerIds,
  };
}

export function buildShowdownBanner(
  nextState: GameState,
  isMatchEnd: boolean,
): RoundVfxBanner | undefined {
  return isMatchEnd ? buildMatchEndBanner(nextState) : buildRoundPayoutBanner(nextState);
}

export function buildAnteEvent(nextState: GameState): VfxDispatchEvent | null {
  const transfers = nextState.players
    .filter((p) => !p.eliminated && p.committedThisRound > 0)
    .map((p) => ({ from: p.id, to: 'pot' as const, amount: p.committedThisRound }));
  if (transfers.length === 0) return null;

  const nextChipsById = buildChipsById(nextState);
  const prevChipsById: Record<string, number> = {};
  for (const p of nextState.players) {
    prevChipsById[p.id] = p.chips + (p.eliminated ? 0 : p.committedThisRound);
  }
  return {
    kind: 'ante',
    transfers,
    prevChipsById,
    prevPot: 0,
    nextChipsById,
    nextPot: nextState.pot,
  };
}

export function buildBetEvent(
  prev: GameState,
  next: GameState,
  playerId: string,
): VfxDispatchEvent | null {
  const prevPlayer = prev.players.find((p) => p.id === playerId);
  const nextPlayer = next.players.find((p) => p.id === playerId);
  if (!prevPlayer || !nextPlayer) return null;
  const pay = nextPlayer.committedThisRound - prevPlayer.committedThisRound;
  if (pay <= 0) return null;

  return {
    kind: 'bet',
    transfers: [{ from: playerId, to: 'pot', amount: pay }],
    prevChipsById: buildChipsById(prev),
    prevPot: prev.pot,
    nextChipsById: buildChipsById(next),
    nextPot: next.pot,
  };
}
