import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Course, User } from "@/types";
import { AuthHydrator } from "@/components/shell/AuthHydrator";
import { useCourses } from "@/hooks/useCourses";
import { createQueryClient } from "@/lib/queryClient";
import { useAuthStore } from "@/stores/useAuthStore";
import { usePetStore } from "@/stores/usePetStore";
import { makeCourse, makeUser } from "@/test/fixtures";
import { api, holdResponse, http, HttpResponse } from "@/test/msw/handlers";
import { server } from "@/test/msw/server";
import { resetNavigation } from "@/test/navigation";
import CourseVaultPage from "../../../app/(shell)/schedule/vault/page";

vi.mock("next/navigation", async () => (await import("@/test/navigation")).navigationMock);

/**
 * 세션 경계 — 같은 탭에서 A 로그아웃 → B 로그인(새로고침 없음)했을 때 A의 서버 데이터가 B 화면에 보이면 안 된다.
 *
 * 인증 API(`@/lib/api/auth`)만 가짜로 바꾸고, 코스 조회는 실제 훅 → fetch → MSW를 탄다. MSW 핸들러는
 * "요청이 도착한 순간의 세션 쿠키" 주인의 코스를 돌려준다 — 응답을 붙잡아 두면 늦게 도착한 응답을 재현할 수 있다.
 * QueryClient는 테스트용이 아니라 **앱과 같은 기본값**(createQueryClient: staleTime 30초)을 쓴다.
 */

/** 서버 쪽 "현재 쿠키의 주인". 로그인·로그아웃 요청이 바꾼다. */
let sessionUser: User | null = null;

vi.mock("@/lib/api/auth", () => ({
  meRequest: vi.fn(async () => ({ ok: false })),
  signupRequest: vi.fn(),
  loginRequest: vi.fn(async ({ email }: { email: string }) => {
    sessionUser = email === "a@example.test" ? userA : userB;
    return { ok: true, user: sessionUser };
  }),
  logoutRequest: vi.fn(async () => {
    sessionUser = null;
  }),
}));

const userA = makeUser({ id: "user-a", nickname: "A" });
const userB = makeUser({ id: "user-b", nickname: "B" });

const coursesByUser: Record<string, Course[]> = {
  "user-a": [makeCourse({ id: "course-a", label: "A의 비밀 코스" })],
  "user-b": [makeCourse({ id: "course-b", label: "B의 산책 코스" })],
};

/** 요청 도착 시점의 세션으로 응답 본문을 정한다(실제 서버가 쿠키를 읽는 시점과 같다). */
function coursesForSession() {
  return sessionUser ? HttpResponse.json(coursesByUser[sessionUser.id]) : HttpResponse.json({ error: "로그인 필요" }, { status: 401 });
}

function renderApp(client: QueryClient = createQueryClient()) {
  render(
    <QueryClientProvider client={client}>
      <AuthHydrator />
      <CourseVaultPage />
    </QueryClientProvider>
  );
  return client;
}

const login = (who: "a" | "b") => act(() => useAuthStore.getState().login({ email: `${who}@example.test`, password: "pw" }).then(() => undefined));
const logout = () => act(() => useAuthStore.getState().logout());

beforeEach(() => {
  sessionUser = null;
  resetNavigation("/schedule/vault");
  useAuthStore.setState({ isLoggedIn: false, user: null, hydrated: false });
  usePetStore.setState({ pets: [], activePetIndex: 0, hydrated: false });
  server.use(
    http.get(api("/api/courses"), coursesForSession),
    http.get(api("/api/pets"), () => HttpResponse.json({ pets: [] }))
  );
});

