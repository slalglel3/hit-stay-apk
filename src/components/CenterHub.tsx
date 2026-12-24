import { Coins, Layers } from 'lucide-react';
import type { RoundPhase } from '../game/types';

interface CenterHubProps {
  limit: number;
  deckRemaining: number;
  pot: number;
  currentBet: number;
  roundBetCap: number;
  phase: RoundPhase;
  isHumanTurn: boolean;
}

const PHASE_LABEL: Record<RoundPhase, string> = {
  CHOOSE_REVEAL: '공개 카드 선택',
  BETTING_1: '1차 베팅',
  HIT_STAY: 'HIT / STAY',
  BETTING_2: '2차 베팅',
  SHOWDOWN: '쇼다운 결과',
  MATCH_END: '매치 종료',
};

function OctaDieBadge({ value }: { value: number }) {
  return (
    <div
      style={{
        width: '48px',
        height: '48px',
        minWidth: '48px',
        minHeight: '48px',
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
      aria-label={`한계 주사위 ${value}`}
    >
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
          {value}
        </text>
      </svg>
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
            <OctaDieBadge value={limit} />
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

        <div className="hub-pot-bar">
          <div className="hub-pot-left">
            <span
              className="icon-box"
              style={{
                width: '18px',
                height: '18px',
                minWidth: '18px',
                minHeight: '18px',
                color: 'var(--gold-bright)',
              }}
            >
              <Coins size={16} />
            </span>
            <span className="hub-pot-label">POT</span>
          </div>
          <span className="hub-pot-value tnum">{pot}</span>
        </div>

        <div className="hub-bet-meta tnum">
          <span className="hub-bet-item">
            현재 베팅 <strong>{currentBet}</strong>
          </span>
          <span className="hub-bet-item">
            상한(Cap) <strong>{roundBetCap}</strong>
          </span>
        </div>
      </div>
    </div>
  );
}
