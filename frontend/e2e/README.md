# E2E (Playwright) — 내 여정

시나리오: **코스 직접 짓기 → 보관함 확인 → 방문 날짜(일정) 등록** (`journey.spec.ts`)

## 무엇을 실제로 검증하나

| 구간 | 실제/대체 |
|---|---|
| 화면 | 실제 Next 개발 서버(`next dev`, 3100) — 프로덕션 빌드가 아니다 |
| API | 실제 Express(4100) — 코스·일정·인증 라우트는 모킹하지 않는다 |
| DB | 실제 PostgreSQL(격리된 로컬/CI 일회용). 마이그레이션은 저장소 파일을 그대로 적용 |
| 인증 | **실제 가입 API**로 실행마다 새 계정을 만들고 세션 쿠키를 저장(`auth.setup.ts`). 가입·로그인 **화면**과 카카오 로그인은 생략 |
| `/api/places` | **고정 응답(장소 3곳).** 백엔드가 공공데이터 API를 실시간 집계하는 외부 의존이라 |
| `/api/kakao-places` | **빈 응답.** 카카오 로컬 API 프록시 |
| 그 밖의 외부 요청 | 차단(카카오 SDK·외부 이미지 등) |
| 기기 | Chromium의 **모바일 viewport 에뮬레이션**(Pixel 7, `Asia/Seoul`). 실기기·iOS Safari·웹뷰 테스트가 아니다 |

화면의 낙관적 업데이트만 보고 통과하지 않도록, 일정 등록 뒤 같은 세션으로 `GET /api/courses/schedules`를
불러 서버에 그 날짜가 저장됐는지도 확인한다.

## 데이터 생성과 정리

- 계정: `e2e-<시각>-<난수>@e2e.daejourneyu.test` — 실행마다 새로 만든다. 코스·일정은 시나리오가 화면으로 만든다.
- 정리: `global-teardown.ts` → `backend/scripts/e2e/cleanup-users.ts`가 `@e2e.daejourneyu.test` 계정만 지운다
  (코스·일정은 `onDelete: Cascade`). 실패해도 teardown은 돈다.
- 안전장치: `E2E_DATABASE_URL`만 읽고(`backend/.env`의 DB를 쓰지 않음) 호스트가 localhost/127.0.0.1이 아니면 시작·정리 모두 중단.
  **운영 DB·운영 계정은 쓰지 않는다.**

## 로컬 실행

```bash
# 1) 격리된 DB 띄우기 — 둘 중 하나
#   (a) Docker가 있으면 통합 테스트용 컴포즈를 그대로 써도 된다
cd backend && npm run db:test:up
export E2E_DATABASE_URL="postgresql://test:test@127.0.0.1:54329/daejourneyu_test"
#   (b) Docker 없이: prisma dev로 개발 DB와 **다른 이름**의 인스턴스를 띄운다(별도 터미널, 켜 둔다)
cd backend && npx prisma dev --name daejourneyu-e2e
#   출력된 DATABASE_URL 뒤에 &pgbouncer=true 를 붙여서 넣는다(아래 '주의' 참고)
export E2E_DATABASE_URL="postgres://postgres:postgres@localhost:<포트>/template1?sslmode=disable&...&pgbouncer=true"

# 2) 의존성·브라우저(처음 한 번)
cd backend && npm ci
cd frontend && npm ci && npx playwright install chromium

# 3) 실행 — 프론트·백엔드 서버는 Playwright가 띄우고 끈다
cd frontend && npm run test:e2e
npx playwright show-trace test-results/<실패한 테스트>/trace.zip   # 실패 시
```

### 주의

- **`prisma dev`(PGlite)는 `&pgbouncer=true`가 필요하다.** 여러 클라이언트가 한 세션을 나눠 써서, 붙이지 않으면
  `prepared statement "s0" already exists`(42P05)로 API가 500을 낸다(실제로 겪음). 실제 PostgreSQL(Docker·CI)에는 필요 없다.
- 이 환경(Node 22.11)에서는 `prisma dev --detach`가 메시지 없이 서버를 띄우지 못했다. 원인은 확인하지 못했고, 위처럼
  포그라운드로 켜 두면 동작했다.
- 3100·4100 포트가 비어 있어야 한다(이미 떠 있는 서버를 재사용하지 않는다). 같은 `frontend/`에서 `npm run dev`(3000)를
  동시에 돌리면 `.next` 디렉터리를 같이 써서 충돌할 수 있다.

## CI

`.github/workflows/ci.yml`의 `e2e` job: PostgreSQL 16 서비스 컨테이너 → `npm run test:e2e`, 실패 시 리포트·trace를 artifact로 올린다.
