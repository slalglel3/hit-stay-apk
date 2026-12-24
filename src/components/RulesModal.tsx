import { BookOpen, X } from 'lucide-react';
import { DECK_COMPOSITION } from '../game/deck';
import type { CardValue } from '../game/types';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

const DECK_ORDER: CardValue[] = [7, 6, 5, 4, 3, 2, 1, -1];

const FLOW_STEPS = [
  '1. 앤티 지불 + 8면체 주사위(5~12) 한계 숫자 결정',
  '2. 각자 비공개 카드 3장 배분 → 1장 선택 공개',
  '3. 1차 베팅 (체크 / 콜 / 레이즈 / 폴드)',
  '4. 선부터 순차 HIT(공개 +1장) 또는 STAY',
  '5. 2차 베팅 → 쇼다운 및 팟 분배',
];

export function RulesModal({ open, onClose }: RulesModalProps) {
  if (!open) return null;

  return (
    <div
      className="overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="게임 규칙"
      onClick={onClose}
    >
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <span
              className="icon-box"
              style={{
                width: '20px',
                height: '20px',
                minWidth: '20px',
                minHeight: '20px',
                color: 'var(--gold-bright)',
              }}
            >
              <BookOpen size={18} />
            </span>
            <span>규칙 요약</span>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="닫기"
          >
            <span
              className="icon-box"
              style={{ width: '18px', height: '18px', minWidth: '18px', minHeight: '18px' }}
            >
              <X size={18} />
            </span>
          </button>
        </div>

        <div className="modal-body-scroll">
          <div className="modal-content" style={{ fontSize: '12.5px', lineHeight: 1.55 }}>
            <section style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
              <h3 style={{ fontSize: '13px', fontWeight: 800, color: 'var(--gold-bright)' }}>
                카드 덱 구성 (총 35장)
              </h3>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, 1fr)',
                  gap: '5px',
                }}
              >
                {DECK_ORDER.map((v) => (
                  <div
                    key={v}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '6px 8px',
                      borderRadius: '8px',
                      background:
                        v === -1 ? 'var(--crimson-dim)' : 'rgba(11, 13, 18, 0.55)',
                      border:
                        v === -1
                          ? '1px solid var(--crimson-border)'
                          : '1px solid var(--border-subtle)',
                    }}
                    className="tnum"
                  >
                    <strong style={{ color: v === -1 ? '#FF9A9A' : 'var(--text-main)' }}>
                      {v}
                    </strong>
                    <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>
                      {DECK_COMPOSITION[v]}장
                    </span>
                  </div>
                ))}
              </div>
              <p style={{ color: 'var(--text-muted)', fontSize: '11.5px' }}>
                매 라운드 종료 후 35장을 다시 모아 셔플합니다. <strong style={{ color: '#FF9A9A' }}>-1</strong> 카드는 합을 줄여 버스트를 뒤집는 핵심 변수입니다.
              </p>
            </section>

            <section style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <h3 style={{ fontSize: '13px', fontWeight: 800, color: 'var(--gold-bright)' }}>
                라운드 진행 흐름
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                {FLOW_STEPS.map((step) => (
                  <div
                    key={step}
                    style={{
                      padding: '7px 10px',
                      borderRadius: '9px',
                      background: 'rgba(11, 13, 18, 0.5)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-secondary)',
                      fontSize: '12px',
                    }}
                  >
                    {step}
                  </div>
                ))}
              </div>
            </section>

            <section style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <h3 style={{ fontSize: '13px', fontWeight: 800, color: 'var(--gold-bright)' }}>
                핵심 판정 규칙
              </h3>
              <ul
                style={{
                  listStyle: 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  color: 'var(--text-secondary)',
                  fontSize: '12px',
                }}
              >
                <li>
                  • <strong style={{ color: 'var(--text-main)' }}>앤티 증가</strong>: 기본 1칩, 10라운드마다 +1칩 증가 (부족 시 남은 칩 올인).
                </li>
                <li>
                  • <strong style={{ color: 'var(--text-main)' }}>베팅 상한 (Cap)</strong>: 사이드 팟 없이 미포기 인원 중 최저 스택 기준으로 이번 라운드 총 투입 상한을 제한합니다.
                </li>
                <li>
                  • <strong style={{ color: 'var(--text-main)' }}>승리 우선순위</strong>: ① 전원 폴드 독식 → ② 버스트 제외 한계 이하 최고 합 → ③ 합 동점 시 보유 카드 장수가 많은 쪽 승리.
                </li>
                <li>
                  • <strong style={{ color: 'var(--text-main)' }}>완전 동점 / 전원 버스트</strong>: 팟을 균등 분배하고, 남는 잔여 칩은 선 플레이어부터 시계 방향으로 1칩씩 배분합니다.
                </li>
                <li>
                  • <strong style={{ color: 'var(--text-main)' }}>덱 소진</strong>: 35장이 모두 떨어지면 HIT이 비활성화되고 STAY로 진행됩니다.
                </li>
              </ul>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
