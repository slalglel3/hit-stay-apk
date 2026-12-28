import { estimateOpponentSumDistribution, getNextHitStats, getRemainingCountsForViewer } from './probability';
import { getActivePlayers, getBetBounds, getHandSum, getVisibleSum, isBust } from './rules';
import { CARD_VALUES, type Card, type Difficulty, type GameAction, type GameState, type Persona } from './types';

type Rng = () => number;

function clampUnit(rng: Rng): number {
  const v = rng();
  if (!Number.isFinite(v)) return 0.5;
  return Math.max(0, Math.min(1, v));
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function normalCdfApprox(z: number): number {
  return 1 / (1 + Math.exp(-1.702 * z));
}

function getPersona(state: GameState, playerId: string): Persona {
  const p = state.players.find((pl) => pl.id === playerId);
  return p?.persona ?? 'calculator';
}

function getDifficulty(state: GameState): Difficulty {
  return state.config.difficulty;
}

/**
 * Estimates current win probability (0..1) for playerId against active opponents.
 * Strictly uses viewer-legal information (never peeks at opponent private cards).
 */
export function estimateWinProbability(
  state: GameState,
  playerId: string,
  difficulty: Difficulty = getDifficulty(state),
): number {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return 0;

  const opponents = getActivePlayers(state).filter((p) => p.id !== playerId);
  if (opponents.length === 0) return 1;

  const mySum = getHandSum(player.hand);
  const myBust = isBust(mySum, state.limit);
  const myCount = player.hand.length;

  let allOppBustProb = 1;
  let winAllProb = 1;

  for (const opp of opponents) {
    let oppBustProb: number;
    let oppNonBustMean: number;
    let oppStd: number;

    if (difficulty === 'easy') {
      // Easy AI uses coarse visible-sum heuristic (ignores exact deck counting)
      const hiddenCount = opp.hand.filter((c) => !c.revealed).length;
      if (hiddenCount === 0) {
        const exact = getVisibleSum(opp.hand);
        oppBustProb = isBust(exact, state.limit) ? 1 : 0;
        oppNonBustMean = oppBustProb === 1 ? 0 : exact;
        oppStd = 0.6;
      } else {
        const mean = getVisibleSum(opp.hand) + hiddenCount * 2.0;
        oppStd = Math.max(1.2, hiddenCount * 1.4);
        const nonBustP = normalCdfApprox((state.limit + 0.5 - mean) / oppStd);
        oppBustProb = clamp(1 - nonBustP, 0.05, 0.85);
        oppNonBustMean = Math.min(state.limit, mean);
      }
    } else if (difficulty === 'normal') {
      // Normal AI uses remaining-deck distribution mean & stdDev
      const dist = estimateOpponentSumDistribution(state, playerId, opp.id);
      oppBustProb = dist.bustProb;
      oppNonBustMean = dist.nonBustMean;
      oppStd = Math.max(0.8, dist.stdDev);
    } else {
      // Master AI uses exact 2-card enumeration + slight adjustment if opponent already stayed
      const dist = estimateOpponentSumDistribution(state, playerId, opp.id);
      oppBustProb = dist.bustProb;
      oppNonBustMean = dist.nonBustMean;
      oppStd = Math.max(0.6, dist.stdDev);

      // In BETTING_2 / HIT_STAY, an opponent who stayed is less likely to be sitting on a terrible low hand
      if (opp.stayed && opp.hand.length >= 3 && oppBustProb > 0 && oppBustProb < 0.85) {
        oppNonBustMean = Math.min(state.limit, oppNonBustMean + 0.45);
      }
    }

    allOppBustProb *= oppBustProb;

    if (!myBust) {
      // Probability I beat this opponent: either they bust, or my sum beats their non-bust sum
      const tieBonus = myCount > opp.hand.length ? 0.35 : myCount < opp.hand.length ? -0.35 : 0;
      const z = (mySum + tieBonus - oppNonBustMean) / oppStd;
      const beatWhenNotBust = normalCdfApprox(z);
      const pBeatOpp = oppBustProb + (1 - oppBustProb) * beatWhenNotBust;
      winAllProb *= clamp(pBeatOpp, 0.02, 0.99);
    }
  }

  // Finite-deck correlation dampening for multi-opponent master estimates (35-card pool).
  if (difficulty === 'master' && opponents.length >= 2) {
    const counts = getRemainingCountsForViewer(state, playerId);
    let remainingPool = 0;
    for (const v of CARD_VALUES) {
      remainingPool += counts[v];
    }
    let totalOppHidden = 0;
    for (const opp of opponents) {
      for (const c of opp.hand) {
        if (!c.revealed) totalOppHidden++;
      }
    }
    const depletion = remainingPool > 0 ? clamp(totalOppHidden / remainingPool, 0, 1) : 0;
    const extraOpps = opponents.length - 1;

    if (depletion > 0) {
      if (allOppBustProb > 0 && allOppBustProb < 1) {
        // Simultaneous busts across multiple opponents are negatively correlated in a finite deck.
        const bustExponent = 1 + 0.12 * extraOpps * depletion;
        allOppBustProb = clamp(Math.pow(allOppBustProb, bustExponent), 0, 1);
      }
      if (!myBust && winAllProb > 0 && winAllProb < 1) {
        // Dampen over-pessimistic independent product in 3-5 player games.
        const winExponent = 1 / (1 + 0.08 * extraOpps * depletion);
        winAllProb = clamp(Math.pow(winAllProb, winExponent), 0, 1);
      }
    }
  }

  allOppBustProb = clamp(allOppBustProb, 0, 1);
  winAllProb = clamp(winAllProb, 0, 1);

  if (myBust) {
    // If no opponent can possibly bust, dead hand has strictly 0% win probability.
    if (allOppBustProb <= 0) return 0;
    // Otherwise, only win share is via all-bust split
    const splitShare = 1 / (opponents.length + 1);
    return clamp(allOppBustProb * splitShare, 0, 0.5);
  }

  return clamp(winAllProb, 0.02, 0.98);
}

/**
 * Selects which of the AI's initial cards to reveal.
 */
export function chooseAiReveal(state: GameState, playerId: string, rng: Rng = Math.random): string {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.hand.length === 0) return '';

  const candidates = player.hand.filter((c) => !c.revealed);
  if (candidates.length === 0) return player.hand[0].id;
  if (candidates.length === 1) return candidates[0].id;

  const persona = getPersona(state, playerId);
  const difficulty = getDifficulty(state);
  const handSum = getHandSum(player.hand);

  // Easy AI sometimes picks randomly
  if (difficulty === 'easy' && clampUnit(rng) < 0.45) {
    return candidates[Math.floor(clampUnit(rng) * candidates.length)].id;
  }

  const sortedAsc = [...candidates].sort((a, b) => a.value - b.value);
  const pick = (card: Card) => card.id;

  switch (persona) {
    case 'calculator': {
      // Reveal median value to minimize information leak
      return pick(sortedAsc[Math.floor(sortedAsc.length / 2)]);
    }
    case 'bluffer': {
      // Reverse psychology: high total -> reveal low card; low total -> reveal high card
      if (handSum >= state.limit - 1) {
        return pick(sortedAsc[0]);
      }
      return pick(sortedAsc[sortedAsc.length - 1]);
    }
    case 'cautious': {
      // Reveal lowest non-negative safe card if available, else lowest
      const nonNeg = sortedAsc.filter((c) => c.value > 0);
      return pick(nonNeg.length > 0 ? nonNeg[0] : sortedAsc[0]);
    }
    case 'aggressive': {
      // Hide -1 if possible; project strength by showing highest or 2nd highest
      const nonNeg = sortedAsc.filter((c) => c.value > 0);
      if (nonNeg.length > 0) {
        return pick(nonNeg[nonNeg.length - 1]);
      }
      return pick(sortedAsc[sortedAsc.length - 1]);
    }
  }
}

