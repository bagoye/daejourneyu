"use client";

import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/useAuthStore";
import { usePetStore } from "@/stores/usePetStore";
import { resetSessionCache } from "@/lib/queryClient";

/**
 * 앱 최초 마운트 시 /api/auth/me로 세션을 복구하고, 로그인 상태에 맞춰 반려동물 목록을 맞춘다.
 * 토큰이 httpOnly 쿠키에 있어 JS가 읽을 수 없으므로, 로그인 여부는 서버에 물어봐야 안다.
 */
export function AuthHydrator() {
  const hydrateAuth = useAuthStore((state) => state.hydrate);
  const isLoggedIn = useAuthStore((state) => state.isLoggedIn);
  const hydratePets = usePetStore((state) => state.hydrate);
  const clearPets = usePetStore((state) => state.clear);
  const queryClient = useQueryClient();

  useEffect(() => {
    void hydrateAuth();
  }, [hydrateAuth]);

  /**
   * 세션 경계 — 로그인돼 있던 사용자가 바뀌는 순간(로그아웃, 또는 세션이 끊긴 뒤 다른 계정으로 로그인)
   * Query 캐시의 모든 데이터를 초기화한다. queryKey에 사용자 id가 없어서(["courses"] 등) 그대로 두면 B가 A의
   * 목록을 보고, A 세션에서 출발해 아직 응답이 안 온 조회도 B의 화면이 이어받는다(AuthHydrator.test.tsx로 재현).
   *
   * - `clear()`(query 제거)가 아니라 `resetQueries()`(query 유지·상태 초기화)를 쓴다. 제거하면 이미 마운트된
   *   useQuery가 다시 렌더될 때까지 지워진 query를 붙잡고 A 데이터를 계속 보여준다 — 로그아웃 없이 A→B로
   *   바뀌면 isLoggedIn이 그대로라 다시 렌더되지 않아 화면이 A에 멈춘다(테스트로 확인).
   * - reset은 진행 중 조회를 취소해 늦게 온 응답을 버린다. 다시 받는 범위는 resetSessionCache 참고.
   * - 스토어 구독 콜백은 `set()` 안에서 동기로 불려, React가 새 사용자 상태로 그리기 전에 캐시가 초기화된다.
   * - 비로그인 → 로그인(최초 세션 복구 포함)에는 지울 사용자 데이터가 없으니 공개 캐시(장소 등)를 살려 둔다.
   */
  useEffect(
    () =>
      useAuthStore.subscribe((state, previous) => {
        if (previous.user && previous.user.id !== state.user?.id) void resetSessionCache(queryClient, state.user === null);
      }),
    [queryClient]
  );

  // 로그인/로그아웃 전환마다 반려동물 목록을 다시 맞춘다(다른 계정의 목록이 남지 않도록).
  const previousLoggedIn = useRef(false);
  useEffect(() => {
    if (isLoggedIn) {
      void hydratePets();
    } else if (previousLoggedIn.current) {
      clearPets();
    }
    previousLoggedIn.current = isLoggedIn;
  }, [isLoggedIn, hydratePets, clearPets]);

  return null;
}
