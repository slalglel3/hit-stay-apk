import { useState } from 'react';
import { Coins, Crown, Home, RotateCcw, Sparkles, Trophy, X } from 'lucide-react';
import { TROPHY_GOLD_URL } from '../assets/atlas';
import { PERSONA_LABELS, type GameState, type ShowdownResult } from '../game/types';
import { getShortSeatName } from '../utils/tableLayout';
import { CardView } from './CardView';
import { IconBox } from './IconBox';

interface ShowdownOverlayProps {
  open: boolean;
  state: GameState;
  humanEliminated?: boolean;
  onClose: () => void;
  onNextRound: () => void;
  onFastForward?: () => void;
  onRematch: () => void;
  onReturnHome: () => void;
}

const REASON_LABEL: Record<ShowdownResult['reason'], string> = {
  all_folded: '전원 폴드 독식',
  all_bust: '전원 버스트 균등 분배',
  best_hand: '최고 조합 승리',
  tie_split: '동점 균등 분배',
};

export function ShowdownOverlay({
  open,
  state,
  humanEliminated = false,
  onClose,
  onNextRound,
  onFastForward,
  onRematch,
  onReturnHome,
}: ShowdownOverlayProps) {
  const [trophyError, setTrophyError] = useState(false);

  if (!open) return null;

  const isMatchEnd = state.phase === 'MATCH_END';
  const showdown = state.lastShowdown;

  // Compute match-end final ranking sorted by chips desc
  const finalRanking = isMatchEnd
    ? [...state.players].sort((a, b) => b.chips - a.chips)
    : [];
  const humanWonMatch = isMatchEnd && finalRanking[0]?.isHuman;

  if (isMatchEnd) {
    return (
      <div
        className="overlay-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="매치 최종 결과"
      >
        <div className="modal-sheet gold-border">
          <div className="modal-header">
            <div className="modal-title">
              <IconBox size={20} color="var(--gold-bright)">
                <Trophy size={18} />
              </IconBox>
              <span>매치 종료</span>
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
              <div className="sd-reason-banner">
                {humanWonMatch && (
                  <div
                    className="trophy-pop"
                    style={{
                      width: '112px',
                      height: '112px',
                      minWidth: '112px',
                      minHeight: '112px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginBottom: '2px',
                    }}
                  >
                    {!trophyError ? (
                      <img
                        src={TROPHY_GOLD_URL}
                        alt="우승 트로피"
                        draggable={false}
                        onError={() => setTrophyError(true)}
                        style={{
                          width: '112px',
                          height: '112px',
                          objectFit: 'contain',
                          display: 'block',
                          filter: 'drop-shadow(0 8px 18px rgba(212,175,55,0.45))',
                        }}
                      />
                    ) : (
                      <Trophy size={72} color="#F0CF65" strokeWidth={1.6} />
                    )}
                  </div>
                )}

                <span
                  style={{
                    fontSize: '20px',
                    fontWeight: 900,
                    color: humanWonMatch ? 'var(--gold-bright)' : 'var(--text-main)',
                  }}
                >
                  {humanWonMatch ? '최종 우승!' : '매치 완료'}
                </span>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  총 {state.roundNumber}라운드 ·{' '}
                  {state.config.endMode === 'last_standing' ? '최후 1인 생존' : '첫 탈락 종료'}
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                {finalRanking.map((p, idx) => (
                  <div
                    key={p.id}
                    className={`sd-player-card ${idx === 0 ? 'winner' : ''}`}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
                      <span
                        className="tnum"
                        style={{
                          width: '26px',
                          height: '26px',
                          minWidth: '26px',
                          minHeight: '26px',
                          borderRadius: '50%',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 900,
                          fontSize: '12px',
                          background:
                            idx === 0 ? 'var(--gold-dim)' : 'rgba(255,255,255,0.06)',
                          color: idx === 0 ? 'var(--gold-bright)' : 'var(--text-secondary)',
                          border:
                            idx === 0
                              ? '1px solid rgba(212,175,55,0.55)'
                              : '1px solid var(--border-subtle)',
                        }}
                      >
                        {idx + 1}
                      </span>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            fontSize: '13.5px',
                            fontWeight: 800,
                            color: p.isHuman ? 'var(--gold-bright)' : 'var(--text-main)',
                          }}
                        >
                          <span>
                            {getShortSeatName(p.name)}
                            {idx === 0 ? ' 👑' : ''}
                          </span>
                          {p.persona && (
                            <span
                              style={{
                                fontSize: '9.5px',
                                fontWeight: 700,
                                padding: '1px 5px',
                                borderRadius: '999px',
                                background: 'rgba(255,255,255,0.08)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              {PERSONA_LABELS[p.persona]}
                            </span>
                          )}
                        </span>
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {p.eliminated ? '탈락' : '생존'}
                        </span>
                      </div>
                    </div>

                    <span
                      className="tnum"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '15px',
                        fontWeight: 900,
                        color: idx === 0 ? 'var(--gold-bright)' : 'var(--text-main)',
                      }}
                    >
                      <IconBox size={14} color="var(--gold)">
                        <Coins size={13} />
                      </IconBox>
                      {p.chips}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="act-btn ghost" onClick={onReturnHome}>
              <IconBox size={15}>
                <Home size={15} />
              </IconBox>
              <span>홈으로</span>
            </button>
            <button type="button" className="act-btn gold" onClick={onRematch}>
              <IconBox size={15}>
                <RotateCcw size={15} />
              </IconBox>
              <span>다시 플레이</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!showdown) return null;

  const winnerMap = new Map(showdown.winners.map((w) => [w.playerId, w]));
  const willMatchEndNext = (() => {
    const surviving = state.players.filter((p) => !p.eliminated && p.chips > 0).length;
    const bustedOut = state.players.filter((p) => !p.eliminated && p.chips === 0).length;
    if (state.config.endMode === 'first_bust_out' && bustedOut > 0) return true;
    return surviving <= 1;
  })();

  return (
    <div
      className="overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="쇼다운 결과"
    >
      <div className="modal-sheet gold-border">
        <div className="modal-header">
          <div className="modal-title">
            <IconBox size={20} color="var(--gold-bright)">
              <Crown size={18} />
            </IconBox>
            <span className="tnum">R{state.roundNumber} 쇼다운</span>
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
            <div className="sd-reason-banner">
              <span
                style={{
                  fontSize: '11.5px',
                  fontWeight: 800,
                  padding: '2px 9px',
                  borderRadius: '999px',
                  background: 'rgba(212,175,55,0.2)',
                  color: 'var(--gold-bright)',
                }}
              >
                {REASON_LABEL[showdown.reason]}
              </span>
              <span className="tnum" style={{ fontSize: '15px', fontWeight: 900 }}>
                팟 {showdown.potDistributed}칩 →{' '}
                {showdown.winners.map((w) => getShortSeatName(w.name)).join(', ')}
              </span>
              <span className="tnum" style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                한계 숫자 {state.limit}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {showdown.rankings.map((r) => {
                const winInfo = winnerMap.get(r.playerId);
                const isWinner = Boolean(winInfo);
                const playerObj = state.players.find((p) => p.id === r.playerId);
                const pct =
                  state.limit > 0
                    ? Math.max(0, Math.min(100, (Math.max(0, r.sum) / state.limit) * 100))
                    : 0;
                const barColor = r.folded
                  ? 'rgba(138,148,166,0.35)'
                  : r.isBust
                    ? 'var(--crimson)'
                    : isWinner
                      ? 'var(--gold)'
                      : 'var(--emerald)';

                return (
                  <div
                    key={r.playerId}
                    className={`sd-player-card ${isWinner ? 'winner' : ''} ${r.folded ? 'folded' : ''}`}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            fontSize: '13px',
                            fontWeight: 800,
                            color: isWinner ? 'var(--gold-bright)' : 'var(--text-main)',
                          }}
                        >
                          {getShortSeatName(r.name)}
                        </span>
                        {playerObj?.persona && (
                          <span
                            style={{
                              fontSize: '9.5px',
                              fontWeight: 700,
                              padding: '1px 5px',
                              borderRadius: '999px',
                              background: 'rgba(255,255,255,0.08)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {PERSONA_LABELS[playerObj.persona]}
                          </span>
                        )}
                        {isWinner && (
                          <span className="status-badge turn">승리</span>
                        )}
                        {winInfo && winInfo.remainderBonus > 0 && (
                          <span className="sd-bonus-chip tnum">
                            <IconBox size={10}>
                              <Sparkles size={10} />
                            </IconBox>
                            <span>+{winInfo.remainderBonus} 선 보너스</span>
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {r.folded ? (
                          <span className="status-badge fold">FOLD</span>
                        ) : r.isBust ? (
                          <span className="status-badge fold tnum">
                            합 {r.sum} (버스트)
                          </span>
                        ) : (
                          <span className="status-badge stay tnum">
                            합 {r.sum} · {r.cardCount}장
                          </span>
                        )}

                        {r.payout > 0 && (
                          <span
                            className="tnum"
                            style={{
                              fontSize: '12.5px',
                              fontWeight: 900,
                              color: 'var(--gold-bright)',
                            }}
                          >
                            +{r.payout}
                          </span>
                        )}
                      </div>
                    </div>

                    {!r.folded && (
                      <>
                        <div className="sd-progress-track">
                          <div
                            className="sd-progress-fill"
                            style={{ width: `${pct}%`, background: barColor }}
                          />
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px',
                            flexWrap: 'wrap',
                          }}
                        >
                          {r.cards.map((card) => (
                            <CardView
                              key={card.id}
                              card={card}
                              size="sm"
                              showRevealRibbon={false}
                            />
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="modal-footer" style={{ flexWrap: 'wrap', gap: '6px' }}>
          <button
            type="button"
            className="act-btn ghost"
            style={{
              flex: humanEliminated && onFastForward && !willMatchEndNext ? '1 1 0%' : '0 0 auto',
              padding: humanEliminated && onFastForward && !willMatchEndNext ? '8px 8px' : '8px 14px',
              minWidth: 0,
              fontSize: humanEliminated && onFastForward && !willMatchEndNext ? '12px' : '13px',
              whiteSpace: 'nowrap',
            }}
            onClick={onClose}
          >
            {humanEliminated && onFastForward && !willMatchEndNext ? '테이블' : '테이블 보기'}
          </button>
          {humanEliminated && onFastForward && !willMatchEndNext && (
            <button
              type="button"
              className="act-btn outline-gold"
              style={{
                flex: '1 1 0%',
                minWidth: 0,
                padding: '8px 8px',
                whiteSpace: 'nowrap',
                fontSize: '12px',
              }}
              onClick={onFastForward}
            >
              즉시 결과
            </button>
          )}
          <button
            type="button"
            className="act-btn gold"
            style={{
              flex: '1 1 0%',
              minWidth: 0,
              padding: humanEliminated && onFastForward && !willMatchEndNext ? '8px 8px' : '8px 12px',
              whiteSpace: 'nowrap',
              fontSize: humanEliminated && onFastForward && !willMatchEndNext ? '12px' : '13.5px',
            }}
            onClick={onNextRound}
          >
            {willMatchEndNext ? '최종 결과 보기' : '다음 라운드'}
          </button>
        </div>
      </div>
    </div>
  );
}
