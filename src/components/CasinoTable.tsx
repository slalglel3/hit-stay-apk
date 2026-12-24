import { useState, type ReactNode } from 'react';
import { CASINO_TABLE_URL } from '../assets/atlas';

interface CasinoTableProps {
  topSeats: ReactNode;
  bottomSeats?: ReactNode;
  centerHub: ReactNode;
  isHumanWinGlow?: boolean;
  isCalmWinBeam?: boolean;
  opponentCount: number;
}

export function CasinoTable({
  topSeats,
  bottomSeats,
  centerHub,
  isHumanWinGlow = false,
  isCalmWinBeam = false,
  opponentCount,
}: CasinoTableProps) {
  const [imgError, setImgError] = useState(false);

  const classes = [
    'casino-table-stage',
    `opp-count-${Math.min(4, Math.max(2, opponentCount))}`,
    isHumanWinGlow ? 'is-win-glow' : '',
    isCalmWinBeam ? 'is-calm-beam' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section className={classes} aria-label="카지노 테이블">
      {/* CSS Oval Felt & Brushed Gold Bezel Fallback + Base Layer */}
      <div className="casino-table-oval" aria-hidden="true">
        <div className="casino-table-rail" />
        <div className="casino-table-felt" />
        <div className="casino-table-inlay" />
        <div className="casino-table-spotlight" />
        {!imgError && (
          <img
            src={CASINO_TABLE_URL}
            alt=""
            className="casino-table-img"
            draggable={false}
            onError={() => setImgError(true)}
          />
        )}
        <div className="casino-table-glow-ring" />
      </div>

      {/* Foreground Table Slots */}
      <div className="casino-table-slots">
        <div className="casino-rim-top">{topSeats}</div>
        <div className="casino-center-slot">{centerHub}</div>
        {bottomSeats && <div className="casino-rim-bottom">{bottomSeats}</div>}
      </div>
    </section>
  );
}
