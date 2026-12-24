# HIT, STAY

다크 누아르 테마의 **100% 오프라인 AI 대전 카드 심리전 Android APK** 게임입니다.  
(Vite + React 19 + TypeScript + Capacitor 7)

## 게임 개요 & 규칙

- **덱 구성 (총 35장)**: `7`(1), `6`(2), `5`(3), `4`(4), `3`(5), `2`(6), `1`(7), `-1`(7)
- **인원 / 시작 칩 / 종료 조건**: 3~5인(기본 4인) · 시작 칩 15/30/50(기본 30) · 최후 1인 생존 또는 1명 탈락 빠른 종료
- **라운드 흐름**:
  1. **앤티 & 주사위**: 기본 앤티 1칩(10라운드마다 +1칩 증가) 투입, 8면체 한계 주사위(`5~12`) 굴림
  2. **초기 배분 & 1장 공개**: 각자 3장 비공개 배분 후 1장을 직접 선택해 공개
  3. **1차 베팅**: 체크 / 콜 / 레이즈 / 폴드 (상한은 미포기 플레이어 최저 총 스택 기준)
  4. **HIT / STAY**: 선부터 시계 방향으로 공개 추가 카드(`HIT`) 또는 종료(`STAY`)
  5. **2차 베팅**: 최종 베팅 라운드
  6. **쇼다운**: 버스트 제외 최고 합 → 최다 카드 장수 → 완전 동점/전원 버스트 시 균등 분배(잔여 칩 선 우선)
- **AI 시스템**: 난이도 3단계(`입문` / `표준` / `마스터`) × 성향 4종(`확률계산형` / `블러퍼` / `신중형` / `공격형`)
- **조작 & 보조 기능**: 세로 한 손 엄지 존 하단 액션 바, 레이즈 슬라이더(`Min / 1/2 / Max`), 접이식 카드 카운팅 드로어, 라운드 로그, 전적 통계, 자동 이어하기

## 개발 및 검증 명령

```bash
npm install
npm run dev          # 로컬 개발 서버
npm test             # Vitest 단위 및 AI 시뮬레이션 테스트
npm run lint         # ESLint 검사
npm run build        # TypeScript 체크 + Vite 프로덕션 빌드
npx cap sync android # Android 웹 자산 동기화
```

## 보안 & 빌드 아키텍처

- **오프라인 전용**: 외부 CDN/폰트/음원/통신 없음, Web Audio API 합성 효과음 사용
- **AndroidManifest 하드닝**: `INTERNET` 권한 제거, `VIBRATE` 일반 권한 1개만 허용, `android:allowBackup="false"`, 세로 모드 고정(`portrait`)
- **WebView CSP**: `connect-src 'none'`, `object-src 'none'`, `frame-src 'none'`, `base-uri 'self'`
- **Capacitor 격리**: `cleartext: false`, `allowNavigation: []`, `allowMixedContent: false`, `webContentsDebuggingEnabled: false`, `loggingBehavior: 'none'`
- **영구 서명 CI/CD**: `.github/workflows/build-apk.yml`에서 `minSdkVersion 23` + GitHub Secrets(`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASS`, `ANDROID_KEYSTORE_ALIAS`) 기반 PKCS12 키스토어로 `zipalign` → `apksigner` v1+v2 서명 및 검증 수행 (일회용 키스토어 폴백 없음)

### 필수 GitHub Secrets
- `ANDROID_KEYSTORE_BASE64`: Base64 인코딩된 PKCS12(`.p12`) 영구 키스토어
- `ANDROID_KEYSTORE_PASS`: 키스토어 및 키 비밀번호
- `ANDROID_KEYSTORE_ALIAS`: 키 별칭
