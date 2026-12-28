import { useEffect, useRef, useState } from 'react';
import {
  DIE_ATLAS,
  DIE_ATLAS_URL,
  DIE_TRAY_URL,
  getDieFrame,
} from '../assets/atlas';
import type { RoundPhase } from '../game/types';
import { ChipStackView } from './ChipStackView';

interface CenterHubProps {
  limit: number;
  deckRemaining: number;
  pot: number;
  currentBet: number;
  roundBetCap: number;
  phase: RoundPhase;
  isHumanTurn: boolean;
  potBounceSeq?: number;
  dieRollSeq?: number;
  systemToastText?: string | null;
}

const DIE_SIZE_PX = 46;
const DIE_TUMBLE_KEYS = ['d8_0', 'd8_1', 'd8_2', 'd8_3', 'd8_4', 'd8_5', 'd8_6', 'd8_7'];
const DIE_TUMBLE_MS = 420;

function getDieSpriteStyle(key: string, sizePx: number) {
  const frame = getDieFrame(key);
  if (
    !frame ||
    frame.w <= 0 ||
    frame.h <= 0 ||
    DIE_ATLAS.size.w <= 0 ||
    DIE_ATLAS.size.h <= 0
  ) {
    return null;
  }
  const scaleX = sizePx / frame.w;
  const scaleY = sizePx / frame.h;
  return {
    backgroundImage: `url(${DIE_ATLAS_URL})`,
    backgroundSize: `${DIE_ATLAS.size.w * scaleX}px ${DIE_ATLAS.size.h * scaleY}px`,
    backgroundPosition: `-${frame.x * scaleX}px -${frame.y * scaleY}px`,
    backgroundRepeat: 'no-repeat',
  };
}