/**
 * Decides whether AI should HIT or STAY during HIT_STAY phase.
 */
export function chooseAiHitOrStay(
  state: GameState,
  playerId: string,
  rng: Rng = Math.random,
): 'HIT' | 'STAY' {
  if (state.deck.length === 0) return 'STAY';

  const player = state.players.find((p) => p.id === playerId);
  if (!player) return 'STAY';

  const difficulty = getDifficulty(state);
  const persona = getPersona(state, playerId);
  const stats = getNextHitStats(state, playerId);
  const { currentSum, limit, bustProb, minusOneProb, exactHitProb } = stats;

  // Already exact limit -> always STAY (any hit either busts or lowers with -1)
  if (currentSum === limit) return 'STAY';

  // Already busted -> check -1 outs chase
  if (currentSum > limit) {
    const overBy = currentSum - limit;
    if (minusOneProb <= 0) return 'STAY';

    if (difficulty === 'easy') {
      // Easy rarely chases -1
      return overBy === 1 && minusOneProb >= 0.3 && clampUnit(rng) < 0.25 ? 'HIT' : 'STAY';
    }

    if (difficulty === 'normal') {
      const threshold = persona === 'aggressive' ? 0.18 : persona === 'cautious' ? 0.3 : 0.22;
      return overBy === 1 && minusOneProb >= threshold ? 'HIT' : 'STAY';
    }

    // Master: pot-odds aware -1 outs chase (even overBy === 2 when desperate and -1 rich)
    const potRatio = state.pot / Math.max(1, state.ante);
    const personaBoost =
      persona === 'aggressive' ? 0.05 : persona === 'bluffer' ? 0.02 : persona === 'cautious' ? -0.03 : 0;

    if (overBy === 1 && minusOneProb + personaBoost >= (potRatio >= 6 ? 0.12 : 0.16)) {
      return 'HIT';
    }
    if (overBy === 2 && player.hand.length <= 4 && minusOneProb >= 0.24 && potRatio >= 8) {
      return 'HIT';
    }
    return 'STAY';
  }

  // Not busted: currentSum < limit
  const gap = limit - currentSum;

  // Easy AI uses simpler intuition
  if (difficulty === 'easy') {
    const maxBust =
      persona === 'aggressive' ? 0.55 : persona === 'cautious' ? 0.25 : persona === 'bluffer' ? 0.32 : 0.38;
    const noise = (clampUnit(rng) - 0.5) * 0.18;
    return bustProb + noise <= maxBust ? 'HIT' : 'STAY';
  }

  // Bluffer may intentionally STAY early on a low hand to trap/bluff
  if (persona === 'bluffer' && player.hand.length === 3 && currentSum >= 3 && currentSum <= limit - 3) {
    const bluffChance = difficulty === 'master' ? 0.28 : 0.18;
    if (clampUnit(rng) < bluffChance) return 'STAY';
  }

  // Zero-bust guarantee (e.g., all remaining cards safe) -> always HIT
  if (bustProb === 0 && stats.expectedNextValue > 0.2) return 'HIT';

  // Persona-calibrated bust tolerance
  let bustThreshold: number;
  switch (persona) {
    case 'cautious':
      bustThreshold = difficulty === 'master' ? 0.24 : 0.22;
      break;
    case 'calculator':
      bustThreshold = difficulty === 'master' ? 0.36 : 0.34;
      break;
    case 'bluffer':
      bustThreshold = difficulty === 'master' ? 0.33 : 0.30;
      break;
    case 'aggressive':
      bustThreshold = difficulty === 'master' ? 0.50 : 0.46;
      break;
  }

  // Adjust threshold using current win probability & exact-hit bonus
  const winProb = estimateWinProbability(state, playerId, difficulty);
  if (difficulty === 'master') {
    // If behind (low winProb), willing to take slightly more risk
    bustThreshold += (0.5 - winProb) * 0.22;
    // Reward exact hit outs
    bustThreshold += exactHitProb * 0.25;
    // Card-count advantage makes small gap slightly less urgent to risk
    if (gap === 1 && player.hand.length >= 4 && winProb > 0.55) {
      bustThreshold -= 0.08;
    }
    // High gap with safe deck encourages hitting
    if (gap >= 4 && bustProb < 0.25) {
      return 'HIT';
    }
  } else {
    // Normal
    bustThreshold += (0.5 - winProb) * 0.12;
  }

  // Account for -1 recovery possibility in master mode
  const effectiveBustRisk = difficulty === 'master' ? bustProb * (1 - minusOneProb * 0.45) : bustProb;

  return effectiveBustRisk <= clamp(bustThreshold, 0.08, 0.72) ? 'HIT' : 'STAY';
}

