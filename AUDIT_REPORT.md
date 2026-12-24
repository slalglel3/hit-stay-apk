# HIT, STAY 전수 점검 리포트

- 대상 경로: `/home/slalglel/.gemini/antigravity-cli/scratch/hit-stay`
- 점검 범위: 전체 소스 코드 점검, `npm test` / `lint` / `build` 실행, 실제 브라우저(Headless Chrome `360×740` / `360×640` 뷰포트 + 실제 라운드 플레이 및 시나리오 재현)
- 점검 일시: 2026-12-24

> **사전 검증 요약**: `vitest`(6개 파일 40/40 통과), `eslint`, `tsc -b && vite build` 모두 통과. 런타임 JS 에러/경고 0건, 이미지 깨짐 0건. 다만 **실제 플레이·시각 검사·엣지 케이스 분석에서 아래 결함들이 다수 확인**되었습니다.

---

## 1. 게임 로직 · 상태 관리 버그

### [높음]
1. **탈락 후(`last_standing` 모드) 플레이어 관전 UX 및 통계 오염**
   - `src/game/engine.ts:399-422`: 칩이 0이 된 플레이어가 탈락해도 AI가 2명 이상 남아 있으면 매치가 계속 진행되며, **스킵/결과 즉시 보기 버튼 없이** AI끼리의 매 라운드 쇼다운 모달마다 사용자가 직접 `다음 라운드`를 눌러야 합니다.
   - **실제 플레이 확인 (`12_eliminated_360x740.png`)**: 탈락 후 `src/components/PlayerHand.tsx:184-190`에서 `OUT` 대신 **`FOLD`**, `합 0 / 5 · -5 여유`, `src/components/ActionBar.tsx:75-83`에서 **`폴드 대기 중 •••`**으로 잘못 표시됩니다.
   - `src/hooks/useGameController.ts:479-490`: **탈락 이후 AI끼리 진행한 라운드도** `totalRounds`와 난이도별 라운드 수에 합산되어 버스트율/라운드 통계를 왜곡합니다.

2. **숏스택 앤티 시 `currentBet > roundBetCap` 모순**
   - `src/game/engine.ts:258-271`, `src/game/rules.ts:76-80`: 예) 11라운드(`ante=2`)에서 1명이 1칩만 남아 1칩 올인하고 나머지가 2칩을 내면 `currentBet = 2`, `roundBetCap = min(1+0, 2+20, ...) = 1`이 됩니다.
   - **실제 플레이 확인 (`11_short_stack_ante_360x740.png`)**: 테이블 중앙에 **`베팅 2 · Cap 1`**처럼 논리적으로 모순된 문구가 그대로 노출됩니다.

3. **모달/드로어 열림 중 AI 턴이 멈추지 않음**
   - `src/hooks/useGameController.ts:511-540`: `activeModal === 'exit_confirm'`일 때만 AI 타이머를 중지합니다. **카드 카운터(`CounterDrawer`), 규칙, 로그, 통계/설정**을 보고 있는 동안에도 뒤에서 AI가 계속 액션·효과음·칩 비행·배너·쇼다운 모달을 실행합니다.

### [중간]
4. **무료 체크(`canCheck === true`) 상황에서 `폴드` 허용**
   - `src/game/rules.ts:102`, `src/components/ActionBar.tsx:262-275`: `toCall === 0`이거나 **심지어 0칩 올인 상태**에서도 빨간 `폴드` 버튼이 활성화됩니다. **실제 플레이(`full_play`, `11_short_stack_ante_360x740.png`)에서 확인** — 모바일 오터치로 공짜 체크를 버리고 기권하는 치명적 UX 결함입니다.

5. **설정 모달에서 변경한 기본 게임 옵션이 홈 화면에 반영되지 않음**
   - `src/components/HomeScreen.tsx:34-37`: `useState(settings.defaultPlayerCount)` 등으로 최초 마운트 시점에만 읽어오므로, 홈에서 설정 모달을 열어 기본 인원/칩/난이도/종료 조건을 바꿔도 앱을 재시작하기 전까지 홈 UI에 반영되지 않습니다.