function OctaDieBadge({ value, dieRollSeq = 0 }: { value: number; dieRollSeq?: number }) {
  const [dieAtlasReady, setDieAtlasReady] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [frameKey, setFrameKey] = useState<string>('d8_rest');
  const prevSeqRef = useRef<number>(dieRollSeq);

  useEffect(() => {
    if (typeof Image === 'undefined') return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setDieAtlasReady(true);
    };
    img.onerror = () => {
      if (!cancelled) setDieAtlasReady(false);
    };
    img.src = DIE_ATLAS_URL;
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (dieRollSeq <= 0 || dieRollSeq === prevSeqRef.current) return;
    prevSeqRef.current = dieRollSeq;

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setRolling(false);
      setFrameKey('d8_rest');
      return;
    }

    setRolling(true);
    let idx = 0;
    const stepMs = Math.max(45, Math.floor(DIE_TUMBLE_MS / DIE_TUMBLE_KEYS.length));
    setFrameKey(DIE_TUMBLE_KEYS[0]);

    const intervalId = setInterval(() => {
      idx += 1;
      if (idx >= DIE_TUMBLE_KEYS.length) {
        clearInterval(intervalId);
        setFrameKey('d8_rest');
        setRolling(false);
      } else {
        setFrameKey(DIE_TUMBLE_KEYS[idx]);
      }
    }, stepMs);

    return () => {
      clearInterval(intervalId);
    };
  }, [dieRollSeq]);

  const spriteStyle = dieAtlasReady ? getDieSpriteStyle(frameKey, DIE_SIZE_PX) : null;

  return (
    <div
      className={`die-badge-box ${rolling ? 'is-rolling' : ''}`}
      style={{
        width: `${DIE_SIZE_PX}px`,
        height: `${DIE_SIZE_PX}px`,
        minWidth: `${DIE_SIZE_PX}px`,
        minHeight: `${DIE_SIZE_PX}px`,
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
      aria-label={`한계 주사위 ${value}`}
    >
      {spriteStyle ? (
        <>
          <div
            style={{
              width: `${DIE_SIZE_PX}px`,
              height: `${DIE_SIZE_PX}px`,
              minWidth: `${DIE_SIZE_PX}px`,
              minHeight: `${DIE_SIZE_PX}px`,
              ...spriteStyle,
            }}
          />
          {!rolling && <span className="die-number-overlay tnum">{value}</span>}
        </>
      ) : (
        <svg
          width="44"
          height="44"
          viewBox="0 0 48 48"
          style={{ display: 'block', flexShrink: 0 }}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="dieGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#F0CF65" />
              <stop offset="55%" stopColor="#C99F2B" />
              <stop offset="100%" stopColor="#7C5E12" />
            </linearGradient>
          </defs>
          <polygon
            points="15,3 33,3 45,15 45,33 33,45 15,45 3,33 3,15"
            fill="#17201C"
            stroke="url(#dieGoldGrad)"
            strokeWidth="2.4"
          />
          <polygon
            points="17,7 31,7 41,17 41,31 31,41 17,41 7,31 7,17"
            fill="none"
            stroke="rgba(212,175,55,0.28)"
            strokeWidth="1"
          />
          <text
            x="24"
            y="25.5"
            textAnchor="middle"
            dominantBaseline="central"
            fill="#F7E199"
            fontSize="21"
            fontWeight="900"
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {rolling ? '?' : value}
          </text>
        </svg>
      )}
    </div>
  );
}

export function CenterHub({
  limit,
  deckRemaining,
  pot,
  currentBet,
  roundBetCap,
  phase,
  potBounceSeq = 0,
  dieRollSeq = 0,
  systemToastText = null,
}: CenterHubProps) {
  const [trayError, setTrayError] = useState(false);

  const deckLayers =
    deckRemaining <= 0
      ? 0
      : deckRemaining <= 8
        ? 1
        : deckRemaining <= 16
          ? 2
          : deckRemaining <= 25
            ? 3
            : 4;

  const isBetting = phase === 'BETTING_1' || phase === 'BETTING_2';

  return (
    <div className="felt-hero-assembly">
      {/* System round-start toast sits cleanly in safe band between 4p top seat (13%) and die tray (37%) */}
      {systemToastText && (
        <div className="system-round-toast tnum" role="status" aria-live="polite">
          {systemToastText}
        </div>
      )}

      {/* Octagonal Gold Die Tray + 3D d8 Die + Single LIMIT Badge */}
      <div className="felt-die-tray-slot">
        <div className="die-tray-wrap">
          {!trayError ? (
            <img
              src={DIE_TRAY_URL}
              alt=""
              className="die-tray-img"
              draggable={false}
              onError={() => setTrayError(true)}
            />
          ) : (
            <div className="die-tray-fallback" aria-hidden="true" />
          )}
          <div className="die-tray-center">
            <OctaDieBadge value={limit} dieRollSeq={dieRollSeq} />
          </div>
        </div>
        <span className="felt-limit-pill tnum">LIMIT {limit}</span>
      </div>

      {/* Centered Mini Deck + POT Cluster Row (zero seat overlap in 3p/4p/5p at 360px!) */}
      <div className="felt-bottom-hero-row">
        <div
          className={`felt-deck-stack ${deckRemaining === 0 ? 'is-empty' : ''}`}
          aria-label={`남은 덱 ${deckRemaining}장`}
        >
          <div className="mini-deck-cards">
            {deckLayers > 0 ? (
              Array.from({ length: deckLayers }).map((_, i) => (
                <span
                  key={i}
                  className="mini-deck-layer"
                  style={{
                    transform: `translate(${-i * 1.1}px, ${-i * 1.6}px)`,
                    zIndex: i + 1,
                  }}
                />
              ))
            ) : (
              <span className="mini-deck-empty-outline" />
            )}
          </div>
          <span className={`mini-deck-count tnum ${deckRemaining === 0 ? 'empty' : ''}`}>
            {deckRemaining === 0 ? 'EMPTY' : deckRemaining}
          </span>
        </div>

        <div
          key={`pot-${potBounceSeq}`}
          className={`felt-pot-slot ${potBounceSeq > 0 ? 'pot-bounce' : ''}`}
          data-pot-anchor="true"
        >
          <div className="felt-pot-chips">
            <ChipStackView amount={pot} size="sm" maxStacks={3} />
          </div>
          <span className="felt-pot-pill tnum">POT {pot}</span>
          <span className={`felt-bet-meta tnum ${isBetting ? 'is-active' : ''}`}>
            {roundBetCap < currentBet
              ? `베팅 ${currentBet} · 올인 제한`
              : `베팅 ${currentBet} · Cap ${roundBetCap}`}
          </span>
        </div>
      </div>
    </div>
  );
}
