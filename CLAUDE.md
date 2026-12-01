# 여행 다트 — 프로젝트 규칙

바이브코딩 3회차 개인 프로젝트입니다. 무엇을 만드는지는 `PRD.md`, 평가 기준은 `criteria.md`를 봅니다.

## 작업 방식 (사용자 지정 — 토큰 절약)

- 목표를 걸고 **완료 조건(criteria.md)을 달성할 때까지 스스로 반복**합니다. 단계마다 멈춰 묻지 않습니다. 사용자만 할 수 있는 일(가입·로그인·키 발급·배포 승인)에서만 멈춥니다.
- 순서: 요구사항 분석 → 기존 코드 검토 → 구현 계획 → 코드 작성 → 단위 테스트(`npm test`) → 통합 테스트(서버 API + 브라우저) → 오류 수정 → 회귀 테스트 → 문서 업데이트
- 보고는 짧게.
- 코드는 **ponytail 원칙**(게으른 시니어 개발자: 문제를 다 풀되 새 코드는 최소, 검증·보안·데이터 보호·접근성·테스트는 절대 생략 안 함)을 따릅니다. 아래 파일이 원문입니다. 이 CLAUDE.md의 다른 규칙(한국어, 숫자는 코드가, 키는 서버에만 등)과 부딪히면 이 파일의 규칙이 우선입니다.

@.claude/rules/ponytail.md

## 파일 구조와 실행

| 파일 | 역할 |
|---|---|
| `public/index.html`, `style.css`, `app.js` | 화면 (브라우저) |
| `public/lib/rules.js` | 점수·경비·순위·플랜 B·옷차림·웻슈트 등 **숫자 규칙** (순수 함수) |
| `public/lib/conditions.js` | Open-Meteo 예보 + 평년 합치기 |
| `public/lib/dates.js`, `card-image.js` | 날짜 도우미, 카드 이미지 |
| `public/lib/poi.js`, `data/pois.json`, `scripts/build-pois.mjs` | 근처 여행지 걸러내기·지도 링크 / 미리 모은 장소 데이터 / 다시 모으기(`npm run pois`) |
| `public/lib/dartboard.js` | 다트판 애니메이션 |
| `public/data/countries.json` | 나라별 지역·통화·시간대·비자·전압 (요약, 기준 시점 `asOf`). 새 나라를 CSV에 넣으면 여기도 추가 (테스트가 확인) |
| `public/lib/store.js` | 최근 검색·즐겨찾기 (localStorage, 실패해도 멈추지 않게) |
| `public/og.png` | 링크 미리보기 이미지. 첫 화면(`/`)은 서버를 거쳐 og 주소가 전체 주소로 바뀜(`run_worker_first`) |
| `public/manifest.webmanifest`, `sw.js`, `icons/` | 앱 설치(PWA). sw.js는 화면 파일만 네트워크 우선으로 저장, `/api`와 예보는 저장 안 함. 화면 파일을 추가하면 `SHELL` 목록에도 추가 |
| `src/worker.js` 등 `src/` | **지금은 배포 안 함.** 나중에 서버(Cloudflare)로 AI 일정·실제 항공권을 붙일 때 쓰는 코드 |
| `.github/workflows/pages.yml` | main에 push → 단위 테스트 → `public/`을 GitHub Pages로 배포 (og 미리보기 주소도 이때 전체 주소로) |
| `src/places.js`, `gemini.js`, `flights.js` | CSV 검사, Gemini 호출·검사, 항공권 |
| `src/guard.js` | 호출 횟수 제한(숫자는 `wrangler.jsonc`의 `ratelimits`와 맞출 것), 일정 캐시 열쇠 |
| `public/about.html` | 이용 안내·면책·개인정보·데이터 출처 (주소는 `/about`). 데이터나 수집 방식이 바뀌면 함께 고칠 것 |
| `test/*.test.js` | 단위 테스트 (`npm test`, 네트워크 없이) |

