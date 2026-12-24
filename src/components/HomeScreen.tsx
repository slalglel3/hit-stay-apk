import { useState } from 'react';
import { BarChart3, BookOpen, Play, RotateCcw, Settings } from 'lucide-react';
import type { Difficulty, MatchConfig, MatchEndMode } from '../game/types';
import type { AppSettings } from '../storage/persistence';

interface HomeScreenProps {
  hasSavedMatch: boolean;
  settings: AppSettings;
  onStartNewMatch: (config: MatchConfig) => void;
  onContinueMatch: () => void;
  onOpenRules: () => void;
  onOpenStats: () => void;
  onOpenSettings: () => void;
}

const DIFF_OPTIONS: { value: Difficulty; label: string }[] = [
  { value: 'easy', label: '입문' },
  { value: 'normal', label: '표준' },
  { value: 'master', label: '마스터' },
];

const PLAYER_OPTIONS: (3 | 4 | 5)[] = [3, 4, 5];
const CHIP_OPTIONS: (15 | 30 | 50)[] = [15, 30, 50];

export function HomeScreen({
  hasSavedMatch,
  settings,
  onStartNewMatch,
  onContinueMatch,
  onOpenRules,
  onOpenStats,
  onOpenSettings,
}: HomeScreenProps) {
  const [playerCount, setPlayerCount] = useState<3 | 4 | 5>(settings.defaultPlayerCount);
  const [startingChips, setStartingChips] = useState<15 | 30 | 50>(settings.defaultChips);
  const [difficulty, setDifficulty] = useState<Difficulty>(settings.defaultDifficulty);
  const [endMode, setEndMode] = useState<MatchEndMode>(settings.defaultEndMode);

  const handleStart = () => {
    onStartNewMatch({
      playerCount,
      startingChips,
      difficulty,
      endMode,
    });
  };

  return (
    <main className="home-screen safe-container table-felt-bg">
      <div className="home-hero">
        <div
          style={{
            width: '74px',
            height: '74px',
            minWidth: '74px',
            minHeight: '74px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <svg
            width="74"
            height="74"
            viewBox="0 0 74 74"
            aria-hidden="true"
            style={{ display: 'block', flexShrink: 0 }}
          >
            <defs>
              <linearGradient id="logoGold" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#F7E199" />
                <stop offset="55%" stopColor="#D4AF37" />
                <stop offset="100%" stopColor="#8E6C16" />
              </linearGradient>
            </defs>
            <rect
              x="14"
              y="10"
              width="34"
              height="48"
              rx="6"
              transform="rotate(-12 31 34)"
              fill="#192133"
              stroke="rgba(212,175,55,0.45)"
              strokeWidth="1.8"
            />
            <rect
              x="26"
              y="14"
              width="34"
              height="48"
              rx="6"
              transform="rotate(9 43 38)"
              fill="#231217"
              stroke="#E05252"
              strokeWidth="1.8"
            />
            <polygon
              points="37,21 51,37 37,53 23,37"
              fill="#121722"
              stroke="url(#logoGold)"
              strokeWidth="2.4"
            />
            <text
              x="37"
              y="38.5"
              textAnchor="middle"
              dominantBaseline="central"
              fill="#F7E199"
              fontSize="16"
              fontWeight="900"
            >
              7
            </text>
          </svg>
        </div>

        <h1 className="home-title">HIT, STAY</h1>
        <p className="home-subtitle">오프라인 심리전 카드 테이블</p>
      </div>

      <section className="home-card" aria-label="새 게임 설정">
        <div className="option-row">
          <span className="option-label">인원</span>
          <div className="pill-group">
            {PLAYER_OPTIONS.map((cnt) => (
              <button
                key={cnt}
                type="button"
                className={`pill-btn tnum ${playerCount === cnt ? 'active' : ''}`}
                onClick={() => setPlayerCount(cnt)}
              >
                {cnt}인
              </button>
            ))}
          </div>
        </div>

        <div className="option-row">
          <span className="option-label">시작 칩</span>
          <div className="pill-group">
            {CHIP_OPTIONS.map((chips) => (
              <button
                key={chips}
                type="button"
                className={`pill-btn tnum ${startingChips === chips ? 'active' : ''}`}
                onClick={() => setStartingChips(chips)}
              >
                {chips}개
              </button>
            ))}
          </div>
        </div>

        <div className="option-row">
          <span className="option-label">AI 난이도</span>
          <div className="pill-group">
            {DIFF_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`pill-btn ${difficulty === opt.value ? 'active' : ''}`}
                onClick={() => setDifficulty(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="option-row">
          <span className="option-label">종료 조건</span>
          <div className="pill-group">
            <button
              type="button"
              className={`pill-btn ${endMode === 'last_standing' ? 'active' : ''}`}
              onClick={() => setEndMode('last_standing')}
            >
              최후 1인
            </button>
            <button
              type="button"
              className={`pill-btn ${endMode === 'first_bust_out' ? 'active' : ''}`}
              onClick={() => setEndMode('first_bust_out')}
            >
              첫 탈락
            </button>
          </div>
        </div>
      </section>

      <div className="home-cta-stack">
        {hasSavedMatch && (
          <button type="button" className="act-btn emerald" onClick={onContinueMatch}>
            <span
              className="icon-box"
              style={{ width: '16px', height: '16px', minWidth: '16px', minHeight: '16px' }}
            >
              <RotateCcw size={16} />
            </span>
            <span>이어하기</span>
          </button>
        )}

        <button type="button" className="act-btn gold" onClick={handleStart}>
          <span
            className="icon-box"
            style={{ width: '16px', height: '16px', minWidth: '16px', minHeight: '16px' }}
          >
            <Play size={16} fill="currentColor" />
          </span>
          <span>게임 시작</span>
        </button>

        <div className="home-utils">
          <button type="button" className="util-btn" onClick={onOpenRules}>
            <span
              className="icon-box"
              style={{ width: '15px', height: '15px', minWidth: '15px', minHeight: '15px' }}
            >
              <BookOpen size={14} />
            </span>
            <span>규칙</span>
          </button>
          <button type="button" className="util-btn" onClick={onOpenStats}>
            <span
              className="icon-box"
              style={{ width: '15px', height: '15px', minWidth: '15px', minHeight: '15px' }}
            >
              <BarChart3 size={14} />
            </span>
            <span>통계</span>
          </button>
          <button type="button" className="util-btn" onClick={onOpenSettings}>
            <span
              className="icon-box"
              style={{ width: '15px', height: '15px', minWidth: '15px', minHeight: '15px' }}
            >
              <Settings size={14} />
            </span>
            <span>설정</span>
          </button>
        </div>
      </div>
    </main>
  );
}
