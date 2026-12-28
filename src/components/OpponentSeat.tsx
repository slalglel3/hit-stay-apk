import { useState } from 'react';
import { Coins, Sparkles } from 'lucide-react';
import { getPlayerAvatarUrl } from '../assets/avatars';
import type { PlayerState } from '../game/types';
import {
  formatSeatToastAction,
  getOpponentCardRows,
  getOpponentOverlapMargin,
  getShortSeatName,
  type ToastDir,
} from '../utils/tableLayout';
import { CardView } from './CardView';
import { IconBox } from './IconBox';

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
  const avatarPx = compact ? 32 : 38;
  const shownChips = displayChips ?? player.chips;
  const shortName = getShortSeatName(player.name);
  const initial = shortName.slice(0, 1);

  const isMultiRow = player.hand.length >= 4;
  const cardRows = isMultiRow ? getOpponentCardRows(player.hand, 3) : [player.hand];
  const cardSize = isMultiRow || compact ? 'xs' : 'sm';
  const overlapPx = isMultiRow ? 0 : getOpponentOverlapMargin(player.hand.length, compact);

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

  const statusBadge = player.eliminated ? (
    <span className="status-badge out">OUT</span>
  ) : player.folded ? (
    <span className="status-badge fold">FOLD</span>
  ) : player.stayed ? (
    <span className="status-badge stay">STAY</span>
  ) : isTurn ? (
    <span className="status-badge turn">THINK</span>
  ) : null;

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
          <IconBox size={10}>
            <Sparkles size={9} />
          </IconBox>
          <span>+1 선</span>
        </div>
      )}

      {/* Avatar + Short Name & Chips Row */}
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
          <span className="seat-name" title={player.name}>
            {shortName}
          </span>
          <span className="seat-chips tnum">
            <IconBox size={11}>
              <Coins size={10} />
            </IconBox>
            {shownChips}
          </span>
        </div>
      </div>

      {/* Dedicated Status Badge Row — guarantees zero horizontal overflow */}
      {statusBadge && <div className="seat-status-strip">{statusBadge}</div>}

      {/* Cards Area — 2-row grid (max 3/row) when >=4 cards so every numeral is crisp */}
      {!player.eliminated && (
        <div className={`seat-cards-wrap ${isMultiRow ? 'is-multi-row' : ''}`}>
          {cardRows.map((row, rowIdx) => (
            <div key={rowIdx} className="seat-cards-row">
              {row.map((card, idx) => {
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
                      marginLeft:
                        isMultiRow || idx === 0 ? '0px' : `${overlapPx}px`,
                      zIndex: rowIdx * 4 + idx + 1,
                    }}
                  />
                );
              })}
            </div>
          ))}
        </div>
      )}

      {toastText && (
        <div className={`seat-toast dir-${toastDir}`} aria-live="polite">
          {formatSeatToastAction(toastText)}
        </div>
      )}
    </div>
  );
}
