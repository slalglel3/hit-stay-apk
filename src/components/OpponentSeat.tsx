import { useState } from 'react';
import { Coins, Sparkles } from 'lucide-react';
import { getPlayerAvatarUrl } from '../assets/avatars';
import type { PlayerState } from '../game/types';
import { getOpponentOverlapMargin, type ToastDir } from '../utils/tableLayout';
import { CardView } from './CardView';

interface OpponentSeatProps {
  player: PlayerState;
  isDealer: boolean;
  isTurn: boolean;
  revealAll?: boolean;
  compact?: boolean;
  toastText?: string | null;
  toastDir?: ToastDir;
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
  toastDir = 'down',
  displayChips,
  deltaChipBadge = null,
  isRoundWinner = false,
  isCalmWinner = false,
  isBonusWinner = false,
}: OpponentSeatProps) {
  const [avatarError, setAvatarError] = useState(false);
  const avatarUrl = getPlayerAvatarUrl(player);
  const avatarPx = compact ? 34 : 40;
  const shownChips = displayChips ?? player.chips;
  const cardSize = compact && player.hand.length >= 4 ? 'xs' : 'sm';
  const overlapPx = getOpponentOverlapMargin(player.hand.length, compact);
  const initial = player.name.slice(0, 1);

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

      {/* Avatar + Name/Chips Row */}
      <div className="seat-profile-row">
        <div
          className={`seat-avatar-ring ${isTurn ? 'is-turn' : ''}`}
          style={{
            width: `${avatarPx}px`,
            height: `${avatarPx}px`,
            minWidth: `${avatarPx}px`,
            minHeight: `${avatarPx}px`,
          }}
        >
          {!avatarError ? (
            <img
              src={avatarUrl}
              alt={player.name}
              draggable={false}
              onError={() => setAvatarError(true)}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                borderRadius: '50%',
                display: 'block',
              }}
            />
          ) : (
            <span className="seat-avatar-fallback">{initial}</span>
          )}
          {isDealer && (
            <span className="seat-dealer-badge" title="선 플레이어">
              선
            </span>
          )}
        </div>

        <div className="seat-info-col">
          <span className="seat-name">{player.name}</span>
          <div className="seat-chip-status-row">
            <span className="seat-chips tnum">
              <span
                className="icon-box"
                style={{ width: '11px', height: '11px', minWidth: '11px', minHeight: '11px' }}
              >
                <Coins size={10} />
              </span>
              {shownChips}
            </span>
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
      </div>

      {/* Cards Row — overflow: visible with automatic overlap so HIT cards never clip */}
      {!player.eliminated && (
        <div className="seat-cards-row">
          {player.hand.map((card, idx) => {
            const showFace = revealAll || card.revealed;
            return (
              <CardView
                key={card.id}
                card={card}
                faceDown={!showFace}
                size={cardSize}
                showRevealRibbon={false}
                dimmed={player.folded}
                fanStyle={{
                  marginLeft: idx === 0 ? '0px' : `${overlapPx}px`,
                  zIndex: idx + 1,
                }}
              />
            );
          })}
        </div>
      )}

      {toastText && (
        <div className={`seat-toast dir-${toastDir}`} aria-live="polite">
          {toastText}
        </div>
      )}
    </div>
  );
}
