import type { PostListParams } from "@/lib/api/posts";

/**
 * TanStack Query 키를 한곳에 모은 팩토리.
 *
 * 규칙
 * - 첫 칸은 **도메인 이름**이고, 곧 무효화 단위다. `invalidateQueries({ queryKey: queryKeys.posts.all })`
 *   한 번이면 그 도메인의 목록·상세가 전부 다시 받아진다(키는 접두사로 매칭된다).
 * - 둘째 칸부터는 응답을 가르는 값(필터·id)만 넣는다. 화면 상태(모달 열림 등)는 넣지 않는다.
 * - 같은 데이터를 다른 모양으로 받는 쿼리는 도메인 안에서 `"list"`·`"detail"`로 갈라 둔다.
 * - 훅·컴포넌트에서는 키를 문자열 배열로 직접 쓰지 않는다 — 오타 하나로 무효화가 조용히 빗나간다.
 *   (훅 테스트는 반대로 리터럴로 단언한다. 팩토리가 실수로 키 모양을 바꾸면 거기서 걸리게.)
 */
export const queryKeys = {
  courses: {
    all: ["courses"] as const,
  },
  schedules: {
    all: ["schedules"] as const,
  },
  posts: {
    all: ["posts"] as const,
    list: (params: PostListParams) => ["posts", "list", params] as const,
    detail: (postId: string) => ["posts", "detail", postId] as const,
  },
  reviews: {
    all: ["reviews"] as const,
    /** 내가 쓴 후기 전체(배열 캐시) — 마이탭·뱃지·내 후기 화면 */
    mine: ["reviews", "mine"] as const,
    /** 장소 상세 후기(무한 스크롤 캐시 — { pages: [{ items, nextCursor }] }) */
    place: (placeId: string) => ["reviews", "place", placeId] as const,
  },
  reviewTags: {
    all: ["review-tags"] as const,
  },
  places: {
    all: ["places"] as const,
    list: (filter: { district?: string | null; category?: string | null; source?: string | null }) =>
      ["places", filter.district ?? null, filter.category ?? null, filter.source ?? null] as const,
  },
  /** 같은 /api/places지만 응답 타입(PickablePlace)이 달라 캐시를 따로 둔다. */
  pickablePlaces: {
    all: ["pickable-places"] as const,
  },
  kakaoPlaces: {
    search: (query: string, category: string) => ["kakao-places", query, category] as const,
  },
  articles: {
    all: ["articles"] as const,
  },
  festivals: {
    general: ["festivals", "general"] as const,
  },
  weather: {
    current: ["weather"] as const,
  },
};

/**
 * 로그인한 사용자만 받을 수 있는(서버가 비로그인이면 401을 주는) 쿼리인지. 세션 경계(AuthHydrator)가 로그아웃
 * 때 이 쿼리들은 다시 받지 않고 비우기만 한다. 회원 전용 쿼리를 새로 만들면 여기에 추가한다 — 빠뜨려도 데이터가
 * 섞이지는 않고(전체 초기화는 그대로), 로그아웃 순간 401 요청이 한 번 더 나갈 뿐이다.
 */
export function isMemberOnlyQueryKey(queryKey: readonly unknown[]): boolean {
  const [domain, kind, params] = queryKey;
  if (domain === "courses" || domain === "schedules") return true;
  if (domain === "reviews" && kind === "mine") return true;
  if (domain === "posts" && kind === "list") return (params as PostListParams | undefined)?.mine === true;
  return false;
}