- **배포 방식: GitHub Pages (수업 기준 「화면만 있는 페이지」).** 서버가 없으니 키도 없음 — AI 일정 대신 규칙 기반 일정(`buildItinerary`), 항공권은 추정값
- 주소는 모두 **상대 경로**로 (`/`로 시작하면 Pages의 `/저장소이름/` 아래에서 깨짐)
- 내 PC 실행: `npm run dev` → http://localhost:8787 (같은 와이파이 휴대폰: http://PC의IP:8787)
- 공유 링크 형식: `?b=예산(만원)&d=출발일&n=박&a=지역,…(kr,jp,cn,sea,eu,am,etc · 예전 domestic|overseas|all도 됨)&s=스타일,…` / 서핑 `&m=surf&l=초보` / 플랜 B `&p=장소id` / 모드 `&c=save(최저가)|flex(상류층)` (없으면 중산층)

## 늘 지킬 것

- 답과 화면 글은 한국어로, 쉬운 말로 씁니다.
- **한 단계씩** 만듭니다: 뼈대 → 데이터 → 기능 → 디자인. 단계마다 결과를 보여 주고 멈춥니다. 디자인 단계에서는 기능을 건드리지 않습니다.
- **숫자는 코드가, 글은 Gemini가** 만듭니다. 순위 점수·예산 합계·예산 초과 판정은 Gemini에게 맡기지 않습니다.
- Gemini에게는 JSON으로만 답하게 하고, 받은 값은 코드에서 숫자로 다시 읽어 검사합니다.

## 키와 비밀값

- 구조: 화면은 HTML·CSS·JS(브라우저), 키가 필요한 일은 Cloudflare Worker(서버)가 합니다. **HTML·CSS·JS 파일에는 키를 절대 넣지 않습니다** — 브라우저로 내려가는 것은 모두 보입니다.
- `GEMINI_API_KEY`, `TRAVELPAYOUTS_TOKEN`은 서버 비밀값에만 둡니다. 내 PC에서는 `.dev.vars`(사용자가 직접 만듦, 저장소 제외), 배포 때는 `wrangler secret put`. 내 PC는 `GEMINI_API_KEY`가 환경 변수에 이미 있습니다.
- Gemini 모델 순서: `gemini-3.8-flash` → (503·429·15초 초과) `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite`. `gemini-3.5-flash`는 매번 20초 넘게 걸려 제외, `gemini-2.5-flash`는 이 키로 못 씀(2026-12-01 실측). 목록은 `src/gemini.js`의 `MODELS`.
- 키 값을 대화·코드·로그에 적지 않습니다. (`.dev.vars`는 PC 환경 변수의 `GEMINI_API_KEY`를 값이 보이지 않게 옮겨 만들었습니다)
- `.dev.vars`, `.streamlit/secrets.toml`은 저장소에 올리지 않습니다(`.gitignore`).

## 데이터

- `public/data/destinations.csv`는 원본입니다. 고치지 말고, 바꿀 일이 있으면 먼저 묻습니다.
- `_est`로 끝나는 열은 **추정값**입니다. 화면에 「추정」이라고 표시합니다.
- `data/samples/`는 실제 API와 같은 모양의 **테스트용 가짜 값**입니다. 화면에 실제 예보처럼 보여 주지 않습니다. `marine_sample.csv`에는 일부러 빈 파도 높이 한 칸이 있습니다(빈 값 처리 확인용).
- 실제 개인정보(이름·연락처·카드 번호·얼굴 사진)는 넣지 않습니다.

## 바깥 API

- 날씨: Open-Meteo Forecast (`api.open-meteo.com/v1/forecast`), 키 없음
- 파도: Open-Meteo Marine (`marine-api.open-meteo.com/v1/marine`), 키 없음. 격자가 약 9km라서 가까운 스팟은 같은 예보가 나올 수 있습니다
- 항공권: Travelpayouts Data API, 인천(ICN) 출발, 토큰 필요. 최대 7일 전 값이라 「조회 시점」을 함께 보여 줍니다
- 모든 바깥 호출은 실패해도 앱이 멈추지 않게 하고(타임아웃, 429, 빈 값), 안내 문구를 보여 줍니다
- 출발일·기간은 제한하지 않습니다(1년 안, 0~30박). 날짜마다 예보가 있으면 🔮 예보, 없으면 📊 평년(Open-Meteo Archive·Marine 과거 날짜, 최근 5년 같은 날짜 평균)을 쓰고 화면에 구분해 표시합니다. 실측 예보 기간(2026-12-01): 날씨 16일, 파도 약 9일, 미세먼지 약 5일
