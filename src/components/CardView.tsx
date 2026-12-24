import type { CSSProperties } from 'react';
import type { Card } from '../game/types';

export type CardSize = 'xs' | 'sm' | 'md' | 'lg';

interface CardViewProps {
  card?: Card;
  faceDown?: boolean;
  size?: CardSize;
  selected?: boolean;
  selectable?: boolean;
  dimmed?: boolean;
  showRevealRibbon?: boolean;
  showHitMarker?: boolean;
  fanStyle?: CSSProperties;
  onClick?: () => void;
}

const SIZE_MAP: Record<
  CardSize,
  { width: number; height: number; fontSize: number; cornerSize: number; qSize: number }
> = {
  xs: { width: 26, height: 36, fontSize: 12, cornerSize: 8, qSize: 13 },
  sm: { width: 32, height: 44, fontSize: 15, cornerSize: 9, qSize: 15 },
  md: { width: 48, height: 66, fontSize: 21, cornerSize: 11, qSize: 21 },
  lg: { width: 62, height: 86, fontSize: 29, cornerSize: 11, qSize: 27 },
};

export function CardView({
  card,
  faceDown = false,
  size = 'md',
  selected = false,
  selectable = false,
  dimmed = false,
  showRevealRibbon = true,
  showHitMarker = false,
  fanStyle,
  onClick,
}: CardViewProps) {
  const dims = SIZE_MAP[size];
  const isBack = faceDown || !card;
  const isTiny = size === 'xs' || size === 'sm';

  const boxStyle: CSSProperties = {
    width: `${dims.width}px`,
    height: `${dims.height}px`,
    minWidth: `${dims.width}px`,
    minHeight: `${dims.height}px`,
    ...fanStyle,
  };

  if (isBack) {
    return (
      <div
        className={`playing-card face-back ${dimmed ? 'is-dimmed' : ''}`}
        style={boxStyle}
        aria-label="비공개 카드"
      >
        <svg
          width={dims.width - 4}
          height={dims.height - 4}
          viewBox="0 0 40 56"
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: '2px',
            display: 'block',
            flexShrink: 0,
            pointerEvents: 'none',
          }}
        >
          <rect
            x="1.5"
            y="1.5"
            width="37"
            height="53"
            rx="4"
            fill="none"
            stroke="rgba(212,175,55,0.44)"
            strokeWidth="1.2"
          />
          <rect
            x="5"
            y="5"
            width="30"
            height="46"
            rx="2.5"
            fill="none"
            stroke="rgba(212,175,55,0.2)"
            strokeWidth="0.8"
            strokeDasharray="2 2"
          />
          <polygon
            points="20,10 32,28 20,46 8,28"
            fill="rgba(212,175,55,0.1)"
            stroke="rgba(212,175,55,0.42)"
            strokeWidth="1"
          />
        </svg>
        <span
          className="card-back-question"
          style={{ fontSize: `${dims.qSize}px` }}
          aria-hidden="true"
        >
          ?
        </span>
      </div>
    );
  }

  const isMinus = card.value === -1;
  const isHigh = card.value === 7;
  const faceClass = isMinus
    ? 'face-minus'
    : isHigh
      ? 'face-high'
      : 'face-front';

  const label = isMinus ? '-1' : String(card.value);
  const revealedBorder = showRevealRibbon && card.revealed && !isTiny;
  const showTopRibbon = showRevealRibbon && card.revealed;

  const content = (
    <>
      {showTopRibbon && (
        <span
          className="card-reveal-ribbon"
          style={{ fontSize: isTiny ? '7px' : '8px' }}
        >
          {isTiny ? '공' : '공개'}
        </span>
      )}

      {!isTiny && (
        <span
          className="card-corner-tl tnum"
          style={{
            top: showTopRibbon ? (size === 'lg' ? '15px' : '13px') : '4px',
            left: '4px',
            fontSize: `${dims.cornerSize}px`,
            fontWeight: 900,
            color: isMinus ? '#FF9A9A' : isHigh ? '#8B6914' : '#1F2633',
          }}
        >
          {label}
        </span>
      )}

      <span
        className="card-value-center tnum"
        style={{
          fontSize: `${dims.fontSize}px`,
          marginTop: showTopRibbon ? (isTiny ? '5px' : '8px') : '0px',
        }}
      >
        {label}
      </span>

      {isMinus && !isTiny && (
        <span
          className="card-minus-tag"
          style={{ fontSize: size === 'lg' ? '8px' : '7px' }}
        >
          역전
        </span>
      )}

      {isMinus && isTiny && (
        <span
          style={{
            position: 'absolute',
            bottom: '2px',
            width: '10px',
            height: '2px',
            borderRadius: '2px',
            background: '#E05252',
          }}
        />
      )}

      {showHitMarker && card.source === 'hit' && !isTiny && (
        <span
          className="card-hit-dot"
          style={{ color: isMinus ? '#FFA3A3' : '#1E6E88' }}
        >
          HIT
        </span>
      )}
    </>
  );

  const className = [
    'playing-card',
    faceClass,
    revealedBorder ? 'is-revealed-border' : '',
    selectable ? 'is-selectable' : '',
    selected ? 'is-selected' : '',
    dimmed ? 'is-dimmed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (selectable && onClick) {
    return (
      <button
        type="button"
        className={className}
        style={boxStyle}
        onClick={onClick}
        aria-label={`카드 ${label}${card.revealed ? ' 공개됨' : ''}${selected ? ' 선택됨' : ''}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      className={className}
      style={boxStyle}
      aria-label={`카드 ${label}${card.revealed ? ' 공개됨' : ''}`}
    >
      {content}
    </div>
  );
}
