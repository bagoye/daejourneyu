import { expect, test, type Page } from "@playwright/test";
import { BASE_URL } from "./env";

/**
 * 내 여정 — 코스 직접 짓기 → 보관함 확인 → 방문 날짜(일정) 등록.
 *
 * 실제로 타는 것: Next 개발 서버 → rewrite → Express → Prisma → 격리된 로컬 PostgreSQL.
 * 코스·일정·인증 API는 모킹하지 않는다.
 *
 * 고정 응답으로 바꾸는 것(외부 의존 — 실행마다 결과가 달라지거나 키가 필요해서):
 * - GET /api/places: 백엔드가 공공데이터 API를 실시간 집계한다(공모전 규정상 DB 적재 금지). 장소 3곳 고정.
 * - GET /api/kakao-places: 카카오 로컬 API 프록시. 빈 결과.
 * - 그 밖에 localhost:3100이 아닌 요청(카카오 SDK·외부 이미지 등)은 차단한다.
 */

const PLACES = [
  place("e2e-place-1", "E2E 갑천 산책길", "산책", "서구", 36.36, 127.38),
  place("e2e-place-2", "E2E 반려견 놀이터", "놀이터", "유성구", 36.37, 127.36),
  place("e2e-place-3", "E2E 동반 카페", "맛집", "중구", 36.33, 127.43),
];

function place(id: string, name: string, category: string, district: string, lat: number, lng: number) {
  return { id, name, category, district, condition: "전 견종 · 목줄 필수", petFriendly: true, smallDogOnly: false, lat, lng, imageUrl: null, source: "e2e", sourceTier: 1 };
}

async function isolateExternalDependencies(page: Page) {
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== BASE_URL) return route.abort();
    if (url.pathname === "/api/places") return route.fulfill({ json: PLACES });
    if (url.pathname === "/api/kakao-places") return route.fulfill({ json: { places: [] } });
    return route.continue();
  });
}

/** 다음 달 15일(Asia/Seoul 기준) — '오늘' 기본값에 기대지 않고 날짜를 명시적으로 고른다. */
function nextMonthFifteenth() {
  const [year, month] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit" })
    .format(new Date())
    .split("-")
    .map(Number);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return {
    ymd: `${nextYear}-${String(nextMonth).padStart(2, "0")}-15`,
    label: `${nextYear}년 ${nextMonth}월 15일`,
  };
}

test("코스를 직접 지어 보관함에 저장하고, 방문 날짜를 일정으로 등록한다", async ({ page }) => {
  await isolateExternalDependencies(page);
  const courseName = `E2E 코스 ${Date.now()}`;
  const visit = nextMonthFifteenth();

  // 1) 코스 직접 짓기 — 당일치기(기본값)로 장소 2곳 담기
  await page.goto("/schedule/course/new/manual");
  await page.getByRole("button", { name: "장소 담으러 가기" }).click();
  await page.getByRole("button", { name: /장소 추가하기/ }).click();
  await page.getByRole("button", { name: /E2E 갑천 산책길/ }).click();
  await page.getByRole("button", { name: /E2E 반려견 놀이터/ }).click();
  await page.getByRole("button", { name: "✓ 2곳 담았어요 · 완료" }).click();
  await page.getByRole("button", { name: "최적 동선 확인하기" }).click();

  // 2) 이름을 붙여 저장 — 서버가 실제로 만든 코스 id를 응답에서 받는다
  await page.getByPlaceholder(/에 만든 코스$/).fill(courseName);
  const [createResponse] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/courses"),
    page.getByRole("button", { name: "코스 저장하기" }).click(),
  ]);
  expect(createResponse.status()).toBe(201);
  const created = (await createResponse.json()) as { id: string; label: string };
  expect(created.label).toBe(courseName);
  await expect(page).toHaveURL(/\/schedule$/);

  // 3) 보관함 확인 — 미리보기와 전체 보기 모두에 서버 코스가 보인다
  await expect(page.getByText(courseName)).toBeVisible();
  await page.getByRole("button", { name: "전체 보기 ›" }).click();
  await expect(page).toHaveURL(/\/schedule\/vault$/);
  await expect(page.getByText("보관함 코스 1개")).toBeVisible();
  await expect(page.getByText(courseName)).toBeVisible();

  // 4) 방문 날짜 등록 — 다음 달 15일
  await page.getByRole("button", { name: "📅 일정 추가하기 ›" }).click();
  await expect(page).toHaveURL(new RegExp(`/schedule/course/${created.id}/schedule$`));
  await expect(page.getByText(courseName)).toBeVisible();
  await page.getByRole("button", { name: "다음 달" }).click();
  await page.getByRole("button", { name: visit.label, exact: true }).click();
  await expect(page.getByText(`선택한 날짜: ${visit.ymd}`)).toBeVisible();

  const [scheduleResponse] = await Promise.all([
    page.waitForResponse(
      (r) => r.request().method() === "POST" && new URL(r.url()).pathname === `/api/courses/${created.id}/schedule`
    ),
    page.getByRole("button", { name: /일정 등록하기/ }).click(),
  ]);
  expect(scheduleResponse.ok()).toBe(true);

  // 5) 캘린더로 이동해 그 날짜의 일정에 코스가 보인다
  await expect(page).toHaveURL(new RegExp(`/schedule\\?tab=calendar&date=${visit.ymd}$`));
  await expect(page.getByText(`${visit.ymd} 일정`)).toBeVisible();
  await expect(page.getByText("이 날엔 등록된 일정이 없어요.")).toHaveCount(0);
  // 닫힌 바텀시트('이 날짜에 추가할 코스')도 같은 코스명을 DOM에 갖고 있다(화면 밖으로 밀어 둘 뿐) —
  // 그날 일정 목록(DOM상 먼저 나옴)을 스크롤해 실제 화면 안에 보이는지로 확인한다.
  const scheduledCourse = page.getByText(courseName).first();
  await scheduledCourse.scrollIntoViewIfNeeded();
  await expect(scheduledCourse).toBeInViewport();

  // 6) 화면(낙관적 업데이트)만이 아니라 서버에 저장됐는지 같은 세션으로 확인한다
  const schedules = (await (await page.request.get("/api/courses/schedules")).json()) as { courseId: string; date: string }[];
  expect(schedules).toEqual([expect.objectContaining({ courseId: created.id, date: visit.ymd })]);

  // 7) 새로 들어와도(새 조회) 보관함 카드에 등록된 일정 수가 반영된다
  await page.goto("/schedule/vault");
  await expect(page.getByRole("button", { name: "📅 등록된 일정 1개 · 추가하기 ›" })).toBeVisible();
});
