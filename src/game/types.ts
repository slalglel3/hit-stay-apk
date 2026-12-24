export type CardValue = -1 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const CARD_VALUES: readonly CardValue[] = [7, 6, 5, 4, 3, 2, 1, -1];

export interface Card {
  id: string;        // e.g. 'c-7-0', 'c--1-6'
  value: CardValue;
  revealed: boolean; // true: visible to all, false: private to owner
  source: 'initial' | 'hit';
}

export type Difficulty = 'easy' | 'normal' | 'master';
export type Persona = 'calculator' | 'bluffer' | 'cautious' | 'aggressive';
export type MatchEndMode = 'last_standing' | 'first_bust_out';

export const AI_PERSONAS: readonly Persona[] = [
  'calculator',
  'bluffer',
  'cautious',
  'aggressive',
];

export const PERSONA_LABELS: Readonly<Record<Persona, string>> = {
  calculator: '확률계산형',
  bluffer: '블러퍼',
  cautious: '신중형',
  aggressive: '공격형',
};

export const PERSONA_NAMES: Readonly<Record<Persona, string>> = {
  calculator: '이성(확률)',
  bluffer: '여우(블러프)',
  cautious: '방패(신중)',
  aggressive: '송곳(공격)',
};

export const DIFFICULTY_LABELS: Readonly<Record<Difficulty, string>> = {
  easy: '입문',
  normal: '표준',
  master: '마스터',
};

export const END_MODE_LABELS: Readonly<Record<MatchEndMode, string>> = {
  last_standing: '최후 1인 생존',
  first_bust_out: '1명 탈락 종료',
};

export type RoundPhase =
  | 'CHOOSE_REVEAL'  // 초기 3장 중 1장 공개 선택
  | 'BETTING_1'      // 1차 베팅
  | 'HIT_STAY'       // HIT / STAY 순차 진행
  | 'BETTING_2'      // 2차 베팅
  | 'SHOWDOWN'       // 라운드 결과 공개 대기
  | 'MATCH_END';     // 매치 종료

export interface PlayerState {
  id: string;
  name: string;
  isHuman: boolean;
  persona?: Persona;
  seatIndex: number;
  chips: number;
  eliminated: boolean;
  folded: boolean;
  stayed: boolean;
  hand: Card[];
  committedThisRound: number; // 앤티 + 1차/2차 누적 투입액
  actedThisBetting: boolean;  // 현재 베팅 페이즈에서 최소 1회 행동 여부
}

export interface BetBounds {
  currentBet: number;
  roundBetCap: number;  // min(p.committedThisRound + p.chips for active players)
  toCall: number;       // max(0, currentBet - player.committedThisRound) (0 if all-in)
  canCheck: boolean;
  canCall: boolean;
  canRaise: boolean;
  minRaiseTo: number;   // 이번 라운드 총 투입 기준 최소 레이즈 목표액
  maxRaiseTo: number;   // roundBetCap
  canFold: boolean;
}

export interface ShowdownResult {
  reason: 'all_folded' | 'all_bust' | 'best_hand' | 'tie_split';
  winners: { playerId: string; name: string; payout: number; remainderBonus: number }[];
  rankings: {
    playerId: string;
    name: string;
    folded: boolean;
    cards: Card[];
    sum: number;
    cardCount: number;
    isBust: boolean;
    diffFromLimit: number; // limit - sum (버스트면 음수)
    payout: number;
  }[];
  potDistributed: number;
}

export interface MatchConfig {
  playerCount: 3 | 4 | 5;
  startingChips: 15 | 30 | 50;
  difficulty: Difficulty;
  endMode: MatchEndMode;
  selectedPersonas?: Persona[];
}

export interface RoundLogEntry {
  roundNumber: number;
  ante: number;
  limit: number;
  pot: number;
  reason: ShowdownResult['reason'];
  winnerNames: string[];
  humanDelta: number; // 라운드 종료 칩 - 라운드 시작 칩
  humanSum: number;
  humanBust: boolean;
  humanFolded: boolean;
}

export interface GameState {
  version: 1;
  config: MatchConfig;
  roundNumber: number;
  ante: number;              // 1 + Math.floor((roundNumber - 1) / 10)
  limit: number;             // 5..12
  pot: number;
  currentBet: number;        // 이번 라운드 현재 최고 누적 투입액
  firstPlayerId: string;     // 이번 라운드 선 플레이어
  activeTurnPlayerId: string | null;
  phase: RoundPhase;
  deck: Card[];              // 남은 카드 풀
  players: PlayerState[];
  lastShowdown: ShowdownResult | null;
  roundStartHumanChips: number;
  logs: RoundLogEntry[];
  lastActionToast: { playerId: string; text: string; seq: number } | null;
}

export type GameAction =
  | { type: 'CHOOSE_REVEAL'; playerId: string; cardId: string }
  | { type: 'BET_CHECK'; playerId: string }
  | { type: 'BET_CALL'; playerId: string }
  | { type: 'BET_RAISE'; playerId: string; targetTotalBet: number } // 이번 라운드 누적 투입액 기준
  | { type: 'BET_FOLD'; playerId: string }
  | { type: 'HIT'; playerId: string }
  | { type: 'STAY'; playerId: string }
  | { type: 'NEXT_ROUND' };
