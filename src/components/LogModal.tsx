import { ScrollText, X } from 'lucide-react';
import type { RoundLogEntry, ShowdownResult } from '../game/types';
import { getShortSeatName } from '../utils/tableLayout';
import { IconBox } from './IconBox';

interface LogModalProps {
  open: boolean;
  logs: RoundLogEntry[];
  onClose: () => void;
}

const REASON_SHORT: Record<ShowdownResult['reason'], string> = {
  all_folded: '전원 폴드',
  all_bust: '전원 버스트',
  best_hand: '최고 합',
  tie_split: '동점 분배',
};

export function LogModal({ open, logs, onClose }: LogModalProps) {
  if (!open) return null;

  const reversed = [...logs].reverse();

  return (
    <div
      className="overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="라운드 로그"
      onClick={onClose}
    >
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <IconBox size={20} color="var(--gold-bright)">
              <ScrollText size={18} />
            </IconBox>
            <span>라운드 로그</span>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="닫기"
          >
            <IconBox size={18}>
              <X size={18} />
            </IconBox>
          </button>
        </div>

        <div className="modal-body-scroll">
          <div className="modal-content">
            {reversed.length === 0 ? (
              <div
                style={{
                  textAlign: 'center',
                  padding: '28px 12px',
                  color: 'var(--text-muted)',
                  fontSize: '13px',
                }}
              >
                아직 완료된 라운드가 없습니다.
              </div>
            ) : (
              reversed.map((entry, idx) => {
                const deltaColor =
                  entry.humanDelta > 0
                    ? 'var(--emerald)'
                    : entry.humanDelta < 0
                      ? 'var(--crimson)'
                      : 'var(--text-muted)';
                const deltaStr =
                  entry.humanDelta > 0 ? `+${entry.humanDelta}` : `${entry.humanDelta}`;

                return (
                  <div key={`${idx}-${entry.roundNumber}-${entry.limit}-${entry.pot}`} className="sd-player-card">
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                      }}
                    >
                      <span
                        className="tnum"
                        style={{ fontSize: '12.5px', fontWeight: 800, color: 'var(--text-main)' }}
                      >
                        R{entry.roundNumber} · 앤티 {entry.ante} · 한계 {entry.limit}
                      </span>
                      <span
                        className="tnum"
                        style={{ fontSize: '12.5px', fontWeight: 900, color: deltaColor }}
                      >
                        {deltaStr}칩
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '11.5px',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <span>
                        {REASON_SHORT[entry.reason]} · 팟{' '}
                        <strong className="tnum" style={{ color: 'var(--gold-bright)' }}>
                          {entry.pot}
                        </strong>{' '}
                        → {entry.winnerNames.map((n) => getShortSeatName(n)).join(', ')}
                      </span>
                      <span className="tnum" style={{ color: 'var(--text-muted)' }}>
                        내 패{' '}
                        {entry.humanFolded
                          ? '폴드'
                          : entry.humanBust
                            ? `${entry.humanSum}(버스트)`
                            : entry.humanSum}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
