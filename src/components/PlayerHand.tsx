import { Coins, Sparkles } from 'lucide-react';
import type { PlayerState, RoundPhase } from '../game/types';
import { CardView } from './CardView';
import { ChipStackView } from './ChipStackView';

interface PlayerHandProps {
  player: PlayerState;
  limit: number;
  phase: RoundPhase;
  isDealer: boolean;
  isTurn: boolean;
  selectedCardId: string | null;
  onSelectCard: (cardId: string) => void;
  displayChips?: number;
  deltaChipBadge?: number | null;
  isRoundWinner?: boolean;
  isCalmWinner?: boolean;
  isBonusWinner?: boolean;
}

export function PlayerHand({
  player,
  limit,
  phase,
  isDealer,
  isTurn,
  selectedCardId,
  onSelectCard,
  displayChips,
  deltaChipBadge = null,
  isRoundWinner = false,
  isCalmWinner = false,
  isBonusWinner = false,
}: PlayerHandProps) {
  const sum = player.hand.reduce((acc, c) => acc + c.value, 0);
  const diff = sum - limit;
  const isChooseReveal = phase === 'CHOOSE_REVEAL' && isTurn && !player.folded;
  const shownChips = displayChips ?? player.chips;

  let deltaClass = 'safe';
  let deltaText = `${diff} 여유`;
  if (diff === 0) {
    deltaClass = 'exact';
    deltaText = '정확!';
  } else if (diff > 0) {
    deltaClass = 'bust';
    deltaText = `+${diff} 버스트`;
  }

  const cardSize = player.hand.length >= 5 ? 'md' : 'lg';

  const zoneClasses = [
    'player-zone',
    isTurn ? 'is-turn' : '',
    isChooseReveal ? 'is-reveal-prompt' : '',
    isRoundWinner ? 'is-winner-glow' : '',
    isCalmWinner && !isRoundWinner ? 'is-winner-calm' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section
      className={zoneClasses}
      aria-label="내 패"
      data-seat-id={player.id}
    >
      {deltaChipBadge !== null && deltaChipBadge !== 0 && (
        <div
          className={`chip-delta-float player-delta tnum ${deltaChipBadge > 0 ? 'pos' : 'neg'}`}
          aria-live="polite"
        >
          {deltaChipBadge > 0 ? `+${deltaChipBadge}` : deltaChipBadge}
        </div>
      )}

      {isBonusWinner && (
        <div className="bonus-spark-badge player-bonus tnum">
          <span
            className="icon-box"
            style={{ width: '10px', height: '10px', minWidth: '10px', minHeight: '10px' }}
          >
            <Sparkles size={9} />
          </span>
          <span>+1 선 보너스</span>
        </div>
      )}

      <div className="player-status-row">
        <div className="player-sum-group">
          {isDealer && (
            <span className="seat-dealer-star" title="선 플레이어">
              선
            </span>
          )}
          <span className="player-sum-label">내 패 합계</span>
          <span className="player-sum-value tnum">
            {sum}
            <span style={{ color: 'var(--text-muted)', fontSize: '12px', fontWeight: 600 }}>
              {' '}
              / {limit}
            </span>
          </span>
          <span className={`delta-pill tnum ${deltaClass}`}>{deltaText}</span>
        </div>

        <div className="seat-badges">
          {player.folded && <span className="status-badge fold">FOLD</span>}
          {!player.folded && player.stayed && <span className="status-badge stay">STAY</span>}
          {!player.folded && !player.stayed && isTurn && (
            <span className="status-badge turn">내 턴</span>
          )}
        </div>
      </div>

      <div className="player-hand-cards">
        {player.hand.map((card) => (
          <CardView
            key={card.id}
            card={card}
            size={cardSize}
            selectable={isChooseReveal}
            selected={isChooseReveal && selectedCardId === card.id}
            showRevealRibbon
            showHitMarker
            dimmed={player.folded}
            onClick={() => onSelectCard(card.id)}
          />
        ))}
      </div>

      <div className="player-meta-row tnum">
        <span className="player-chips-val">
          <ChipStackView amount={shownChips} size="xs" maxStacks={3} />
          <span
            className="icon-box"
            style={{ width: '13px', height: '13px', minWidth: '13px', minHeight: '13px', marginLeft: '2px' }}
          >
            <Coins size={12} />
          </span>
          <span>보유 {shownChips}</span>
        </span>
        <span>
          이번 R 투입 <strong style={{ color: 'var(--text-main)' }}>{player.committedThisRound}</strong>
        </span>
      </div>
    </section>
  );
}
