import { useEffect, useState } from 'react';
import { Check, Eye, Hand, Plus, XCircle } from 'lucide-react';
import type { BetBounds, RoundPhase } from '../game/types';

interface ActionBarProps {
  phase: RoundPhase;
  isHumanTurn: boolean;
  isAiThinking: boolean;
  thinkingName?: string;
  humanFolded: boolean;
  humanStayed: boolean;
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
}

export function ActionBar({
  phase,
  isHumanTurn,
  isAiThinking,
  thinkingName,
  humanFolded,
  humanStayed,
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

  if (phase === 'SHOWDOWN' || phase === 'MATCH_END') {
    return (
      <div className="action-bar console-panel">
        <button type="button" className="act-btn gold" onClick={onOpenShowdown}>
          <span
            className="icon-box"
            style={{ width: '16px', height: '16px', minWidth: '16px', minHeight: '16px' }}
          >
            <Eye size={15} />
          </span>
          <span>{phase === 'MATCH_END' ? '최종 결과 보기' : '결과 보기'}</span>
        </button>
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
          <span
            className="icon-box"
            style={{ width: '16px', height: '16px', minWidth: '16px', minHeight: '16px' }}
          >
            <Eye size={15} />
          </span>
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
            <span
              className="icon-box"
              style={{ width: '18px', height: '18px', minWidth: '18px', minHeight: '18px' }}
            >
              <Plus size={18} strokeWidth={3} />
            </span>
            <span>{deckEmpty ? '덱 소진' : 'HIT'}</span>
          </button>
          <button type="button" className="act-btn stay-neon" onClick={onStay}>
            <span
              className="icon-box"
              style={{ width: '17px', height: '17px', minWidth: '17px', minHeight: '17px' }}
            >
              <Hand size={16} strokeWidth={2.5} />
            </span>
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
  const halfR = Math.min(maxR, Math.max(minR, Math.round((minR + maxR) / 2)));
  const safeTarget = Math.min(maxR, Math.max(minR, raiseTarget));
  const extraFromCurrent = Math.max(0, safeTarget - (betBounds.currentBet - betBounds.toCall));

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
            <button
              type="button"
              className={`raise-quick-btn ${safeTarget === minR ? 'active' : ''}`}
              onClick={() => setRaiseTarget(minR)}
            >
              +1 ({minR})
            </button>
            <button
              type="button"
              className={`raise-quick-btn ${safeTarget === halfR && halfR !== minR && halfR !== maxR ? 'active' : ''}`}
              onClick={() => setRaiseTarget(halfR)}
            >
              1/2 ({halfR})
            </button>
            <button
              type="button"
              className={`raise-quick-btn ${safeTarget === maxR ? 'active' : ''}`}
              onClick={() => setRaiseTarget(maxR)}
            >
              MAX ({maxR})
            </button>
          </div>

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
              레이즈 확정 {safeTarget}
            </button>
          </div>
        </div>
      )}

      {!raiseOpen && (
        <div className="action-row">
          <button
            type="button"
            className="act-btn crimson"
            disabled={!betBounds.canFold}
            onClick={onFold}
          >
            <span
              className="icon-box"
              style={{ width: '15px', height: '15px', minWidth: '15px', minHeight: '15px' }}
            >
              <XCircle size={14} />
            </span>
            <span>폴드</span>
          </button>

          {betBounds.canCheck ? (
            <button type="button" className="act-btn emerald" onClick={onCheck}>
              <span
                className="icon-box"
                style={{ width: '15px', height: '15px', minWidth: '15px', minHeight: '15px' }}
              >
                <Check size={15} />
              </span>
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
