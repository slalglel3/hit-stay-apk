import { useEffect, useRef, useState } from 'react';
import { Layers } from 'lucide-react';
import { DIE_ATLAS, DIE_ATLAS_URL, getDieFrame } from '../assets/atlas';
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
}

const PHASE_LABEL: Record<RoundPhase, string> = {
  CHOOSE_REVEAL: '공개 카드 선택',
  BETTING_1: '1차 베팅',
  HIT_STAY: 'HIT / STAY',
  BETTING_2: '2차 베팅',
  SHOWDOWN: '쇼다운 결과',
  MATCH_END: '매치 종료',
};

const DIE_SIZE_PX = 52;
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
  const useAtlas = dieAtlasReady;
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

  const spriteStyle = useAtlas ? getDieSpriteStyle(frameKey, DIE_SIZE_PX) : null;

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
          {!rolling && (
            <span className="die-number-overlay tnum">{value}</span>
          )}
        </>
      ) : (
        <svg
          width="48"
          height="48"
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
            fill="#1A2130"
            stroke="url(#dieGoldGrad)"
            strokeWidth="2.2"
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
  isHumanTurn,
  potBounceSeq = 0,
  dieRollSeq = 0,
}: CenterHubProps) {
  return (
    <div className="center-hub-wrap">
      <div className={`hub-phase-chip ${isHumanTurn ? 'active' : ''}`}>
        <span
          style={{
            width: '6px',
            height: '6px',
            minWidth: '6px',
            minHeight: '6px',
            borderRadius: '50%',
            background: isHumanTurn ? 'var(--gold-bright)' : 'var(--text-muted)',
          }}
        />
        <span>{PHASE_LABEL[phase]}</span>
      </div>

      <div className="center-hub">
        <div className="hub-top-row">
          <div className="hub-die-block">
            <OctaDieBadge value={limit} dieRollSeq={dieRollSeq} />
            <div className="hub-die-meta">
              <span className="hub-label">한계 숫자</span>
              <span className="hub-limit-value tnum">{limit}</span>
            </div>
          </div>

          <div className={`hub-deck-pill tnum ${deckRemaining === 0 ? 'empty' : ''}`}>
            <span
              className="icon-box"
              style={{ width: '14px', height: '14px', minWidth: '14px', minHeight: '14px' }}
            >
              <Layers size={13} />
            </span>
            <span>덱 {deckRemaining}</span>
          </div>
        </div>

        <div
          key={`pot-${potBounceSeq}`}
          className={`hub-pot-bar ${potBounceSeq > 0 ? 'pot-bounce' : ''}`}
          data-pot-anchor="true"
        >
          <div className="hub-pot-left">
            <ChipStackView amount={pot} size="xs" maxStacks={3} />
            <span className="hub-pot-label">POT</span>
          </div>
          <span className="hub-pot-value tnum">{pot}</span>
        </div>

        <div className="hub-bet-meta tnum">
          <span className="hub-bet-item">
            베팅 <strong>{currentBet}</strong>
          </span>
          <span className="hub-bet-item">
            상한(Cap) <strong>{roundBetCap}</strong>
          </span>
        </div>
      </div>
    </div>
  );
}