6. **통계 `최고 획득 팟(bestSinglePot)` 의미 왜곡**
   - `src/storage/persistence.ts:472-484`: 순수익(`humanDelta`)이 아니라 본인 투입액까지 포함한 **총 수령액(`payout`)**을 저장합니다.
   - **실제 플레이(`full_play`) 확인**: 본인이 30칩으로 레이즈해 상대 전원 폴드로 **`+3`칩만 땄는데 `bestSinglePot: 33`**으로 기록되었습니다. 동점/전원 버스트로 원금보다 덜 돌려받아 **손해 본 라운드**도 최고 획득 팟에 기록됩니다.

7. **AI 확률/베팅 모델의 논리적 결함**
   - `src/game/ai.ts:79-85`: Master AI가 `BETTING_2`에서 상대가 4장 이상 보유 시 **`oppBustProb * 0.9`**로 버스트 확률을 일괄 낮추는데, 실제로는 추가 `HIT` 후 버스트 상태로 `STAY`한 경우가 많아 근거가 빈약/역행합니다.
   - `src/game/ai.ts:100-103`, `src/game/ai.ts:392-397`: 버스트 상태에서 `allOppBustProb === 0`(상대 패가 이미 확정 안전)이어도 승률을 최소 `0.01`로 클램프합니다. 공격형 AI(`foldMargin = +0.1`)는 `potOdds < 0.06`이면 **수학적으로 절대 이길 수 없는 100% 데드 핸드에서도 콜**할 수 있습니다.
   - `src/game/ai.ts:88-96`: 35장 유한 덱에서 여러 상대의 패를 서로 독립으로 곱해 5인전 승률 추정 오차가 커집니다.

8. **기타 상태/로직 엣지 케이스**
   - **재대결 시 `selectedPersonas` 유실**: `src/App.tsx:118-126` `handleRematch`가 `selectedPersonas`를 누락합니다.
   - **`CounterDrawer`가 `SHOWDOWN` / 폴드 / 종료 후에도 공개된 카드 미차감 & HIT 확률 계산**: `src/game/probability.ts:30-60`이 `card.revealed`만 검사해, 쇼다운에서 모든 카드가 테이블에 공개되어 있어도 미확인으로 집계합니다.
   - **`lastActionToast` 용도 혼용**: `src/game/engine.ts:312-316`이 `R{n} 시작 · 한계 {limit}` 알림을 `nextFirstPlayerId`에 붙여 보내는데, `src/App.tsx:132-141`은 상대 좌석에만 토스트를 띄우므로 **내가 선이면 아예 안 보이고, AI가 선이면 그 AI 말풍선으로 뜹니다.**
   - **`deriveLoadedMatchKey` 충돌 가능성**: `src/hooks/useGameController.ts:29-31`이 `logs.length`를 포함하지만 로그 상한(50개) 도달 후 저장/재개 시 키가 겹칠 수 있습니다.
   - **`LogModal` 키 충돌 및 `stats.recentLogs` 데드 데이터**: `src/components/LogModal.tsx:87` `key={`${entry.roundNumber}-${entry.pot}-${entry.limit}`}`는 여러 매치가 섞인 `stats.recentLogs` 사용 시 중복 키가 발생합니다. 실제로는 홈 화면에 로그 버튼이 없어 `stats.recentLogs`는 저장만 되고 표시되지 않습니다.
   - **최소 레이즈 증분 규칙 미적용**: `src/game/rules.ts:89` 항상 `currentBet + 1`만 허용해 직전 +10 레이즈 뒤에도 +1 미니레이즈가 가능합니다. (의도된 하우스룰이라면 규칙 모달에 명시 필요)

---

## 2. UI · 시각 레이아웃 문제 (실제 `360×740` / `360×640` 플레이 확인)

### [높음]
1. **상대 좌석 상태 배지(`STAY`/`THINK`/`FOLD`)가 좌석 카드 테두리 밖으로 이탈**
   - **실제 확인**: `08_table_5p_6cards_360x640.png` (`49STAY`: `scrollW 64 > clientW 51`), `12_eliminated_360x740.png` (`19THINK`: `scrollW 69 > clientW 51`), `full_play` (`29THINK`: `scrollW 70 > clientW 68`).
   - 원인: `src/index.css:589-593` `.seat-card.compact`의 좁은 내부 폭(`~51px`)에 칩 숫자와 `THINK`/`STAY` 배지가 한 줄(`flex` nowrap)로 들어가지 못합니다.

