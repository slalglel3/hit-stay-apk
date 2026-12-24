import { useState, type ReactNode } from 'react';
import { CASINO_TABLE_URL } from '../assets/atlas';
import type { PlayerState } from '../game/types';
import { getSeatLayout, type ToastDir } from '../utils/tableLayout';

interface CasinoTableProps {
  opponents: PlayerState[];
  renderSeat: (
    player: PlayerState,
    options: { compact: boolean; toastDir: ToastDir },
  ) => ReactNode;
  centerHub: ReactNode;
  isHumanWinGlow?: boolean;
  isCalmWinBeam?: boolean;
}

export function CasinoTable({
  opponents,
  renderSeat,
  centerHub,
  isHumanWinGlow = false,
  isCalmWinBeam = false,
}: CasinoTableProps) {
  const [imgError, setImgError] = useState(false);
  const layoutList = getSeatLayout(opponents.length);

  const classes = [
    'casino-table-stage',
    `opp-count-${Math.min(4, Math.max(2, opponents.length))}`,
    isHumanWinGlow ? 'is-win-glow' : '',
    isCalmWinBeam ? 'is-calm-beam' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section className={classes} aria-label="카지노 테이블">
      {/* Emerald Felt / Walnut Rim Oval Base + Clean WebP Layer */}
      <div className="casino-table-oval" aria-hidden="true">
        {imgError ? (
          <>
            <div className="casino-table-rail" />
            <div className="casino-table-felt" />
            <div className="casino-table-inlay" />
          </>
        ) : (
          <img
            src={CASINO_TABLE_URL}
            alt=""
            className="casino-table-img"
            draggable={false}
            onError={() => setImgError(true)}
          />
        )}
        <div className="casino-table-spotlight" />
        <div className="casino-table-glow-ring" />
      </div>

      {/* Central Felt Hero Assembly (Die Tray + Mini Deck + POT Cluster) */}
      <div className="casino-hero-layer">{centerHub}</div>

      {/* 3/4 High-Angle Symmetric Arc Opponent Seats */}
      <div className="casino-seats-arc">
        {opponents.map((opp, idx) => {
          const spec = layoutList[idx] ?? {
            left: '50%',
            top: '18%',
            scale: 0.9,
            compact: true,
            toastDir: 'down' as ToastDir,
          };
          return (
            <div
              key={opp.id}
              className="casino-seat-anchor"
              data-depth-scale={spec.scale}
              style={{
                left: spec.left,
                top: spec.top,
                transform: `translate(-50%, -50%) scale(${spec.scale})`,
              }}
            >
              {renderSeat(opp, {
                compact: spec.compact,
                toastDir: spec.toastDir,
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}
