import { useEffect, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowLeft, BarChart3, Home, ScrollText, Settings, X } from 'lucide-react';
import { getBetBounds, getRoundBetCap } from './game/rules';
import { useGameController } from './hooks/useGameController';
import { ActionBar } from './components/ActionBar';
import { CasinoTable } from './components/CasinoTable';
import { CenterHub } from './components/CenterHub';
import { ChipFlightLayer } from './components/ChipFlightLayer';
import { CounterDrawer } from './components/CounterDrawer';
import { HomeScreen } from './components/HomeScreen';
import { LogModal } from './components/LogModal';
import { OpponentSeat } from './components/OpponentSeat';
import { PlayerHand } from './components/PlayerHand';
import { RulesModal } from './components/RulesModal';
import { ShowdownOverlay } from './components/ShowdownOverlay';
import { StatsSettingsModal } from './components/StatsSettingsModal';
import { VictoryVfxLayer } from './components/VictoryVfxLayer';
import { IconBox } from './components/IconBox';

export function App() {
  const ctrl = useGameController();
  const {
    state,
    hasSavedMatch,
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
  } = ctrl;

  const [selectedRevealCardId, setSelectedRevealCardId] = useState<string | null>(null);
  const [visibleToastSeq, setVisibleToastSeq] = useState<number | null>(null);
  const [raiseOpen, setRaiseOpen] = useState<boolean>(false);

  // Reset reveal card selection whenever round or phase changes
  useEffect(() => {
    setSelectedRevealCardId(null);
  }, [state?.roundNumber, state?.phase]);

  // Brief per-seat or system action toast display
  const lastToastSeq = state?.lastActionToast?.seq ?? null;
  useEffect(() => {
    if (lastToastSeq === null) {
      setVisibleToastSeq(null);
      return;
    }
    setVisibleToastSeq(lastToastSeq);
    const id = setTimeout(() => {
      setVisibleToastSeq((curr) => (curr === lastToastSeq ? null : curr));
    }, 1800);
    return () => clearTimeout(id);
  }, [lastToastSeq]);

  const human = state?.players.find((p) => p.isHuman) ?? null;
  const opponents = state
    ? [...state.players]
        .filter((p) => !p.isHuman)
        .sort((a, b) => a.seatIndex - b.seatIndex)
    : [];

  const isHumanTurn = Boolean(
    state && human && state.activeTurnPlayerId === human.id,
  );
  const activePlayer =
    state && state.activeTurnPlayerId
      ? state.players.find((p) => p.id === state.activeTurnPlayerId) ?? null
      : null;

  const betBounds =
    state && human && (state.phase === 'BETTING_1' || state.phase === 'BETTING_2')
      ? getBetBounds(state, human.id)
      : null;

  const roundBetCap = state ? getRoundBetCap(state) : 0;

  const selectedRevealCard =
    human && selectedRevealCardId
      ? human.hand.find((c) => c.id === selectedRevealCardId) ?? null
      : null;

  const handleConfirmReveal = () => {
    if (!selectedRevealCardId) return;
    humanChooseReveal(selectedRevealCardId);
    setSelectedRevealCardId(null);
  };

  const handleSelectCard = (cardId: string) => {
    if (!state || !human) return;
    if (state.phase !== 'CHOOSE_REVEAL' || !isHumanTurn || human.folded || human.eliminated) {
      return;
    }
    setSelectedRevealCardId((curr) => (curr === cardId ? null : cardId));
  };

  const handleRematch = () => {
    if (!state) return;
    startNewMatch({
      playerCount: state.config.playerCount,
      startingChips: state.config.startingChips,
      difficulty: state.config.difficulty,
      endMode: state.config.endMode,
      selectedPersonas: state.config.selectedPersonas,
    });
  };

  const revealAllOnTable = Boolean(
    state && (state.phase === 'SHOWDOWN' || state.phase === 'MATCH_END'),
  );

  const showToastForOpponent = (playerId: string): string | null => {
    if (
      state?.lastActionToast &&
      visibleToastSeq === state.lastActionToast.seq &&
      state.lastActionToast.playerId === playerId
    ) {
      return state.lastActionToast.text;
    }
    return null;
  };

  const systemToastText =
    state?.lastActionToast &&
    visibleToastSeq === state.lastActionToast.seq &&
    state.lastActionToast.playerId === 'system'
      ? state.lastActionToast.text
      : null;

  // Allow header, modals, and drawers to receive taps immediately even during showdown VFX
  const handleSkipCapture = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!vfx.isSkippable || activeModal !== null || counterOpen) return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest('.game-header, .modal-sheet, .overlay-backdrop, .drawer-sheet')
    ) {
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    vfx.skipActiveSequence();
  };

  const displayPot = state ? (vfx.displayPot ?? state.pot) : 0;
  const humanWinGlow = Boolean(human && vfx.winnerGlowIds.includes(human.id));
  const calmWinBeam = Boolean(vfx.calmWinnerIds.length > 0 && !humanWinGlow);

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
      }}
      onPointerDownCapture={handleSkipCapture}
    >
      {screen === 'home' || !state || !human ? (
        <HomeScreen
          hasSavedMatch={hasSavedMatch}
          settings={settings}
          onStartNewMatch={startNewMatch}
          onContinueMatch={continueSavedMatch}
          onOpenRules={() => setActiveModal('rules')}
          onOpenStats={() => setActiveModal('stats')}
          onOpenSettings={() => setActiveModal('settings')}
        />
      ) : (
        <div
          className="app-shell safe-container table-felt-bg"
          data-raise-open={raiseOpen ? 'true' : 'false'}
        >
          {/* Top Slim Header */}
          <header className="game-header">
            <div className="header-info">
              <button
                type="button"
                className="icon-btn"
                onClick={() => setActiveModal('exit_confirm')}
                aria-label="홈으로 돌아가기"
              >
                <IconBox size={16}>
                  <ArrowLeft size={16} />
                </IconBox>
              </button>

              <div className="header-round-pill tnum">
                <span>R{state.roundNumber}</span>
                <span className="ante-sep">·</span>
                <span>
                  앤티 <strong className="ante-val">{state.ante}</strong>
                </span>
              </div>
            </div>

            <div className="header-actions">
              <button
                type="button"
                className={`icon-btn ${counterOpen ? 'active-gold' : ''}`}
                onClick={() => setCounterOpen((v) => !v)}
                aria-label="카드 카운터"
              >
                <IconBox size={14}>
                  <BarChart3 size={14} />
                </IconBox>
                <span>카운터</span>
              </button>

              <button
                type="button"
                className="icon-btn"
                onClick={() => setActiveModal('log')}
                aria-label="라운드 로그"
              >
                <IconBox size={14}>
                  <ScrollText size={14} />
                </IconBox>
              </button>

              <button
                type="button"
                className="icon-btn"
                onClick={() => setActiveModal('settings')}
                aria-label="설정"
              >
                <IconBox size={14}>
                  <Settings size={14} />
                </IconBox>
              </button>
            </div>
          </header>

          {/* System Round-Start Banner Toast (never attached to AI seat) */}
          {systemToastText && (
            <div className="system-round-toast tnum" role="status" aria-live="polite">
              {systemToastText}
            </div>
          )}

          {/* Main Portrait Table */}
          <main className="game-table">
            {/* 3/4 High-Angle Emerald Casino Table with Symmetric Arc Opponents & Felt Hero */}
            <CasinoTable
              opponents={opponents}
              isHumanWinGlow={humanWinGlow}
              isCalmWinBeam={calmWinBeam}
              renderSeat={(opp, { compact, toastDir }) => (
                <OpponentSeat
                  player={opp}
                  isDealer={state.firstPlayerId === opp.id}
                  isTurn={state.activeTurnPlayerId === opp.id}
                  revealAll={revealAllOnTable}
                  compact={compact}
                  toastDir={toastDir}
                  toastText={showToastForOpponent(opp.id)}
                  displayChips={vfx.displayChipsById?.[opp.id]}
                  deltaChipBadge={vfx.deltaBadges[opp.id] ?? null}
                  isRoundWinner={vfx.winnerGlowIds.includes(opp.id)}
                  isCalmWinner={vfx.calmWinnerIds.includes(opp.id)}
                  isBonusWinner={vfx.bonusWinnerIds.includes(opp.id)}
                />
              )}
              centerHub={
                <CenterHub
                  limit={state.limit}
                  deckRemaining={state.deck.length}
                  pot={displayPot}
                  currentBet={state.currentBet}
                  roundBetCap={roundBetCap}
                  phase={state.phase}
                  isHumanTurn={isHumanTurn}
                  potBounceSeq={vfx.potBounceSeq}
                  dieRollSeq={vfx.dieRollSeq}
                />
              }
            />

            {/* Player Fan Hand */}
            <PlayerHand
              player={human}
              limit={state.limit}
              phase={state.phase}
              isDealer={state.firstPlayerId === human.id}
              isTurn={isHumanTurn}
              selectedCardId={selectedRevealCardId}
              onSelectCard={handleSelectCard}
              displayChips={vfx.displayChipsById?.[human.id]}
              deltaChipBadge={vfx.deltaBadges[human.id] ?? null}
              isRoundWinner={humanWinGlow}
              isCalmWinner={vfx.calmWinnerIds.includes(human.id)}
              isBonusWinner={vfx.bonusWinnerIds.includes(human.id)}
            />

            {/* Bevel Metal/Gold Thumb-Zone Console */}
            <ActionBar
              phase={state.phase}
              pot={state.pot}
              isHumanTurn={isHumanTurn}
              isAiThinking={isAiThinking}
              thinkingName={activePlayer && !activePlayer.isHuman ? activePlayer.name : undefined}
              humanFolded={human.folded}
              humanStayed={human.stayed}
              humanEliminated={human.eliminated}
              deckRemaining={state.deck.length}
              betBounds={betBounds}
              selectedRevealCardId={selectedRevealCardId}
              selectedRevealValue={selectedRevealCard ? selectedRevealCard.value : null}
              onConfirmReveal={handleConfirmReveal}
              onCheck={humanCheck}
              onCall={humanCall}
              onRaise={humanRaise}
              onFold={humanFold}
              onHit={humanHit}
              onStay={humanStay}
              onOpenShowdown={() => setShowdownVisible(true)}
              onFastForward={fastForwardToMatchEnd}
              onRaiseOpenChange={setRaiseOpen}
            />
          </main>

          {/* Subtle Skip Hint Pill during Stage 1/2 Showdown (only when no modal/drawer open) */}
          {vfx.isSkippable && activeModal === null && !counterOpen && (
            <div className="skip-hint-pill" aria-hidden="true">
              탭하면 결과 바로 보기
            </div>
          )}

          {/* Card Counter Drawer (hidden by default) */}
          <CounterDrawer
            open={counterOpen}
            state={state}
            viewerId={human.id}
            showProb={settings.showProbInCounter}
            onToggleShowProb={(next) => updateSettings({ showProbInCounter: next })}
            onClose={() => setCounterOpen(false)}
          />

          {/* Showdown / Match End Overlay */}
          <ShowdownOverlay
            open={showdownVisible}
            state={state}
            humanEliminated={human.eliminated}
            onClose={() => setShowdownVisible(false)}
            onNextRound={nextRound}
            onFastForward={fastForwardToMatchEnd}
            onRematch={handleRematch}
            onReturnHome={returnHome}
          />

          {/* Chip Flight Layer mounted inside .app-shell to match measureAnchor() coordinates */}
          <ChipFlightLayer flights={vfx.activeFlights} onLand={vfx.onFlightLand} />
        </div>
      )}

      {/* Global Victory VFX Overlay Layer (pointer-events: none) */}
      <VictoryVfxLayer
        banner={vfx.banner}
        confettiTriggerSeq={vfx.confettiTriggerSeq}
      />

      {/* Global Modals */}
      <RulesModal
        open={activeModal === 'rules'}
        onClose={() => setActiveModal(null)}
      />

      <LogModal
        open={activeModal === 'log'}
        logs={state ? state.logs : stats.recentLogs}
        onClose={() => setActiveModal(null)}
      />

      <StatsSettingsModal
        open={activeModal === 'stats' || activeModal === 'settings'}
        initialTab={activeModal === 'settings' ? 'settings' : 'stats'}
        stats={stats}
        settings={settings}
        onUpdateSettings={updateSettings}
        onResetStats={resetAllStats}
        onClose={() => setActiveModal(null)}
      />

      {/* Exit Confirmation Modal */}
      {activeModal === 'exit_confirm' && (
        <div
          className="overlay-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="홈으로 이동 확인"
          onClick={() => setActiveModal(null)}
        >
          <div
            className="modal-sheet"
            style={{ maxWidth: '340px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div className="modal-title">
                <IconBox size={18} color="var(--gold-bright)">
                  <Home size={17} />
                </IconBox>
                <span>홈으로 돌아가기</span>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setActiveModal(null)}
                aria-label="닫기"
              >
                <IconBox size={16}>
                  <X size={16} />
                </IconBox>
              </button>
            </div>
            <div className="modal-content">
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                현재 진행 중인 게임은 자동으로 저장됩니다. 홈 화면의{' '}
                <strong style={{ color: 'var(--emerald)' }}>이어하기</strong> 버튼으로 언제든 계속할 수 있습니다.
              </p>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="act-btn ghost"
                style={{ minHeight: '42px', fontSize: '13px' }}
                onClick={() => setActiveModal(null)}
              >
                계속 플레이
              </button>
              <button
                type="button"
                className="act-btn gold"
                style={{ minHeight: '42px', fontSize: '13px' }}
                onClick={returnHome}
              >
                홈으로
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Toast */}
      {exitToast && (
        <div className="floating-toast" role="status" aria-live="polite">
          {exitToast}
        </div>
      )}
    </div>
  );
}

export default App;
