import { BarChart3, ShieldCheck, X } from 'lucide-react';
import { DECK_COMPOSITION } from '../game/deck';
import { getNextHitStats, getRemainingCountsForViewer } from '../game/probability';
import type { CardValue, GameState } from '../game/types';

interface CounterDrawerProps {
  open: boolean;
  state: GameState;
  viewerId: string;
  showProb: boolean;
  onToggleShowProb: (next: boolean) => void;
  onClose: () => void;
}

const ORDERED_VALUES: CardValue[] = [7, 6, 5, 4, 3, 2, 1, -1];

function fmtPct(prob: number): string {
  return `${(Math.max(0, Math.min(1, prob)) * 100).toFixed(1)}%`;
}

export function CounterDrawer({
  open,
  state,
  viewerId,
  showProb,
  onToggleShowProb,
  onClose,
}: CounterDrawerProps) {
  if (!open) return null;

  const remaining = getRemainingCountsForViewer(state, viewerId);
  const totalUnknown = ORDERED_VALUES.reduce((acc, v) => acc + (remaining[v] ?? 0), 0);
  const hitStats = getNextHitStats(state, viewerId);

  return (
    <div
      className="overlay-backdrop align-bottom"
      role="dialog"
      aria-modal="true"
      aria-label="카드 카운팅"
      onClick={onClose}
    >
      <div className="drawer-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <span
              className="icon-box"
              style={{
                width: '20px',
                height: '20px',
                minWidth: '20px',
                minHeight: '20px',
                color: 'var(--gold-bright)',
              }}
            >
              <BarChart3 size={18} />
            </span>
            <span>카드 카운터</span>
            <span
              className="tnum"
              style={{
                fontSize: '11px',
                fontWeight: 700,
                padding: '2px 7px',
                borderRadius: '999px',
                background: 'rgba(212,175,55,0.16)',
                color: 'var(--gold-bright)',
              }}
            >
              미확인 {totalUnknown}장
            </span>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="닫기"
          >
            <span
              className="icon-box"
              style={{ width: '18px', height: '18px', minWidth: '18px', minHeight: '18px' }}
            >
              <X size={18} />
            </span>
          </button>
        </div>

        <div className="modal-body-scroll">
          <div className="modal-content">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '11px',
                color: 'var(--text-muted)',
                background: 'rgba(52, 199, 138, 0.08)',
                border: '1px solid rgba(52, 199, 138, 0.22)',
                borderRadius: '10px',
                padding: '7px 10px',
              }}
            >
              <span
                className="icon-box"
                style={{
                  width: '14px',
                  height: '14px',
                  minWidth: '14px',
                  minHeight: '14px',
                  color: 'var(--emerald)',
                }}
              >
                <ShieldCheck size={14} />
              </span>
              <span>내 패 + 공개된 카드만 차감됩니다 (상대 비공개 패 미반영)</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {ORDERED_VALUES.map((val) => {
                const max = DECK_COMPOSITION[val];
                const rem = remaining[val] ?? 0;
                const pct = max > 0 ? Math.max(0, Math.min(100, (rem / max) * 100)) : 0;
                const modClass = val === -1 ? 'minus' : val === 7 ? 'seven' : '';

                return (
                  <div key={val} className="counter-row">
                    <span className={`counter-val-badge tnum ${modClass}`}>
                      {val === -1 ? '-1' : val}
                    </span>
                    <div className="counter-track">
                      <div
                        className={`counter-fill ${modClass} ${rem === 0 ? 'empty' : ''}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="counter-count tnum">
                      {rem}
                      <span> / {max}</span>
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="setting-row" style={{ marginTop: '2px' }}>
              <div className="setting-text">
                <span className="setting-label">다음 HIT 확률 표시</span>
                <span className="setting-desc">버스트 · 정확 · -1 역전 확률 계산</span>
              </div>
              <button
                type="button"
                className={`toggle-switch ${showProb ? 'on' : ''}`}
                role="switch"
                aria-checked={showProb}
                onClick={() => onToggleShowProb(!showProb)}
                aria-label="다음 HIT 확률 표시 토글"
              >
                <div className="toggle-thumb" />
              </button>
            </div>

            {showProb && (
              <div className="prob-grid">
                <div className="prob-card">
                  <span className="prob-label">버스트 확률</span>
                  <span className="prob-value tnum" style={{ color: 'var(--crimson)' }}>
                    {fmtPct(hitStats.bustProb)}
                  </span>
                </div>
                <div className="prob-card">
                  <span className="prob-label">정확 ({state.limit})</span>
                  <span className="prob-value tnum" style={{ color: 'var(--emerald)' }}>
                    {fmtPct(hitStats.exactHitProb)}
                  </span>
                </div>
                <div className="prob-card">
                  <span className="prob-label">-1 출현</span>
                  <span className="prob-value tnum" style={{ color: '#FF9A9A' }}>
                    {fmtPct(hitStats.minusOneProb)}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