describe("세션 경계 — 계정 전환 시 Query 캐시 격리", () => {
  it("A 로그아웃 → B 로그인 직후, B 응답이 오기 전에도 A의 코스를 보여주지 않는다", async () => {
    renderApp();
    await waitFor(() => expect(useAuthStore.getState().hydrated).toBe(true));

    await login("a");
    expect(await screen.findByText("A의 비밀 코스")).toBeTruthy();

    await logout();
    expect(screen.queryByText("A의 비밀 코스")).toBeNull();

    // B의 목록 응답은 붙잡아 둔다 — 그 사이 화면이 무엇을 보여주는지가 핵심이다.
    const bResponse = holdResponse(coursesForSession);
    server.use(http.get(api("/api/courses"), bResponse.resolver));
    await login("b");

    expect(screen.queryByText("A의 비밀 코스")).toBeNull();
    expect(screen.getByText("불러오는 중…")).toBeTruthy();

    bResponse.release();
    expect(await screen.findByText("B의 산책 코스")).toBeTruthy();
    expect(screen.queryByText("A의 비밀 코스")).toBeNull();
  });

  it("A 세션에서 출발한 조회 응답이 B 로그인 뒤에 도착해도 B 화면·캐시에 쓰이지 않는다", async () => {
    const client = renderApp();
    await waitFor(() => expect(useAuthStore.getState().hydrated).toBe(true));

    // A의 첫 조회는 서버에 도착(세션 = A)했지만 응답은 아직 오지 않은 상태로 둔다.
    let aRequests = 0;
    const aResponse = holdResponse(() => HttpResponse.json(coursesByUser["user-a"]));
    server.use(
      http.get(api("/api/courses"), () => {
        if (sessionUser?.id === "user-a") {
          aRequests += 1;
          return aResponse.resolver();
        }
        return coursesForSession();
      })
    );
    await login("a");
    await waitFor(() => expect(aRequests).toBe(1));

    await logout();
    await login("b");

    // B가 로그인한 뒤에야 A의 응답이 도착한다.
    await act(async () => aResponse.release());
    await waitFor(() => expect(screen.queryByText("불러오는 중…")).toBeNull());

    expect(screen.queryByText("A의 비밀 코스")).toBeNull();
    expect(screen.getByText("B의 산책 코스")).toBeTruthy();
    expect(client.getQueryData<Course[]>(["courses"])?.map((course) => course.id)).toEqual(["course-b"]);
  });

  it("비로그인 → 로그인 전환(지울 사용자 데이터가 없음)에서는 이미 받아 둔 공개 데이터 캐시를 지우지 않는다", async () => {
    const client = createQueryClient();
    client.setQueryData(["places", null, null, null], [{ id: "place-1" }]);
    renderApp(client);
    await waitFor(() => expect(useAuthStore.getState().hydrated).toBe(true));

    await login("a");
    expect(await screen.findByText("A의 비밀 코스")).toBeTruthy();
    expect(client.getQueryData(["places", null, null, null])).toEqual([{ id: "place-1" }]);
  });
});

describe("세션 경계 — 로그아웃 없이 다른 계정으로 바로 로그인(세션 만료 후 재로그인 등)", () => {
  it("B 상태로 처음 그려지는 렌더부터 A의 코스가 섞이지 않는다", async () => {
    // 화면에 최종적으로 보이는 것만 보면 effect에서 늦게 지워도 통과한다. 렌더마다 "사용자는 B인데 A 데이터"
    // 조합이 한 번이라도 나왔는지를 기록해, 사용자 상태와 캐시가 같은 렌더에서 맞물리는지 확인한다.
    const leaks: string[] = [];
    function LeakProbe() {
      const user = useAuthStore((state) => state.user);
      const { data } = useCourses();
      if (user?.id === "user-b" && data?.some((course) => course.id === "course-a")) leaks.push("A 코스가 B 렌더에 섞임");
      return null;
    }

    const client = createQueryClient();
    render(
      <QueryClientProvider client={client}>
        <AuthHydrator />
        <LeakProbe />
        <CourseVaultPage />
      </QueryClientProvider>
    );
    await waitFor(() => expect(useAuthStore.getState().hydrated).toBe(true));

    await login("a");
    expect(await screen.findByText("A의 비밀 코스")).toBeTruthy();

    // 로그아웃 없이 B로 로그인한다(세션이 서버에서 이미 끊겨 다시 로그인하는 경우).
    await login("b");
    expect(await screen.findByText("B의 산책 코스")).toBeTruthy();
    expect(screen.queryByText("A의 비밀 코스")).toBeNull();
    expect(leaks).toEqual([]);
  });
});

describe("세션 경계 — 로그아웃", () => {
  it("로그아웃 순간 회원 전용 목록을 다시 요청하지 않는다(401 + 재시도 대기가 다음 로그인을 늦추지 않게)", async () => {
    renderApp();
    await waitFor(() => expect(useAuthStore.getState().hydrated).toBe(true));
    await login("a");
    expect(await screen.findByText("A의 비밀 코스")).toBeTruthy();

    let requestsAfterLogout = 0;
    server.use(
      http.get(api("/api/courses"), () => {
        requestsAfterLogout += 1;
        return coursesForSession();
      })
    );
    await logout();
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(requestsAfterLogout).toBe(0);
    expect(screen.queryByText("A의 비밀 코스")).toBeNull();
  });
});
