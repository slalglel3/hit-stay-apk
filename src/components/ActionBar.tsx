import { useEffect, useState } from 'react';
import { Check, Eye, FastForward, Hand, Plus, XCircle } from 'lucide-react';
import type { BetBounds, RoundPhase } from '../game/types';
import { IconBox } from './IconBox';

interface ActionBarProps {
  phase: RoundPhase;
  pot?: number;
  isHumanTurn: boolean;
  isAiThinking: boolean;
  thinkingName?: string;
  humanFolded: boolean;
  humanStayed: boolean;
  humanEliminated?: boolean;
  deckRemaining: number;
  betBounds: BetBounds | null;
  selectedRevealCardId: string | null;
  selectedRevealValue: number | null;
  onConfirmReveal: () => void;
  onCheck: () => void;
  onCall: () => void;
  onRaise: (targetTotalBet: number) => void;
  onFold: () => void;
  onHit: () => void;
  onStay: () => void;
  onOpenShowdown: () => void;
  onFastForward?: () => void;
  onRaiseOpenChange?: (open: boolean) => void;
}

export function ActionBar({
  phase,
  pot = 0,
  isHumanTurn,
  isAiThinking,
  thinkingName,
  humanFolded,
  humanStayed,
  humanEliminated = false,
  deckRemaining,
  betBounds,
  selectedRevealCardId,
  selectedRevealValue,
  onConfirmReveal,
  onCheck,
  onCall,
  onRaise,
  onFold,
  onHit,
  onStay,
  onOpenShowdown,
  onFastForward,
  onRaiseOpenChange,
}: ActionBarProps) {
  const [raiseOpen, setRaiseOpen] = useState(false);
  const [raiseTarget, setRaiseTarget] = useState(0);

  const minRaiseTo = betBounds?.minRaiseTo ?? 0;
  const canRaiseNow = betBounds?.canRaise ?? false;

  useEffect(() => {
    setRaiseOpen(false);
    if (canRaiseNow) {
      setRaiseTarget(minRaiseTo);
    }
  }, [phase, isHumanTurn, minRaiseTo, canRaiseNow]);

  useEffect(() => {
    const isBettingActive =
      (phase === 'BETTING_1' || phase === 'BETTING_2') &&
      isHumanTurn &&
      !isAiThinking &&
      canRaiseNow;
    onRaiseOpenChange?.(raiseOpen && isBettingActive);
  }, [raiseOpen, phase, isHumanTurn, isAiThinking, canRaiseNow, onRaiseOpenChange]);

  if (phase === 'SHOWDOWN' || phase === 'MATCH_END') {
    return (
      <div className="action-bar console-panel">
        <button type="button" className="act-btn gold" onClick={onOpenShowdown}>
          <IconBox size={16}>
            <Eye size={15} />
          </IconBox>
          <span>{phase === 'MATCH_END' ? '최종 결과 보기' : '결과 보기'}</span>
        </button>
      </div>
    );
  }

  if (humanEliminated) {
    return (
      <div className="action-bar console-panel">
        <div className="action-row" style={{ alignItems: 'center' }}>
          <div className="thinking-bar" style={{ flex: '1 1 0%', minHeight: '44px' }}>
            <span>관전 중</span>
            <span className="thinking-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
          </div>
          {onFastForward && (
            <button
              type="button"
              className="act-btn gold"
              style={{ flex: '0 0 auto', padding: '8px 14px', minHeight: '44px' }}
              onClick={onFastForward}
            >
              <IconBox size={15}>
                <FastForward size={14} />
              </IconBox>
              <span>결과 즉시 보기</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  if (isAiThinking || !isHumanTurn) {
    const label = humanFolded
      ? '폴드 대기 중'
      : phase === 'HIT_STAY' && humanStayed
        ? 'STAY 대기 중'
        : thinkingName
          ? `${thinkingName} 고민 중`
          : '상대 턴 진행 중';
    return (
      <div className="action-bar console-panel">
        <div className="thinking-bar">
          <span>{label}</span>
          <span className="thinking-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        </div>
      </div>
    );
  }

  if (phase === 'CHOOSE_REVEAL') {
    const hasSelection = selectedRevealCardId !== null;
    return (
      <div className="action-bar console-panel">
        <div className="action-hint">
          {hasSelection
            ? `선택한 카드 [${selectedRevealValue}]를 공개합니다`
            : '공개할 카드 1장을 탭해 선택하세요'}
        </div>
        <button
          type="button"
          className="act-btn gold"
          disabled={!hasSelection}
          onClick={onConfirmReveal}
        >
          <IconBox size={16}>
            <Eye size={15} />
          </IconBox>
          <span>
            {hasSelection ? `선택 카드 공개 (${selectedRevealValue})` : '선택 카드 공개'}
          </span>
        </button>
      </div>
    );
  }

  if (phase === 'HIT_STAY') {
    const deckEmpty = deckRemaining <= 0;
    return (
      <div className="action-bar console-panel">
        {deckEmpty && (
          <div className="action-hint" style={{ color: '#FF9A9A' }}>
            덱 소진 — HIT 불가 (STAY 진행)
          </div>
        )}
        <div className="action-row">
          <button
            type="button"
            className="act-btn hit-neon"
            disabled={deckEmpty}
            onClick={onHit}
          >
            <IconBox size={18}>
              <Plus size={18} strokeWidth={3} />
            </IconBox>
            <span>{deckEmpty ? '덱 소진' : 'HIT'}</span>
          </button>
          <button type="button" className="act-btn stay-neon" onClick={onStay}>
            <IconBox size={17}>
              <Hand size={16} strokeWidth={2.5} />
            </IconBox>
            <span>STAY</span>
          </button>
        </div>
      </div>
    );
  }

  // BETTING_1 or BETTING_2
  if (!betBounds) {
    return null;
  }

  const minR = betBounds.minRaiseTo;
  const maxR = betBounds.maxRaiseTo;
  const isSingleRaiseStep = minR === maxR;
  const halfPotTarget = Math.min(
    maxR,
    Math.max(minR, Math.round(betBounds.currentBet + pot * 0.5)),
  );
  const safeTarget = Math.min(maxR, Math.max(minR, raiseTarget));
  const extraFromCurrent = Math.max(
    0,
    safeTarget - (betBounds.currentBet - betBounds.toCall),
  );

  const quickButtons: { label: string; value: number }[] = [];
  if (!isSingleRaiseStep) {
    quickButtons.push({ label: `+1 (${minR})`, value: minR });
    if (halfPotTarget !== minR && halfPotTarget !== maxR) {
      quickButtons.push({ label: `1/2 팟 (${halfPotTarget})`, value: halfPotTarget });
    }
    if (maxR !== minR) {
      quickButtons.push({ label: `MAX (${maxR})`, value: maxR });
    }
  }

  const toggleRaise = () => {
    if (!betBounds.canRaise) return;
    if (!raiseOpen) {
      setRaiseTarget(minR);
      setRaiseOpen(true);
    } else {
      setRaiseOpen(false);
    }
  };

  return (
    <div className="action-bar console-panel">
      {raiseOpen && betBounds.canRaise && (
        <div className="raise-panel">
          {isSingleRaiseStep ? (
            <div className="raise-top tnum" style={{ justifyContent: 'center' }}>
              <span style={{ color: 'var(--gold-bright)', fontWeight: 900, fontSize: '13px' }}>
                +1 레이즈 (총 {minR}칩) · 추가 +{extraFromCurrent}
              </span>
            </div>
          ) : (
            <>
              <div className="raise-top tnum">
                <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>
                  총 투입 (Cap {maxR})
                </span>
                <span style={{ color: 'var(--gold-bright)', fontWeight: 900, fontSize: '13.5px' }}>
                  {safeTarget}칩{' '}
                  <span style={{ color: 'var(--text-secondary)', fontSize: '11px', fontWeight: 600 }}>
                    (+{extraFromCurrent})
                  </span>
                </span>
              </div>

              <input
                type="range"
                className="noir-slider"
                min={minR}
                max={maxR}
                step={1}
                value={safeTarget}
                onChange={(e) => setRaiseTarget(Number(e.target.value))}
                aria-label="레이즈 금액 조절"
              />

              <div className="raise-quick-row tnum">
                {quickButtons.map((qb) => (
                  <button
                    key={`${qb.label}-${qb.value}`}
                    type="button"
                    className={`raise-quick-btn ${safeTarget === qb.value ? 'active' : ''}`}
                    onClick={() => setRaiseTarget(qb.value)}
                  >
                    {qb.label}
                  </button>
                ))}
              </div>
            </>
          )}

          <div className="action-row">
            <button
              type="button"
              className="act-btn ghost"
              style={{ flex: '0 0 74px', minHeight: '40px', fontSize: '12.5px' }}
              onClick={() => setRaiseOpen(false)}
            >
              취소
            </button>
            <button
              type="button"
              className="act-btn gold"
              style={{ minHeight: '40px', fontSize: '13px' }}
              onClick={() => {
                setRaiseOpen(false);
                onRaise(safeTarget);
              }}
            >
              {isSingleRaiseStep ? `+1 레이즈 확정 (${minR})` : `레이즈 확정 ${safeTarget}`}
            </button>
          </div>
        </div>
      )}

      {!raiseOpen && (
        <div className="action-row">
          {betBounds.canFold && (
            <button
              type="button"
              className="act-btn crimson"
              onClick={onFold}
            >
              <IconBox size={15}>
                <XCircle size={14} />
              </IconBox>
              <span>폴드</span>
            </button>
          )}

          {betBounds.canCheck ? (
            <button type="button" className="act-btn emerald" onClick={onCheck}>
              <IconBox size={15}>
                <Check size={15} />
              </IconBox>
              <span>체크</span>
            </button>
          ) : (
            <button
              type="button"
              className="act-btn emerald"
              disabled={!betBounds.canCall}
              onClick={onCall}
            >
              <span className="tnum">콜 {betBounds.toCall}</span>
            </button>
          )}

          <button
            type="button"
            className="act-btn outline-gold"
            disabled={!betBounds.canRaise}
            onClick={toggleRaise}
          >
            <span>레이즈</span>
            {!betBounds.canRaise && <span className="act-btn-sub">(상한)</span>}
          </button>
        </div>
      )}
    </div>
  );
}
