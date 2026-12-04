import { QueryClient } from "@tanstack/react-query";
import { isMemberOnlyQueryKey } from "@/lib/queryKeys";

/**
 * 로그인 사용자가 바뀔 때(로그아웃 또는 다른 계정) 캐시의 모든 데이터를 초기화한다. 호출부는 AuthHydrator.
 *
 * - query를 지우지(clear/removeQueries) 않고 reset한다. 마운트된 useQuery가 지워진 query를 붙잡고 옛 데이터를
 *   계속 보여주는 일을 막기 위해서다. reset은 진행 중 조회도 취소해 늦게 온 응답을 버린다.
 * - 다른 계정으로 바뀐 경우: 화면에 붙은 쿼리를 새 세션으로 전부 다시 받는다.
 * - 로그아웃한 경우: 회원 전용 쿼리는 비우기만 한다(다시 받으면 401 + 재시도 대기에 다음 로그인의 첫 조회가
 *   묶인다 — 테스트로 확인). 공개 쿼리는 비로그인 기준(예: 게시물 `saved`)으로 다시 받는다.
 */
export function resetSessionCache(client: QueryClient, signedOut: boolean): Promise<void> {
  if (!signedOut) return client.resetQueries();
  for (const query of client.getQueryCache().findAll({ predicate: (q) => isMemberOnlyQueryKey(q.queryKey) })) {
    query.reset();
  }
  return client.resetQueries({ predicate: (q) => !isMemberOnlyQueryKey(q.queryKey) });
}

/**
 * 앱 전역 QueryClient 기본값. 훅마다 같은 값을 반복해서 덮어쓰던 걸 여기로 올렸다.
 *
 * - staleTime 30초: 기본값(0)이면 탭을 오갈 때마다 같은 목록을 다시 받는다. 이 앱의 데이터(코스·후기·
 *   게시물)는 초 단위로 바뀌지 않고, 내가 바꾼 건 mutation이 캐시를 직접 고치거나 무효화해서 바로
 *   반영되므로 시간 기반 재조회는 느슨해도 된다. 더 오래 둬도 되는 데이터(장소·날씨)는 훅에서 늘린다.
 * - retry 1: 기본값(3회, 지수 백오프)이면 로컬 DB가 꺼져 있을 때 에러 화면까지 7초 넘게 걸린다.
 *   한 번의 일시적 실패만 흡수한다.
 * - mutation은 재시도하지 않는다(기본값). 코스 저장 같은 POST가 두 번 나가면 중복 생성된다.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: 1,
      },
    },
  });
}
