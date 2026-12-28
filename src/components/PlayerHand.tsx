import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { getPlayerAvatarUrl } from '../assets/avatars';
import type { PlayerState, RoundPhase } from '../game/types';
import {
  getDynamicFanMargin,
  getFanTransform,
  getPlayerCardSize,
} from '../utils/tableLayout';
import { CardView } from './CardView';
import { ChipStackView } from './ChipStackView';
import { IconBox } from './IconBox';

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
  const [avatarError, setAvatarError] = useState(false);
  const [handWidth, setHandWidth] = useState(322);
  const handRowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = handRowRef.current;
    if (!el) return;
    const updateWidth = () => {
      const rectW = el.getBoundingClientRect().width;
      const cs =
        typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
          ? window.getComputedStyle(el)
          : null;
      const padL = cs ? parseFloat(cs.paddingLeft) || 0 : 0;
      const padR = cs ? parseFloat(cs.paddingRight) || 0 : 0;
      const innerW = Math.floor(rectW - padL - padR);
      if (innerW > 0) setHandWidth(innerW);
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }
    return undefined;
  }, [player.eliminated]);

  const avatarUrl = getPlayerAvatarUrl(player);
  const sum = player.hand.reduce((acc, c) => acc + c.value, 0);
  const diff = sum - limit;
  const isChooseReveal =
    phase === 'CHOOSE_REVEAL' && isTurn && !player.folded && !player.eliminated;
  const shownChips = displayChips ?? player.chips;

  let deltaClass = 'safe';
  let statusText = `${Math.abs(diff)} 여유`;
  if (diff === 0) {
    deltaClass = 'exact';
    statusText = '정확!';
  } else if (diff > 0) {
    deltaClass = 'bust';
    statusText = `+${diff} 버스트`;
  }

  const cardSize = getPlayerCardSize(player.hand.length);
  const dynamicMargin = getDynamicFanMargin(player.hand.length, cardSize, handWidth);

  const zoneClasses = [
    'player-zone',
    isTurn && !player.eliminated ? 'is-turn' : '',
    isChooseReveal ? 'is-reveal-prompt' : '',
    isRoundWinner ? 'is-winner-glow' : '',
    isCalmWinner && !isRoundWinner ? 'is-winner-calm' : '',
    player.eliminated ? 'is-eliminated-zone' : '',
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
          <IconBox size={10}>
            <Sparkles size={9} />
          </IconBox>
          <span>+1 선 보너스</span>
        </div>
      )}

      {/* Fan Cards Area — overflow: visible so lifted/rotated cards never clip */}
      {player.eliminated ? (
        <div className="player-spectate-banner">
          <span className="status-badge out">OUT</span>
          <span>남은 AI 승부를 지켜보는 중입니다</span>
        </div>
      ) : (
        <div className="player-hand-cards" ref={handRowRef}>
          {player.hand.map((card, idx) => {
            const isSelected = isChooseReveal && selectedCardId === card.id;
            const fan = getFanTransform(idx, player.hand.length, isChooseReveal);
            const liftY = isSelected ? -14 : fan.translateY;
            const scale = isSelected ? 1.06 : 1;
            const rot = isSelected ? fan.rotateDeg * 0.35 : fan.rotateDeg;

            return (
              <CardView
                key={card.id}
                card={card}
                size={cardSize}
                selectable={isChooseReveal}
                selected={isSelected}
                showRevealRibbon
                showHitMarker
                dimmed={player.folded}
                fanStyle={{
                  transform: `translateY(${liftY}px) rotate(${rot}deg) scale(${scale})`,
                  marginLeft: idx === 0 ? '0px' : `${dynamicMargin}px`,
                  zIndex: isSelected ? 30 : idx + 1,
                  transformOrigin: 'center bottom',
                }}
                onClick={() => onSelectCard(card.id)}
              />
            );
          })}
        </div>
      )}

      {/* Unified YOU Profile + Chips + Single Sum/Status Pill */}
      <div className="player-hud-bar">
        <div className="player-id-group">
          <div
            className={`seat-avatar-ring ${isTurn && !player.eliminated ? 'is-turn' : ''}`}
            style={{
              width: '34px',
              height: '34px',
              minWidth: '34px',
              minHeight: '34px',
            }}
          >
            {!avatarError ? (
              <img
                src={avatarUrl}
                alt="YOU"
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
              <span className="seat-avatar-fallback" style={{ fontSize: '10px' }}>
                YOU
              </span>
            )}
            {isDealer && !player.eliminated && (
              <span className="seat-dealer-badge" title="선 플레이어">
                선
              </span>
            )}
          </div>

          <div className="player-chips-col tnum">
            <span className="player-chips-val">
              {!player.eliminated && shownChips > 0 && (
                <ChipStackView amount={shownChips} size="xs" maxStacks={2} />
              )}
              <span>보유 {shownChips}</span>
            </span>
            {!player.eliminated && (
              <span className="player-commit-sub">투입 {player.committedThisRound}</span>
            )}
          </div>
        </div>

        <div className="player-right-pills">
          {player.eliminated ? (
            <span className="status-badge out">OUT</span>
          ) : (
            <>
              <span className={`delta-pill tnum ${deltaClass}`}>
                합 {sum} / {limit} · {statusText}
              </span>
              {player.folded && <span className="status-badge fold">FOLD</span>}
              {!player.folded && player.stayed && <span className="status-badge stay">STAY</span>}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
