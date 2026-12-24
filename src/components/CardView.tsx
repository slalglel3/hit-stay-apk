import type { Card } from '../game/types';

export type CardSize = 'sm' | 'md' | 'lg';

interface CardViewProps {
  card?: Card;
  faceDown?: boolean;
  size?: CardSize;
  selected?: boolean;
  selectable?: boolean;
  dimmed?: boolean;
  showRevealRibbon?: boolean;
  showHitMarker?: boolean;
  onClick?: () => void;
}

const SIZE_MAP: Record<
  CardSize,
  { width: number; height: number; fontSize: number; cornerSize: number }
> = {
  sm: { width: 30, height: 42, fontSize: 14, cornerSize: 8 },
  md: { width: 46, height: 64, fontSize: 21, cornerSize: 9 },
  lg: { width: 64, height: 88, fontSize: 29, cornerSize: 11 },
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
  onClick,
}: CardViewProps) {
  const dims = SIZE_MAP[size];
  const isBack = faceDown || !card;

  const boxStyle = {
    width: `${dims.width}px`,
    height: `${dims.height}px`,
    minWidth: `${dims.width}px`,
    minHeight: `${dims.height}px`,
  };

  if (isBack) {
    return (
      <div
        className={`playing-card face-back ${dimmed ? 'is-dimmed' : ''}`}
        style={boxStyle}
        aria-label="비공개 카드"
      >
        <svg
          width={dims.width - 6}
          height={dims.height - 6}
          viewBox="0 0 40 56"
          aria-hidden="true"
          style={{ display: 'block', flexShrink: 0 }}
        >
          <rect
            x="2"
            y="2"
            width="36"
            height="52"
            rx="4"
            fill="none"
            stroke="rgba(212,175,55,0.42)"
            strokeWidth="1.2"
          />
          <rect
            x="6"
            y="6"
            width="28"
            height="44"
            rx="2.5"
            fill="none"
            stroke="rgba(212,175,55,0.22)"
            strokeWidth="0.9"
            strokeDasharray="2 2"
          />
          <polygon
            points="20,14 30,28 20,42 10,28"
            fill="rgba(212,175,55,0.12)"
            stroke="rgba(212,175,55,0.5)"
            strokeWidth="1.1"
          />
          <polygon
            points="20,21 25,28 20,35 15,28"
            fill="rgba(212,175,55,0.34)"
          />
          <circle cx="20" cy="10" r="1.4" fill="rgba(212,175,55,0.5)" />
          <circle cx="20" cy="46" r="1.4" fill="rgba(212,175,55,0.5)" />
        </svg>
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
  const revealedBorder = showRevealRibbon && card.revealed && size !== 'sm';
  const showTopRibbon = showRevealRibbon && card.revealed;

  const content = (
    <>
      {showTopRibbon && (
        <span
          className="card-reveal-ribbon"
          style={{ fontSize: size === 'sm' ? '7px' : '8px' }}
        >
          {size === 'sm' ? '공' : '공개'}
        </span>
      )}

      {size !== 'sm' && (
        <span
          className="card-corner-tl tnum"
          style={{
            top: showTopRibbon ? (size === 'lg' ? '15px' : '13px') : '4px',
            left: '5px',
            fontSize: `${dims.cornerSize}px`,
            color: isMinus ? '#FF9A9A' : isHigh ? '#8B6914' : '#3A4150',
          }}
        >
          {label}
        </span>
      )}

      <span
        className="card-value-center tnum"
        style={{
          fontSize: `${dims.fontSize}px`,
          marginTop: showTopRibbon ? (size === 'sm' ? '6px' : '8px') : '0px',
        }}
      >
        {label}
      </span>

      {isMinus && size === 'lg' && (
        <span className="card-minus-tag">역전</span>
      )}

      {isMinus && size === 'sm' && (
        <span
          style={{
            position: 'absolute',
            bottom: '1px',
            width: '10px',
            height: '2px',
            borderRadius: '2px',
            background: '#E05252',
          }}
        />
      )}

      {showHitMarker && card.source === 'hit' && size !== 'sm' && (
        <span
          className="card-hit-dot"
          style={{ color: isMinus ? '#FFA3A3' : '#267893' }}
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
