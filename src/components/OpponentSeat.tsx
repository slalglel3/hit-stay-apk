import { Coins, Sparkles } from 'lucide-react';
import type { Persona, PlayerState } from '../game/types';
import { CardView } from './CardView';

const PERSONA_SHORT: Record<Persona, string> = {
  calculator: '확률형',
  bluffer: '블러퍼',
  cautious: '신중형',
  aggressive: '공격형',
};

interface OpponentSeatProps {
  player: PlayerState;
  isDealer: boolean;
  isTurn: boolean;
  revealAll?: boolean;
  compact?: boolean;
  toastText?: string | null;
  displayChips?: number;
  deltaChipBadge?: number | null;
  isRoundWinner?: boolean;
  isCalmWinner?: boolean;
  isBonusWinner?: boolean;
}

export function OpponentSeat({
  player,
  isDealer,
  isTurn,
  revealAll = false,
  compact = false,
  toastText,
  displayChips,
  deltaChipBadge = null,
  isRoundWinner = false,
  isCalmWinner = false,
  isBonusWinner = false,
}: OpponentSeatProps) {
  const personaLabel = player.persona ? PERSONA_SHORT[player.persona] : '';
  const visibleSum = player.hand.reduce(
    (acc, c) => (c.revealed || revealAll ? acc + c.value : acc),
    0,
  );
  const hasVisible = player.hand.some((c) => c.revealed || revealAll);
  const shownChips = displayChips ?? player.chips;

  const classes = [
    'seat-card',
    compact ? 'compact' : '',
    isTurn ? 'is-turn' : '',
    player.folded ? 'is-folded' : '',
    player.eliminated ? 'is-eliminated' : '',
    isRoundWinner ? 'is-winner-glow' : '',
    isCalmWinner && !isRoundWinner ? 'is-winner-calm' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} data-seat-id={player.id}>
      {deltaChipBadge !== null && deltaChipBadge !== 0 && (
        <div
          className={`chip-delta-float tnum ${deltaChipBadge > 0 ? 'pos' : 'neg'}`}
          aria-live="polite"
        >
          {deltaChipBadge > 0 ? `+${deltaChipBadge}` : deltaChipBadge}
        </div>
      )}

      {isBonusWinner && (
        <div className="bonus-spark-badge tnum">
          <span
            className="icon-box"
            style={{ width: '10px', height: '10px', minWidth: '10px', minHeight: '10px' }}
          >
            <Sparkles size={9} />
          </span>
          <span>+1 선</span>
        </div>
      )}

      <div className="seat-top-row">
        <div className="seat-name-wrap">
          {isDealer && (
            <span className="seat-dealer-star" title="선 플레이어">
              선
            </span>
          )}
          <span className="seat-name">{player.name}</span>
        </div>

        <div className="seat-badges">
          {player.eliminated ? (
            <span className="status-badge out">OUT</span>
          ) : player.folded ? (
            <span className="status-badge fold">FOLD</span>
          ) : player.stayed ? (
            <span className="status-badge stay">STAY</span>
          ) : isTurn ? (
            <span className="status-badge turn">THINK</span>
          ) : null}
        </div>
      </div>

      <div className="seat-meta-row">
        <span className="seat-chips tnum">
          <span
            className="icon-box"
            style={{ width: '12px', height: '12px', minWidth: '12px', minHeight: '12px' }}
          >
            <Coins size={11} />
          </span>
          {shownChips}
        </span>

        <span className="seat-commit tnum">
          {player.eliminated
            ? personaLabel || '탈락'
            : `${player.hand.length}장${player.committedThisRound > 0 ? ` · ${player.committedThisRound}` : ''}`}
        </span>
      </div>

      {!player.eliminated && (
        <div
          className="seat-cards-row"
          title={hasVisible ? `공개 합: ${visibleSum}` : '비공개'}
        >
          {player.hand.map((card) => {
            const showFace = revealAll || card.revealed;
            return (
              <CardView
                key={card.id}
                card={card}
                faceDown={!showFace}
                size="sm"
                showRevealRibbon={false}
                dimmed={player.folded}
              />
            );
          })}
        </div>
      )}

      {!player.eliminated && hasVisible && !compact && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '9.5px',
            color: 'var(--text-muted)',
            marginTop: '-1px',
          }}
        >
          <span>{personaLabel}</span>
          <span className="tnum" style={{ color: 'var(--cyan)' }}>
            공개합 {visibleSum}
          </span>
        </div>
      )}

      {toastText && (
        <div className="seat-toast" aria-live="polite">
          {toastText}
        </div>
      )}
    </div>
  );
}
