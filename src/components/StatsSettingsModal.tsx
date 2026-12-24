import { useEffect, useState } from 'react';
import { BarChart3, Settings, Trash2, X } from 'lucide-react';
import type { Difficulty, MatchEndMode, ShowdownResult } from '../game/types';
import type { AppSettings, PlayerStats } from '../storage/persistence';
import { IconBox } from './IconBox';

const REASON_SHORT: Record<ShowdownResult['reason'], string> = {
  all_folded: '전원 폴드',
  all_bust: '전원 버스트',
  best_hand: '최고 합',
  tie_split: '동점 분배',
};

interface StatsSettingsModalProps {
  open: boolean;
  initialTab: 'stats' | 'settings';
  stats: PlayerStats;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetStats: () => void;
  onClose: () => void;
}

const DIFF_LIST: { key: Difficulty; label: string }[] = [
  { key: 'easy', label: '입문' },
  { key: 'normal', label: '표준' },
  { key: 'master', label: '마스터' },
];

function pct(num: number, den: number): string {
  if (den <= 0) return '0%';
  return `${Math.round((num / den) * 100)}%`;
}

export function StatsSettingsModal({
  open,
  initialTab,
  stats,
  settings,
  onUpdateSettings,
  onResetStats,
  onClose,
}: StatsSettingsModalProps) {
  const [tab, setTab] = useState<'stats' | 'settings'>(initialTab);
  const [confirmReset, setConfirmReset] = useState(false);
  const [lastInitialTab, setLastInitialTab] = useState(initialTab);

  if (initialTab !== lastInitialTab) {
    setLastInitialTab(initialTab);
    setTab(initialTab);
  }

  useEffect(() => {
    if (!open) {
      setConfirmReset(false);
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="통계 및 설정"
      onClick={() => {
        setConfirmReset(false);
        onClose();
      }}
    >
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <IconBox size={20} color="var(--gold-bright)">
              {tab === 'stats' ? <BarChart3 size={18} /> : <Settings size={18} />}
            </IconBox>
            <span>{tab === 'stats' ? '전적 통계' : '환경 설정'}</span>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={() => {
              setConfirmReset(false);
              onClose();
            }}
            aria-label="닫기"
          >
            <IconBox size={18}>
              <X size={18} />
            </IconBox>
          </button>
        </div>

        <div style={{ padding: '10px 16px 0', flexShrink: 0 }}>
          <div className="tab-bar">
            <button
              type="button"
              className={`tab-btn ${tab === 'stats' ? 'active' : ''}`}
              onClick={() => setTab('stats')}
            >
              통계
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === 'settings' ? 'active' : ''}`}
              onClick={() => {
                setConfirmReset(false);
                setTab('settings');
              }}
            >
              설정
            </button>
          </div>
        </div>

        <div className="modal-body-scroll">
          {tab === 'stats' ? (
            <div className="modal-content">
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, 1fr)',
                  gap: '8px',
                }}
              >
                <div className="prob-card">
                  <span className="prob-label">매치 승률</span>
                  <span className="prob-value tnum" style={{ color: 'var(--gold-bright)' }}>
                    {pct(stats.totalWins, stats.totalMatches)}
                  </span>
                  <span className="tnum" style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                    {stats.totalWins}승 / {stats.totalMatches}전
                  </span>
                </div>
                <div className="prob-card">
                  <span className="prob-label">최고 순수익</span>
                  <span className="prob-value tnum" style={{ color: 'var(--emerald)' }}>
                    {stats.bestSinglePot}
                  </span>
                  <span className="tnum" style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                    칩
                  </span>
                </div>
                <div className="prob-card">
                  <span className="prob-label">누적 라운드</span>
                  <span className="prob-value tnum" style={{ color: 'var(--text-main)' }}>
                    {stats.totalRounds}
                  </span>
                </div>
                <div className="prob-card">
                  <span className="prob-label">버스트율</span>
                  <span className="prob-value tnum" style={{ color: 'var(--crimson)' }}>
                    {pct(stats.totalBusts, stats.totalRounds)}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <span className="option-label">난이도별 전적</span>
                {DIFF_LIST.map(({ key, label }) => {
                  const d = stats.byDifficulty[key];
                  return (
                    <div
                      key={key}
                      className="setting-row"
                      style={{ padding: '9px 12px' }}
                    >
                      <span style={{ fontSize: '12.5px', fontWeight: 800 }}>{label}</span>
                      <span
                        className="tnum"
                        style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}
                      >
                        {d.wins}승/{d.matches}전 ({pct(d.wins, d.matches)}) · 버스트{' '}
                        {pct(d.busts, d.rounds)}
                      </span>
                    </div>
                  );
                })}
              </div>

              {stats.recentLogs.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <span className="option-label">최근 라운드 기록</span>
                  {[...stats.recentLogs]
                    .reverse()
                    .slice(0, 8)
                    .map((entry, idx) => {
                      const deltaStr =
                        entry.humanDelta > 0 ? `+${entry.humanDelta}` : `${entry.humanDelta}`;
                      const deltaColor =
                        entry.humanDelta > 0
                          ? 'var(--emerald)'
                          : entry.humanDelta < 0
                            ? 'var(--crimson)'
                            : 'var(--text-muted)';
                      return (
                        <div
                          key={`${idx}-${entry.roundNumber}-${entry.limit}-${entry.pot}`}
                          className="setting-row"
                          style={{ padding: '7px 10px' }}
                        >
                          <span style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>
                            <strong className="tnum" style={{ color: 'var(--text-main)' }}>
                              R{entry.roundNumber}
                            </strong>{' '}
                            · {REASON_SHORT[entry.reason]} · 팟{' '}
                            <span className="tnum" style={{ color: 'var(--stud-gold)' }}>
                              {entry.pot}
                            </span>
                          </span>
                          <span
                            className="tnum"
                            style={{ fontSize: '11.5px', fontWeight: 800, color: deltaColor }}
                          >
                            {deltaStr}칩
                          </span>
                        </div>
                      );
                    })}
                </div>
              )}

              {!confirmReset ? (
                <button
                  type="button"
                  className="act-btn crimson"
                  style={{ minHeight: '40px', fontSize: '12.5px' }}
                  onClick={() => setConfirmReset(true)}
                >
                  <IconBox size={15}>
                    <Trash2 size={14} />
                  </IconBox>
                  <span>통계 초기화</span>
                </button>
              ) : (
                <div className="action-row">
                  <button
                    type="button"
                    className="act-btn ghost"
                    style={{ minHeight: '40px', fontSize: '12.5px' }}
                    onClick={() => setConfirmReset(false)}
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    className="act-btn crimson"
                    style={{ minHeight: '40px', fontSize: '12.5px' }}
                    onClick={() => {
                      onResetStats();
                      setConfirmReset(false);
                    }}
                  >
                    정말 초기화
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="modal-content">
              <div className="setting-row">
                <div className="setting-text">
                  <span className="setting-label">효과음</span>
                  <span className="setting-desc">카드/주사위/칩 오프라인 합성음</span>
                </div>
                <button
                  type="button"
                  className={`toggle-switch ${settings.soundEnabled ? 'on' : ''}`}
                  role="switch"
                  aria-checked={settings.soundEnabled}
                  aria-label="효과음 켜기/끄기"
                  onClick={() =>
                    onUpdateSettings({ soundEnabled: !settings.soundEnabled })
                  }
                >
                  <div className="toggle-thumb" />
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-text">
                  <span className="setting-label">진동 (햅틱)</span>
                  <span className="setting-desc">버튼 및 쇼다운 진동 피드백</span>
                </div>
                <button
                  type="button"
                  className={`toggle-switch ${settings.hapticsEnabled ? 'on' : ''}`}
                  role="switch"
                  aria-checked={settings.hapticsEnabled}
                  aria-label="진동 햅틱 켜기/끄기"
                  onClick={() =>
                    onUpdateSettings({ hapticsEnabled: !settings.hapticsEnabled })
                  }
                >
                  <div className="toggle-thumb" />
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-text">
                  <span className="setting-label">카운터 확률 표시</span>
                  <span className="setting-desc">다음 HIT 버스트/정확 확률</span>
                </div>
                <button
                  type="button"
                  className={`toggle-switch ${settings.showProbInCounter ? 'on' : ''}`}
                  role="switch"
                  aria-checked={settings.showProbInCounter}
                  aria-label="카운터 확률 표시 켜기/끄기"
                  onClick={() =>
                    onUpdateSettings({ showProbInCounter: !settings.showProbInCounter })
                  }
                >
                  <div className="toggle-thumb" />
                </button>
              </div>

              <div className="option-row">
                <span className="option-label">AI 속도</span>
                <div className="pill-group">
                  <button
                    type="button"
                    className={`pill-btn ${settings.aiSpeed === 'normal' ? 'active' : ''}`}
                    onClick={() => onUpdateSettings({ aiSpeed: 'normal' })}
                  >
                    보통
                  </button>
                  <button
                    type="button"
                    className={`pill-btn ${settings.aiSpeed === 'fast' ? 'active' : ''}`}
                    onClick={() => onUpdateSettings({ aiSpeed: 'fast' })}
                  >
                    빠름
                  </button>
                </div>
              </div>

              <div className="option-row">
                <span className="option-label">기본 인원</span>
                <div className="pill-group">
                  {([3, 4, 5] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`pill-btn tnum ${settings.defaultPlayerCount === n ? 'active' : ''}`}
                      onClick={() => onUpdateSettings({ defaultPlayerCount: n })}
                    >
                      {n}인
                    </button>
                  ))}
                </div>
              </div>

              <div className="option-row">
                <span className="option-label">기본 시작 칩</span>
                <div className="pill-group">
                  {([15, 30, 50] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`pill-btn tnum ${settings.defaultChips === c ? 'active' : ''}`}
                      onClick={() => onUpdateSettings({ defaultChips: c })}
                    >
                      {c}개
                    </button>
                  ))}
                </div>
              </div>

              <div className="option-row">
                <span className="option-label">기본 AI 난이도</span>
                <div className="pill-group">
                  {DIFF_LIST.map((d) => (
                    <button
                      key={d.key}
                      type="button"
                      className={`pill-btn ${settings.defaultDifficulty === d.key ? 'active' : ''}`}
                      onClick={() => onUpdateSettings({ defaultDifficulty: d.key })}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="option-row">
                <span className="option-label">기본 종료 조건</span>
                <div className="pill-group">
                  {(
                    [
                      { v: 'last_standing', l: '최후 1인' },
                      { v: 'first_bust_out', l: '첫 탈락' },
                    ] as { v: MatchEndMode; l: string }[]
                  ).map((m) => (
                    <button
                      key={m.v}
                      type="button"
                      className={`pill-btn ${settings.defaultEndMode === m.v ? 'active' : ''}`}
                      onClick={() => onUpdateSettings({ defaultEndMode: m.v })}
                    >
                      {m.l}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