2. **레이즈 패널 오픈 시 AI 좌석과 주사위 트레이 겹침**
   - **실제 확인 (`raise_panel` DOM 감사)**: 하단 레이즈 패널이 열리며 `.casino-table-stage` 높이가 줄어들 때 **`ai-2 <-> dieTray`가 `64×5px` 겹칩니다.** (`360×640` 같은 더 짧은 화면에서는 더 심해짐)

3. **다수 HIT 카드(5~6장 이상) 겹침으로 숫자 판독 불가**
   - **실제 확인 (`07_table_5p_toast_360x740.png`, `08_table_5p_6cards_360x640.png`)**:
     - 상대 5~6장 보유 시 카드가 과하게 겹쳐 **공개된 카드의 숫자(`7`, `2`, `5` 등)가 다음 카드에 가려 전혀 읽히지 않습니다.** 카드 카운팅이 핵심인 게임에서 치명적입니다.
     - 내 손패도 6장일 때 **`-1` 카드의 본문 숫자와 `역전` 라벨이 오른쪽 카드(`3`)에 가려** 좌상단 작은 `-1`만 겨우 보입니다.

4. **`여유` 문구에 불필요한 음수 부호(`-2 여유`)**
   - `src/components/PlayerHand.tsx:45-47`: **전 화면에서 확인** — `합 6 / 8 · -2 여유`, `합 8 / 12 · -4 여유`, `합 11 / 12 · -1 여유`로 출력됩니다. `Math.abs(diff)`(`2 여유`)로 표기해야 자연스럽습니다.

### [중간]
5. **`여우(블러프)` 이름이 모든 인원수(3·4·5인)에서 항상 잘림**
   - **실제 확인**: 모든 테이블 스크린샷에서 `여우(블...` (`scrollW 57 > clientW 51~52`)로 말줄임표 처리됩니다. 이름을 짧게 하거나 좌석 텍스트 레이아웃을 조정해야 합니다.

6. **레이즈 패널 1칩 여유 시 UX 결함 & `1/2` 표기 혼동**
   - **실제 확인 (`10_raise_edge_360x740.png`)**: `minRaiseTo === maxRaiseTo === 5`일 때 움직이지 않는 슬라이더와 함께 **`+1 (5)`, `1/2 (5)`, `MAX (5)`** 버튼 3개가 모두 같은 숫자로 중복 표시됩니다.
   - `src/components/ActionBar.tsx:171`: `1/2` 버튼이 포커의 하프 팟(Half-Pot)이 아니라 `(minRaiseTo + maxRaiseTo) / 2`를 계산하므로 기대와 다릅니다.

7. **내 보유 칩 영역 아이콘 중복 및 0칩 시 레이아웃 밀림**
   - `src/components/PlayerHand.tsx:164-179`: `ChipStackView`(3D 칩 2종) + `Coins` 아이콘 + `보유 29`가 나란히 놓여 **칩 아이콘만 3개가 중복**됩니다.
   - `src/components/ChipStackView.tsx:115-128`: `amount === 0`일 때 `visibility: hidden`으로 빈 폭을 남겨 `12_eliminated_360x740.png`처럼 아바타와 `보유 0` 사이에 어색한 빈틈이 생깁니다.

8. **모달·버튼·타이포그래피 마감 부족**
   - `03_rules_360x740.png`, `04_settings_360x740.png`: 다크 누아르 모달에 **기본 밝은 회색 두꺼운 브라우저 스크롤바**가 그대로 노출됩니다.
   - `14_showdown_360x740.png`: `테이블 보기` 버튼이 `flex: 0 0 84px` 고정이라 글자가 좌우 여백 없이 꽉 낍니다.
   - `13_counter_360x740.png`: 안내 문구 줄바꿈 시 `영)` 한 글자만 다음 줄로 떨어집니다(고아 글자).
   - `src/components/CenterHub.tsx:265-267`: `베팅 1 · Cap 30` 폰트가 `9px`로 모바일 가독성이 낮습니다.

---

## 3. 조작 · 접근성(A11y) · 네이티브 경험

