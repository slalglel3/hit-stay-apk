import { Coins } from 'lucide-react';
import type { PlayerState, RoundPhase } from '../game/types';
import { CardView } from './CardView';

interface PlayerHandProps {
  player: PlayerState;
  limit: number;
  phase: RoundPhase;
  isDealer: boolean;
  isTurn: boolean;
  selectedCardId: string | null;
  onSelectCard: (cardId: string) => void;
}

export function PlayerHand({
  player,
  limit,
  phase,
  isDealer,
  isTurn,
  selectedCardId,
  onSelectCard,
}: PlayerHandProps) {
  const sum = player.hand.reduce((acc, c) => acc + c.value, 0);
  const diff = sum - limit;
  const isChooseReveal = phase === 'CHOOSE_REVEAL' && isTurn && !player.folded;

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
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section className={zoneClasses} aria-label="내 패">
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
          <span
            className="icon-box"
            style={{ width: '14px', height: '14px', minWidth: '14px', minHeight: '14px' }}
          >
            <Coins size={13} />
          </span>
          <span>보유 {player.chips}</span>
        </span>
        <span>
          이번 R 투입 <strong style={{ color: 'var(--text-main)' }}>{player.committedThisRound}</strong>
        </span>
      </div>
    </section>
  );
}
