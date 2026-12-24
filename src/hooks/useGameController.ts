import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameAction, GameState, MatchConfig } from '../game/types';
import { applyAction, createMatch } from '../game/engine';
import { chooseAiAction } from '../game/ai';
import { getBetBounds, getHandSum, isBust } from '../game/rules';
import { setSoundEnabled, soundSynth, triggerHaptic } from '../audio/soundSynth';
import {
  type AppSettings,
  type PlayerStats,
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
import { type RoundVfxBanner, type VfxDispatchEvent, useChipFlights } from './useChipFlights';

export type ActiveModal = 'rules' | 'log' | 'stats' | 'settings' | 'exit_confirm' | null;
export type AppScreen = 'home' | 'game';

function createMatchKey(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function deriveLoadedMatchKey(state: GameState): string {
  return `saved-${state.config.playerCount}-${state.config.startingChips}-${state.config.difficulty}-${state.firstPlayerId}-${state.logs.length}`;
}

function computeDidHumanWinMatch(state: GameState): boolean {
  const human = state.players.find((p) => p.isHuman);
  if (!human) return false;
  if (human.eliminated || human.chips <= 0) return false;
  const maxChips = Math.max(...state.players.map((p) => p.chips));
  return human.chips === maxChips;
}

function getAiDelayMs(phase: GameState['phase'], aiSpeed: AppSettings['aiSpeed']): number {
  if (phase === 'CHOOSE_REVEAL') {
    return aiSpeed === 'fast' ? 140 : 280;
  }
  if (aiSpeed === 'fast') {
    return 280 + Math.floor(Math.random() * 141); // 280..420ms
  }
  return 650 + Math.floor(Math.random() * 301); // 650..950ms
}

function buildChipsById(state: GameState): Record<string, number> {
  const map: Record<string, number> = {};
  for (const p of state.players) {
    map[p.id] = p.chips;
  }
  return map;
}

function buildPayoutTransfers(state: GameState): VfxDispatchEvent['transfers'] {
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

function buildPayoutRollupSnapshot(
  prevState: GameState,
  nextState: GameState,
): { prevChipsById: Record<string, number>; prevPot: number; nextChipsById: Record<string, number>; nextPot: number } {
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

function buildRoundPayoutBanner(nextState: GameState): RoundVfxBanner | undefined {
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
  const winnerNames = sd.winners.map((w) => w.name).join(', ') || 'AI';
  return {
    kind: 'ai_win',
    title: `${winnerNames} 승리`,
    subtitle: humanNetDelta < 0 ? `내 칩 ${humanNetDelta}` : undefined,
    winnerIds,
    deltas,
    bonusWinnerIds,
  };
}

function buildMatchEndBanner(nextState: GameState): RoundVfxBanner {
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
    topPlayers.map((p) => p.name).join(', ') ||
    sd?.winners.map((w) => w.name).join(', ') ||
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

function playFeedbackForAction(
  prevState: GameState,
  nextState: GameState,
  action: GameAction,
  hapticsEnabled: boolean,
): void {
  if (prevState === nextState) return;
  const actingPlayer =
    'playerId' in action
      ? nextState.players.find((p) => p.id === action.playerId)
      : undefined;
  const isHuman = Boolean(actingPlayer?.isHuman);

  switch (action.type) {
    case 'CHOOSE_REVEAL':
      soundSynth.playCardDeal();
      if (isHuman) triggerHaptic(10, hapticsEnabled);
      break;
    case 'BET_CHECK':
      soundSynth.playChipClick();
      if (isHuman) triggerHaptic(8, hapticsEnabled);
      break;
    case 'BET_CALL':
      if (isHuman) triggerHaptic(12, hapticsEnabled);
      break;
    case 'BET_RAISE':
      if (isHuman) triggerHaptic([12, 24, 18], hapticsEnabled);
      break;
    case 'BET_FOLD':
      soundSynth.playFold();
      if (isHuman) triggerHaptic(15, hapticsEnabled);
      break;
    case 'HIT': {
      const prevPlayer = prevState.players.find((p) => p.id === action.playerId);
      const drewCard = Boolean(
        prevPlayer && actingPlayer && actingPlayer.hand.length > prevPlayer.hand.length,
      );
      if (drewCard) {
        soundSynth.playHit();
        if (isHuman && actingPlayer && prevPlayer) {
          const prevSum = getHandSum(prevPlayer.hand);
          const nextSum = getHandSum(actingPlayer.hand);
          if (!isBust(prevSum, nextState.limit) && isBust(nextSum, nextState.limit)) {
            soundSynth.playBust();
            triggerHaptic([35, 45, 50], hapticsEnabled);
          } else {
            triggerHaptic(14, hapticsEnabled);
          }
        }
      } else {
        soundSynth.playStay();
        if (isHuman) triggerHaptic(12, hapticsEnabled);
      }
      break;
    }
    case 'STAY':
      soundSynth.playStay();
      if (isHuman) triggerHaptic(12, hapticsEnabled);
      break;
    case 'NEXT_ROUND':
      if (nextState.phase !== 'MATCH_END') {
        soundSynth.playDieRoll();
        soundSynth.playCardDeal();
        triggerHaptic(16, hapticsEnabled);
      }
      break;
  }
}

export function useGameController() {
  const [settings, setSettings] = useState<AppSettings>(() => {
    const initial = loadSettings();
    setSoundEnabled(initial.soundEnabled);
    return initial;
  });
  const [stats, setStats] = useState<PlayerStats>(() => loadStats());
  const [state, setState] = useState<GameState | null>(null);
  const [hasSavedMatch, setHasSavedMatch] = useState<boolean>(() => {
    const saved = loadActiveMatch();
    return Boolean(saved && saved.phase !== 'MATCH_END');
  });
  const [screen, setScreen] = useState<AppScreen>('home');
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [counterOpen, setCounterOpen] = useState<boolean>(false);
  const [showdownVisible, setShowdownVisible] = useState<boolean>(false);
  const [exitToast, setExitToast] = useState<string | null>(null);

  const vfx = useChipFlights(settings.aiSpeed, settings.hapticsEnabled, settings.soundEnabled);

  const settingsRef = useRef<AppSettings>(settings);
  const statsRef = useRef<PlayerStats>(stats);
  const screenRef = useRef<AppScreen>(screen);
  const activeModalRef = useRef<ActiveModal>(activeModal);
  const counterOpenRef = useRef<boolean>(counterOpen);
  const stateRef = useRef<GameState | null>(state);
  const vfxRef = useRef(vfx);
  const matchIdRef = useRef<string>(createMatchKey('match'));
  const recordedRoundsRef = useRef<Set<string>>(new Set());
  const recordedMatchesRef = useRef<Set<string>>(new Set());
  const exitToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deferredVfxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  settingsRef.current = settings;
  statsRef.current = stats;
  screenRef.current = screen;
  activeModalRef.current = activeModal;
  counterOpenRef.current = counterOpen;
  stateRef.current = state;
  vfxRef.current = vfx;

  useEffect(() => {
    setSoundEnabled(settings.soundEnabled);
  }, [settings.soundEnabled]);

  useEffect(() => {
    return () => {
      if (exitToastTimerRef.current) {
        clearTimeout(exitToastTimerRef.current);
        exitToastTimerRef.current = null;
      }
      if (deferredVfxTimerRef.current) {
        clearTimeout(deferredVfxTimerRef.current);
        deferredVfxTimerRef.current = null;
      }
    };
  }, []);

  const clearDeferredVfxTimer = useCallback(() => {
    if (deferredVfxTimerRef.current) {
      clearTimeout(deferredVfxTimerRef.current);
      deferredVfxTimerRef.current = null;
    }
  }, []);

  const scheduleAnteVfx = useCallback(
    (nextState: GameState) => {
      clearDeferredVfxTimer();
      const transfers = nextState.players
        .filter((p) => !p.eliminated && p.committedThisRound > 0)
        .map((p) => ({ from: p.id, to: 'pot' as const, amount: p.committedThisRound }));
      const nextChipsById = buildChipsById(nextState);
      const prevChipsById: Record<string, number> = {};
      for (const p of nextState.players) {
        prevChipsById[p.id] = p.chips + (p.eliminated ? 0 : p.committedThisRound);
      }

      deferredVfxTimerRef.current = setTimeout(() => {
        deferredVfxTimerRef.current = null;
        if (screenRef.current !== 'game') return;
        vfxRef.current.triggerDieRoll();
        if (transfers.length > 0) {
          vfxRef.current.emitEvent({
            kind: 'ante',
            transfers,
            prevChipsById,
            prevPot: 0,
            nextChipsById,
            nextPot: nextState.pot,
          });
        }
      }, 40);
    },
    [clearDeferredVfxTimer],
  );

  const emitVfxForTransition = useCallback(
    (prev: GameState, next: GameState, action: GameAction) => {
      if (prev === next) return;

      // Transition into SHOWDOWN: Stage 1 pot flights -> Stage 2 round banner/glow -> Stage 3 modal.
      if (next.phase === 'SHOWDOWN' && prev.phase !== 'SHOWDOWN') {
        const transfers = buildPayoutTransfers(next);
        const rollup = buildPayoutRollupSnapshot(prev, next);
        const banner = buildRoundPayoutBanner(next);
        vfxRef.current.emitEvent({
          kind: 'payout',
          isMatchEnd: false,
          transfers,
          banner,
          ...rollup,
          onComplete: () => setShowdownVisible(true),
        });
        return;
      }

      // Transition into MATCH_END: ALWAYS run final pot flight + Stage 2 celebration (human OR AI win)
      // before opening final ShowdownOverlay (zero 0ms modal flash).
      if (next.phase === 'MATCH_END' && prev.phase !== 'MATCH_END') {
        setShowdownVisible(false);
        const transfers = buildPayoutTransfers(next);
        const rollup = buildPayoutRollupSnapshot(prev, next);
        const banner = buildMatchEndBanner(next);
        vfxRef.current.emitEvent({
          kind: 'payout',
          isMatchEnd: true,
          transfers,
          banner,
          ...rollup,
          onComplete: () => setShowdownVisible(true),
        });
        return;
      }

      // New round started via NEXT_ROUND.
      if (action.type === 'NEXT_ROUND') {
        setShowdownVisible(false);
        scheduleAnteVfx(next);
        return;
      }

      // Ambient betting chip flights (CALL / RAISE).
      if (action.type === 'BET_CALL' || action.type === 'BET_RAISE') {
        const prevPlayer = prev.players.find((p) => p.id === action.playerId);
        const nextPlayer = next.players.find((p) => p.id === action.playerId);
        if (prevPlayer && nextPlayer) {
          const pay = nextPlayer.committedThisRound - prevPlayer.committedThisRound;
          if (pay > 0) {
            vfxRef.current.emitEvent({
              kind: 'bet',
              transfers: [{ from: action.playerId, to: 'pot', amount: pay }],
              prevChipsById: buildChipsById(prev),
              prevPot: prev.pot,
              nextChipsById: buildChipsById(next),
              nextPot: next.pot,
            });
          }
        }
      }
    },
    [scheduleAnteVfx],
  );

  const showToast = useCallback((message: string) => {
    setExitToast(message);
    if (exitToastTimerRef.current) {
      clearTimeout(exitToastTimerRef.current);
    }
    exitToastTimerRef.current = setTimeout(() => {
      setExitToast(null);
      exitToastTimerRef.current = null;
    }, 2200);
  }, []);

  // Persist active match snapshot on every game state change.
  useEffect(() => {
    if (!state) return;
    if (state.phase === 'MATCH_END') {
      saveActiveMatch(null);
      setHasSavedMatch(false);
    } else {
      saveActiveMatch(state);
      setHasSavedMatch(true);
    }
  }, [state]);

  // Idempotent round / match-end stats recording (never double-counts in StrictMode).
  useEffect(() => {
    if (!state || screen !== 'game') return;

    if (state.phase === 'SHOWDOWN') {
      const roundKey = `${matchIdRef.current}:${state.roundNumber}`;
      if (!recordedRoundsRef.current.has(roundKey)) {
        recordedRoundsRef.current.add(roundKey);
        const entry = state.logs[state.logs.length - 1];
        if (entry && entry.roundNumber === state.roundNumber) {
          const nextStats = recordRoundStats(statsRef.current, state, entry);
          statsRef.current = nextStats;
          setStats(nextStats);
          saveStats(nextStats);
        }
      }
    } else if (state.phase === 'MATCH_END') {
      const endKey = `${matchIdRef.current}:end`;
      if (!recordedMatchesRef.current.has(endKey)) {
        recordedMatchesRef.current.add(endKey);
        const humanWon = computeDidHumanWinMatch(state);
        const nextStats = recordMatchEndStats(statsRef.current, state, humanWon);
        statsRef.current = nextStats;
        setStats(nextStats);
        saveStats(nextStats);
      }
    } else {
      setShowdownVisible(false);
    }
  }, [state, screen]);

  const activePlayer =
    state && state.activeTurnPlayerId
      ? state.players.find((p) => p.id === state.activeTurnPlayerId) ?? null
      : null;

  const isAiThinking = Boolean(
    screen === 'game' &&
      state &&
      activeModal !== 'exit_confirm' &&
      activePlayer &&
      !activePlayer.isHuman &&
      (state.phase === 'CHOOSE_REVEAL' ||
        state.phase === 'BETTING_1' ||
        state.phase === 'HIT_STAY' ||
        state.phase === 'BETTING_2'),
  );

  // Schedule AI turns with guaranteed clearTimeout cleanup.
  const turnRound = state?.roundNumber;
  const turnPhase = state?.phase;
  const turnPlayerId = state?.activeTurnPlayerId ?? null;
  const turnActionSeq = state?.lastActionToast?.seq;

  useEffect(() => {
    const currentState = stateRef.current;
    if (screen !== 'game' || !currentState || activeModal === 'exit_confirm') return;
    if (
      turnPhase !== 'CHOOSE_REVEAL' &&
      turnPhase !== 'BETTING_1' &&
      turnPhase !== 'HIT_STAY' &&
      turnPhase !== 'BETTING_2'
    ) {
      return;
    }
    if (!turnPlayerId) return;
    const currentPlayer = currentState.players.find((p) => p.id === turnPlayerId);
    if (!currentPlayer || currentPlayer.isHuman) return;

    const delay = getAiDelayMs(turnPhase, settings.aiSpeed);
    const scheduledRound = turnRound;
    const scheduledPhase = turnPhase;
    const scheduledPlayerId = currentPlayer.id;

    const timerId = setTimeout(() => {
      const prev = stateRef.current;
      if (!prev) return;
      if (
        prev.roundNumber !== scheduledRound ||
        prev.phase !== scheduledPhase ||
        prev.activeTurnPlayerId !== scheduledPlayerId
      ) {
        return;
      }
      const action = chooseAiAction(prev, scheduledPlayerId);
      if (!action) return;
      const next = applyAction(prev, action);
      if (next !== prev) {
        stateRef.current = next;
        setState(next);
        playFeedbackForAction(prev, next, action, settingsRef.current.hapticsEnabled);
        emitVfxForTransition(prev, next, action);
      }
    }, delay);

    return () => {
      clearTimeout(timerId);
    };
  }, [
    screen,
    turnRound,
    turnPhase,
    turnPlayerId,
    turnActionSeq,
    activeModal,
    settings.aiSpeed,
    emitVfxForTransition,
  ]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next: AppSettings = { ...prev, ...patch, version: 1 };
      settingsRef.current = next;
      setSoundEnabled(next.soundEnabled);
      saveSettings(next);
      return next;
    });
  }, []);

  const resetAllStats = useCallback(() => {
    const fresh = resetStats();
    statsRef.current = fresh;
    setStats(fresh);
  }, []);

  const startNewMatch = useCallback(
    (config: MatchConfig) => {
      soundSynth.unlock();
      clearDeferredVfxTimer();
      vfxRef.current.clearAllVfx();
      const fresh = createMatch(config);
      matchIdRef.current = createMatchKey('match');
      recordedRoundsRef.current.clear();
      recordedMatchesRef.current.clear();
      setActiveModal(null);
      setCounterOpen(false);
      setShowdownVisible(false);
      stateRef.current = fresh;
      setState(fresh);
      setScreen('game');
      saveActiveMatch(fresh);
      setHasSavedMatch(true);
      soundSynth.playDieRoll();
      soundSynth.playCardDeal();
      triggerHaptic(18, settingsRef.current.hapticsEnabled);
      scheduleAnteVfx(fresh);
    },
    [clearDeferredVfxTimer, scheduleAnteVfx],
  );

  const continueSavedMatch = useCallback(() => {
    soundSynth.unlock();
    clearDeferredVfxTimer();
    vfxRef.current.clearAllVfx();
    const saved = loadActiveMatch();
    if (!saved || saved.phase === 'MATCH_END') {
      saveActiveMatch(null);
      setHasSavedMatch(false);
      showToast('이어할 저장된 게임이 없습니다.');
      return;
    }
    matchIdRef.current = deriveLoadedMatchKey(saved);
    recordedRoundsRef.current.clear();
    recordedMatchesRef.current.clear();
    // Prevent double-counting a round that was already completed prior to resume
    if (saved.phase === 'SHOWDOWN') {
      recordedRoundsRef.current.add(`${matchIdRef.current}:${saved.roundNumber}`);
    }
    setActiveModal(null);
    setCounterOpen(false);
    // Restore SHOWDOWN immediately without chip-flight replay
    setShowdownVisible(saved.phase === 'SHOWDOWN');
    stateRef.current = saved;
    setState(saved);
    setScreen('game');
    soundSynth.playButtonTap();
  }, [clearDeferredVfxTimer, showToast]);

  const returnHome = useCallback(() => {
    clearDeferredVfxTimer();
    vfxRef.current.clearAllVfx();
    const current = stateRef.current;
    if (current && current.phase !== 'MATCH_END') {
      saveActiveMatch(current);
      setHasSavedMatch(true);
    } else {
      saveActiveMatch(null);
      setHasSavedMatch(false);
    }
    setActiveModal(null);
    setCounterOpen(false);
    setShowdownVisible(false);
    setScreen('home');
    soundSynth.playButtonTap();
  }, [clearDeferredVfxTimer]);

  const exitApp = useCallback(() => {
    const tryNativeExit = async () => {
      try {
        const mod = await import('@capacitor/app');
        if (mod?.App && typeof mod.App.exitApp === 'function') {
          await mod.App.exitApp();
        } else {
          showToast('뒤로가기 버튼으로 앱을 종료할 수 있습니다.');
        }
      } catch {
        showToast('브라우저에서는 탭을 닫아 종료하세요.');
      }
    };
    void tryNativeExit();
  }, [showToast]);

  // Android hardware back button handling via @capacitor/app.
  // Priority: skippable payout/celebration ONLY -> counter -> modal -> exit confirm -> exitApp.
  useEffect(() => {
    let cancelled = false;
    let removeListener: (() => Promise<void> | void) | null = null;

    const register = async () => {
      try {
        const mod = await import('@capacitor/app');
        if (cancelled || !mod?.App || typeof mod.App.addListener !== 'function') return;
        const handle = await mod.App.addListener('backButton', () => {
          if (vfxRef.current.isSkippable) {
            vfxRef.current.skipActiveSequence();
            return;
          }
          if (counterOpenRef.current) {
            setCounterOpen(false);
            return;
          }
          if (activeModalRef.current !== null) {
            setActiveModal(null);
            return;
          }
          if (screenRef.current === 'game') {
            setActiveModal('exit_confirm');
            return;
          }
          exitApp();
        });
        if (cancelled) {
          await handle.remove();
        } else {
          removeListener = () => handle.remove();
        }
      } catch {
        // Ignore when running outside native Capacitor shell
      }
    };

    void register();

    return () => {
      cancelled = true;
      if (removeListener) {
        try {
          void removeListener();
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }, [exitApp]);

  const dispatchHumanAction = useCallback(
    (action: GameAction) => {
      soundSynth.unlock();
      const prev = stateRef.current;
      if (!prev) return;
      const next = applyAction(prev, action);
      if (next !== prev) {
        stateRef.current = next;
        setState(next);
        playFeedbackForAction(prev, next, action, settingsRef.current.hapticsEnabled);
        emitVfxForTransition(prev, next, action);
      }
    },
    [emitVfxForTransition],
  );

  const getHumanId = (): string | null => {
    const current = stateRef.current;
    if (!current) return null;
    const human = current.players.find((p) => p.isHuman);
    return human ? human.id : null;
  };

  const humanChooseReveal = useCallback(
    (cardId: string) => {
      const playerId = getHumanId();
      if (!playerId) return;
      dispatchHumanAction({ type: 'CHOOSE_REVEAL', playerId, cardId });
    },
    [dispatchHumanAction],
  );

  const humanCheck = useCallback(() => {
    const playerId = getHumanId();
    if (!playerId) return;
    dispatchHumanAction({ type: 'BET_CHECK', playerId });
  }, [dispatchHumanAction]);

  const humanCall = useCallback(() => {
    const playerId = getHumanId();
    if (!playerId) return;
    dispatchHumanAction({ type: 'BET_CALL', playerId });
  }, [dispatchHumanAction]);

  const humanRaise = useCallback(
    (targetTotalBet: number) => {
      const current = stateRef.current;
      const playerId = getHumanId();
      if (!current || !playerId) return;
      const bounds = getBetBounds(current, playerId);
      if (!bounds.canRaise) return;
      const clamped = Math.max(
        bounds.minRaiseTo,
        Math.min(bounds.maxRaiseTo, Math.round(targetTotalBet)),
      );
      dispatchHumanAction({ type: 'BET_RAISE', playerId, targetTotalBet: clamped });
    },
    [dispatchHumanAction],
  );

  const humanFold = useCallback(() => {
    const playerId = getHumanId();
    if (!playerId) return;
    dispatchHumanAction({ type: 'BET_FOLD', playerId });
  }, [dispatchHumanAction]);

  const humanHit = useCallback(() => {
    const playerId = getHumanId();
    if (!playerId) return;
    dispatchHumanAction({ type: 'HIT', playerId });
  }, [dispatchHumanAction]);

  const humanStay = useCallback(() => {
    const playerId = getHumanId();
    if (!playerId) return;
    dispatchHumanAction({ type: 'STAY', playerId });
  }, [dispatchHumanAction]);

  const nextRound = useCallback(() => {
    dispatchHumanAction({ type: 'NEXT_ROUND' });
  }, [dispatchHumanAction]);

  const inGame = screen === 'game';

  return {
    state,
    hasSavedMatch,
    inGame,
    screen,
    activeModal,
    setActiveModal,
    counterOpen,
    setCounterOpen,
    showdownVisible,
    setShowdownVisible,
    settings,
    updateSettings,
    stats,
    resetAllStats,
    startNewMatch,
    continueSavedMatch,
    returnHome,
    exitApp,
    dispatchHumanAction,
    humanChooseReveal,
    humanCheck,
    humanCall,
    humanRaise,
    humanFold,
    humanHit,
    humanStay,
    nextRound,
    isAiThinking,
    exitToast,
    vfx,
  };
}