1. **Stage 1/2 쇼다운 연출 중 헤더 버튼 터치가 스킵에 먹힘**
   - `src/App.tsx:144-149`: `onPointerDownCapture={handleSkipCapture}`가 **최상위 루트 `<div>`**에 걸려 있어, 상단 `뒤로가기`/`카운터`/`로그`/`설정` 버튼을 눌러도 버튼 동작 대신 스킵으로 소비됩니다.

2. **안드로이드 하드웨어 뒤로가기 동작 버그 2건**
   - `src/hooks/useGameController.ts:697-715`: **`ShowdownOverlay`가 열려 있을 때 뒤로가기**를 누르면 쇼다운 모달이 닫히지 않고 그 위에 `홈으로 돌아가기` 확인 모달이 뜹니다.
   - `src/components/StatsSettingsModal.tsx:37`: 통계 초기화 1단계(`confirmReset = true`) 상태에서 **뒤로가기**로 모달을 닫으면 `confirmReset`이 초기화되지 않아, 다음에 통계를 열자마자 `정말 초기화` 확인 버튼이 바로 노출됩니다.

3. **터치 타깃 크기 부족 (모바일 권장 최소 44~48px 미달)**
   - **DOM 감사 결과**: 닫기 버튼 `31×31px`, 상단 헤더 아이콘 버튼 `32×32px`~`34×32px`, 토글 스위치 `43×25px`, 레이즈 퀵 버튼 높이 `30px`, 설정/통계 탭 `33px`, 설정 필 버튼 `35px`.

4. **토글 스위치 접근성 라벨 누락**
   - `src/components/StatsSettingsModal.tsx:226-273`: `효과음`, `진동 (햅틱)`, `카운터 확률 표시` 3개의 `role="switch"` 버튼에 모두 `aria-label`이 없습니다.

5. **키보드 조작 미지원**
   - 웹/데스크톱 브라우저 테스트 환경 기준 키보드 조작(`Esc`로 모달 닫기, `H`/`S`, `Enter` 등) 지원 없음 (모바일 전용이라면 후순위).

---

## 4. 코드 구조 · 빌드/배포

1. **거대 파일 집중 (모듈 분리 필요)**
   - `src/index.css`: **2,048줄** 단일 CSS 파일.
   - `src/hooks/useGameController.ts`: **856줄** (라우팅·모달·AI 스케줄러·통계·저장·백버튼·VFX 연결·액션 디스패치 혼재).
   - `src/hooks/useChipFlights.ts`: **696줄** (DOM 좌표 측정·애니메이션·사운드/햅틱·배너 상태 혼재).

2. **반복되는 인라인 스타일 & 로직 중복**
   - 거의 모든 컴포넌트에서 `<span className="icon-box" style={{ width: '16px', height: '16px', minWidth: '16px', minHeight: '16px' }}>` 패턴이 **25회 이상** 중복됩니다.
   - `roundBetCap` 계산이 `src/App.tsx:93-99`와 `src/game/rules.ts:76-80`에 중복되어 있습니다.

3. **CI/CD에서 Debug APK를 재서명해 배포**
   - `.github/workflows/build-apk.yml:49-51`: `./gradlew assembleDebug`로 빌드한 APK(기본 `android:debuggable="true"`)에 릴리즈 키스토어로 서명해 배포합니다. 릴리즈 빌드(`assembleRelease`)로 전환하는 것이 안전합니다.

---

## 우선 수정 권장 순서

1. **UI 파손 즉시 수정**: 좌석 배지 이탈(`STAY`/`THINK`), 다수 HIT 카드 가독성(2줄 래핑 또는 숫자 코너 재배치), 레이즈 패널 시 좌석-주사위 겹침, `-2 여유` 부호 제거.
2. **플레이 버그 수정**: 무료 체크/올인 시 `폴드` 비활성화(또는 경고), 탈락 후 관전 상태 UI/`OUT` 표시·스킵 버튼·통계 제외, 모달 열림 시 AI 일시정지, `HomeScreen` 기본값 동기화, `bestSinglePot` 순수익 기준 검토.
3. **조작/구조 개선**: `handleSkipCapture`에서 헤더 제외, 뒤로가기 시 `ShowdownOverlay` 닫기 및 `confirmReset` 리셋, `StatsSettingsModal` `aria-label`, 커스텀 다크 스크롤바, `assembleRelease` 전환.