function safeFallbackBet(state: GameState, playerId: string): GameAction {
  const bounds = getBetBounds(state, playerId);
  if (bounds.canCheck) return { type: 'BET_CHECK', playerId };
  if (bounds.canCall) return { type: 'BET_CALL', playerId };
  return { type: 'BET_FOLD', playerId };
}

function makeLegalRaise(
  state: GameState,
  playerId: string,
  desiredRaiseDelta: number,
): GameAction | null {
  const bounds = getBetBounds(state, playerId);
  if (!bounds.canRaise) return null;
  const rawTarget = Math.round(bounds.currentBet + Math.max(1, desiredRaiseDelta));
  const clamped = clamp(rawTarget, bounds.minRaiseTo, bounds.maxRaiseTo);
  if (!Number.isInteger(clamped) || clamped < bounds.minRaiseTo || clamped > bounds.maxRaiseTo) {
    return null;
  }
  return { type: 'BET_RAISE', playerId, targetTotalBet: clamped };
}

/**
 * Selects a strictly legal betting action for BETTING_1 or BETTING_2.
 */
export function chooseAiBetAction(
  state: GameState,
  playerId: string,
  rng: Rng = Math.random,
): GameAction {
  const bounds = getBetBounds(state, playerId);
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return safeFallbackBet(state, playerId);

  const difficulty = getDifficulty(state);
  const persona = getPersona(state, playerId);
  const winProbBase = estimateWinProbability(state, playerId, difficulty);

  // Add difficulty-scaled judgment noise
  const noiseScale = difficulty === 'easy' ? 0.24 : difficulty === 'normal' ? 0.1 : 0.04;
  const winProb = clamp(winProbBase + (clampUnit(rng) - 0.5) * noiseScale, 0.01, 0.99);

  const potOdds = bounds.toCall > 0 ? bounds.toCall / Math.max(1, state.pot + bounds.toCall) : 0;
  const mySum = getHandSum(player.hand);
  const busted = isBust(mySum, state.limit);
  const stats = getNextHitStats(state, playerId);
  const isBetting2 = state.phase === 'BETTING_2';

  // Persona parameters
  let raiseThreshold: number;
  let bluffFreq: number;
  let foldMargin: number;

  switch (persona) {
    case 'calculator':
      raiseThreshold = 0.62;
      bluffFreq = difficulty === 'master' ? 0.08 : 0.03;
      foldMargin = 0.02;
      break;
    case 'bluffer':
      raiseThreshold = 0.60;
      bluffFreq = difficulty === 'master' ? 0.28 : difficulty === 'normal' ? 0.22 : 0.12;
      foldMargin = 0.04;
      break;
    case 'cautious':
      raiseThreshold = 0.72;
      bluffFreq = 0.02;
      foldMargin = -0.06; // folds sooner
      break;
    case 'aggressive':
      raiseThreshold = 0.48;
      bluffFreq = difficulty === 'master' ? 0.2 : 0.15;
      foldMargin = 0.1; // calls lighter
      break;
  }

  // Easy AI raises less frequently overall
  if (difficulty === 'easy') {
    raiseThreshold += 0.1;
    bluffFreq *= 0.45;
  }

  const roll = clampUnit(rng);
  const activeCount = getActivePlayers(state).length;
  const isDeadHand = isBetting2 && busted && winProbBase <= 0;

  // Never bluff-raise or call a mathematically dead 0% hand in BETTING_2
  if (isDeadHand) {
    if (bounds.canCheck) return { type: 'BET_CHECK', playerId };
    if (bounds.canFold) return { type: 'BET_FOLD', playerId };
    return safeFallbackBet(state, playerId);
  }

  // Consider raising
  if (bounds.canRaise) {
    const canValueRaise = winProb >= raiseThreshold && (!busted || (!isBetting2 && stats.minusOneProb >= 0.2));
    const canBluffRaise =
      roll < bluffFreq &&
      bounds.maxRaiseTo - bounds.currentBet >= 1 &&
      (isBetting2 ? activeCount <= 3 : activeCount <= 4);

    if (canValueRaise || canBluffRaise) {
      const capRoom = bounds.maxRaiseTo - bounds.currentBet;
      let delta: number;
      if (persona === 'aggressive') {
        delta = Math.max(1, Math.round(capRoom * (0.25 + clampUnit(rng) * 0.45)));
      } else if (canBluffRaise && !canValueRaise) {
        delta = Math.max(1, Math.round(Math.min(capRoom, Math.max(1, state.ante * 2 + clampUnit(rng) * 2))));
      } else {
        // Value sizing proportional to edge
        const edge = Math.max(0.05, winProb - 0.5);
        delta = Math.max(1, Math.round(Math.min(capRoom, 1 + edge * state.pot * 0.8)));
      }

      const raiseAction = makeLegalRaise(state, playerId, delta);
      if (raiseAction) return raiseAction;
    }
  }

  // Free check is strictly preferred over folding
  if (bounds.canCheck) {
    return { type: 'BET_CHECK', playerId };
  }

  // Facing a bet (toCall > 0)
  if (bounds.canCall) {
    // In BETTING_2, if busted and pot isn't huge, master/normal fold quickly (unless bluffing or all-bust plausible)
    if (isBetting2 && busted) {
      const allBustChance = winProbBase; // already scaled by allOppBustProb / N
      if (allBustChance + foldMargin * 0.5 < potOdds) {
        return { type: 'BET_FOLD', playerId };
      }
    }

    // In BETTING_1, busted hand with -1 outs gets small equity credit
    const outsBonus = !isBetting2 && busted ? stats.minusOneProb * 0.35 : 0;
    const effectiveEquity = winProb + outsBonus + foldMargin;

    if (effectiveEquity >= potOdds) {
      return { type: 'BET_CALL', playerId };
    }

    // Small stubborn call chance for easy AI
    if (difficulty === 'easy' && bounds.toCall <= state.ante && clampUnit(rng) < 0.35) {
      return { type: 'BET_CALL', playerId };
    }

    return { type: 'BET_FOLD', playerId };
  }

  return safeFallbackBet(state, playerId);
}

/**
 * Convenience dispatcher returning a legal GameAction for any interactive phase.
 */
export function chooseAiAction(
  state: GameState,
  playerId: string,
  rng: Rng = Math.random,
): GameAction | null {
  switch (state.phase) {
    case 'CHOOSE_REVEAL': {
      const cardId = chooseAiReveal(state, playerId, rng);
      if (!cardId) return null;
      return { type: 'CHOOSE_REVEAL', playerId, cardId };
    }
    case 'BETTING_1':
    case 'BETTING_2':
      return chooseAiBetAction(state, playerId, rng);
    case 'HIT_STAY': {
      const decision = chooseAiHitOrStay(state, playerId, rng);
      return { type: decision, playerId };
    }
    case 'SHOWDOWN':
    case 'MATCH_END':
      return null;
  }
}
