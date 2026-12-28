import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameAction, GameState, MatchConfig } from '../game/types';
import { applyAction, createMatch } from '../game/engine';
import { chooseAiAction } from '../game/ai';
import { getBetBounds, getHandSum, isBust } from '../game/rules';
import { setSoundEnabled, soundSynth, triggerHaptic } from '../audio/soundSynth';
import {
  type AppSettings,
  type PlayerStats,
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
import {
  buildAnteEvent,
  buildBetEvent,
  buildPayoutRollupSnapshot,
  buildPayoutTransfers,
  buildShowdownBanner,
  computeDidHumanWinMatch,
} from './transitionVfx';
import { useBackButtonHandler } from './useBackButtonHandler';
import { useChipFlights } from './useChipFlights';

export type ActiveModal = 'rules' | 'log' | 'stats' | 'settings' | 'exit_confirm' | null;
export type AppScreen = 'home' | 'game';

function createMatchKey(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function deriveLoadedMatchKey(state: GameState): string {
  const chipsSig = state.players.map((p) => `${p.id}:${p.chips}`).join(',');
  return `saved-${state.config.playerCount}-${state.config.startingChips}-${state.config.difficulty}-r${state.roundNumber}-p${state.pot}-l${state.limit}-a${state.ante}-${chipsSig}`;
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
  const [raiseOpen, setRaiseOpen] = useState<boolean>(false);
  const [showdownVisible, setShowdownVisible] = useState<boolean>(false);
  const [exitToast, setExitToast] = useState<string | null>(null);

  const vfx = useChipFlights(settings.aiSpeed, settings.hapticsEnabled, settings.soundEnabled);

  const settingsRef = useRef<AppSettings>(settings);
  const statsRef = useRef<PlayerStats>(stats);
  const screenRef = useRef<AppScreen>(screen);
  const activeModalRef = useRef<ActiveModal>(activeModal);
  const counterOpenRef = useRef<boolean>(counterOpen);
  const pendingShowdownAfterOverlayRef = useRef<boolean>(false);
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
      const anteEvent = buildAnteEvent(nextState);

      deferredVfxTimerRef.current = setTimeout(() => {
        deferredVfxTimerRef.current = null;
        if (screenRef.current !== 'game') return;
        vfxRef.current.triggerDieRoll();
        if (anteEvent) {
          vfxRef.current.emitEvent(anteEvent);
        }
      }, 40);
    },
    [clearDeferredVfxTimer],
  );

  const openShowdownWhenClear = useCallback(() => {
    if (activeModalRef.current !== null || counterOpenRef.current) {
      pendingShowdownAfterOverlayRef.current = true;
      return;
    }
    pendingShowdownAfterOverlayRef.current = false;
    setShowdownVisible(true);
  }, []);

  const emitVfxForTransition = useCallback(
    (prev: GameState, next: GameState, action: GameAction) => {
      if (prev === next) return;

      if (next.phase === 'SHOWDOWN' && prev.phase !== 'SHOWDOWN') {
        vfxRef.current.emitEvent({
          kind: 'payout',
          isMatchEnd: false,
          transfers: buildPayoutTransfers(next),
          banner: buildShowdownBanner(next, false),
          ...buildPayoutRollupSnapshot(prev, next),
          onComplete: openShowdownWhenClear,
        });
        return;
      }

      if (next.phase === 'MATCH_END' && prev.phase !== 'MATCH_END') {
        setShowdownVisible(false);
        vfxRef.current.emitEvent({
          kind: 'payout',
          isMatchEnd: true,
          transfers: buildPayoutTransfers(next),
          banner: buildShowdownBanner(next, true),
          ...buildPayoutRollupSnapshot(prev, next),
          onComplete: openShowdownWhenClear,
        });
        return;
      }

      if (action.type === 'NEXT_ROUND') {
        pendingShowdownAfterOverlayRef.current = false;
        setShowdownVisible(false);
        scheduleAnteVfx(next);
        return;
      }

      if (action.type === 'BET_CALL' || action.type === 'BET_RAISE') {
        const betEvent = buildBetEvent(prev, next, action.playerId);
        if (betEvent) {
          vfxRef.current.emitEvent(betEvent);
        }
      }
    },
    [openShowdownWhenClear, scheduleAnteVfx],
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

  // Close raise sheet automatically if phase leaves betting.
  useEffect(() => {
    if (state?.phase !== 'BETTING_1' && state?.phase !== 'BETTING_2') {
      setRaiseOpen(false);
    }
  }, [state?.phase]);

  // Show deferred ShowdownOverlay once any open modal or CounterDrawer closes.
  useEffect(() => {
    if (
      activeModal === null &&
      !counterOpen &&
      pendingShowdownAfterOverlayRef.current &&
      (state?.phase === 'SHOWDOWN' || state?.phase === 'MATCH_END')
    ) {
      pendingShowdownAfterOverlayRef.current = false;
      setShowdownVisible(true);
    }
  }, [activeModal, counterOpen, state?.phase]);

  // Idempotent round / match-end stats recording (never double-counts in StrictMode).
  useEffect(() => {
    if (!state || screen !== 'game') return;

    if (state.phase === 'SHOWDOWN') {
      const roundKey = `${matchIdRef.current}:${state.roundNumber}`;
      if (!recordedRoundsRef.current.has(roundKey)) {
        recordedRoundsRef.current.add(roundKey);
        const entry = state.logs[state.logs.length - 1];
        if (entry && entry.roundNumber === state.roundNumber && !isSpectatingRound(state)) {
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

  const isPausedByOverlay = Boolean(activeModal !== null || counterOpen);

  const activePlayer =
    state && state.activeTurnPlayerId
      ? state.players.find((p) => p.id === state.activeTurnPlayerId) ?? null
      : null;

  const isAiThinking = Boolean(
    screen === 'game' &&
      state &&
      !isPausedByOverlay &&
      activePlayer &&
      !activePlayer.isHuman &&
      (state.phase === 'CHOOSE_REVEAL' ||
        state.phase === 'BETTING_1' ||
        state.phase === 'HIT_STAY' ||
        state.phase === 'BETTING_2'),
  );

  // Schedule AI turns with guaranteed clearTimeout cleanup; pause whenever ANY overlay/drawer is open.
  const turnRound = state?.roundNumber;
  const turnPhase = state?.phase;
  const turnPlayerId = state?.activeTurnPlayerId ?? null;
  const turnActionSeq = state?.lastActionToast?.seq;

  useEffect(() => {
    const currentState = stateRef.current;
    if (screen !== 'game' || !currentState || isPausedByOverlay) return;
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
    isPausedByOverlay,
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
      setRaiseOpen(false);
      pendingShowdownAfterOverlayRef.current = false;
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
    if (saved.phase === 'SHOWDOWN') {
      recordedRoundsRef.current.add(`${matchIdRef.current}:${saved.roundNumber}`);
    }
    setActiveModal(null);
    setCounterOpen(false);
    setRaiseOpen(false);
    pendingShowdownAfterOverlayRef.current = false;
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
    setRaiseOpen(false);
    pendingShowdownAfterOverlayRef.current = false;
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

  const inGame = screen === 'game';

  useBackButtonHandler({
    hasActiveModal: activeModal !== null,
    counterOpen,
    raiseOpen,
    isSkippable: vfx.isSkippable,
    showdownVisible,
    inGame,
    onSkipVfx: vfx.skipActiveSequence,
    onCloseCounter: () => setCounterOpen(false),
    onCloseRaise: () => setRaiseOpen(false),
    onCloseShowdown: () => setShowdownVisible(false),
    onCloseModal: () => setActiveModal(null),
    onOpenExitConfirm: () => setActiveModal('exit_confirm'),
    onExitApp: exitApp,
  });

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

  const fastForwardToMatchEnd = useCallback(() => {
    soundSynth.unlock();
    const initial = stateRef.current;
    if (!initial) return;
    if (initial.phase === 'MATCH_END') {
      setShowdownVisible(true);
      return;
    }

    clearDeferredVfxTimer();
    vfxRef.current.clearAllVfx();

    let curr = initial;
    const MAX_STEPS = 5000;
    for (let i = 0; i < MAX_STEPS; i++) {
      if (curr.phase === 'MATCH_END') break;
      if (curr.phase === 'SHOWDOWN') {
        const next = applyAction(curr, { type: 'NEXT_ROUND' });
        if (next === curr) break;
        curr = next;
        continue;
      }
      if (!curr.activeTurnPlayerId) break;
      const action = chooseAiAction(curr, curr.activeTurnPlayerId);
      if (!action) break;
      const next = applyAction(curr, action);
      if (next === curr) break;
      curr = next;
    }

    stateRef.current = curr;
    setState(curr);
    setCounterOpen(false);
    setRaiseOpen(false);
    setActiveModal(null);
    pendingShowdownAfterOverlayRef.current = false;
    setShowdownVisible(curr.phase === 'MATCH_END' || curr.phase === 'SHOWDOWN');
    if (curr.phase !== 'MATCH_END') {
      showToast('시뮬레이션이 조기 종료되었습니다. 현재 상태에서 이어서 진행합니다.');
    } else {
      soundSynth.playButtonTap();
    }
  }, [clearDeferredVfxTimer, showToast]);

  return {
    state,
    hasSavedMatch,
    inGame,
    screen,
    activeModal,
    setActiveModal,
    counterOpen,
    setCounterOpen,
    raiseOpen,
    setRaiseOpen,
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
    fastForwardToMatchEnd,
    isAiThinking,
    exitToast,
    vfx,
  };
}
