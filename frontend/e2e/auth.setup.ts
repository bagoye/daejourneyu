import { expect, test as setup } from "@playwright/test";
import { E2E_EMAIL_DOMAIN, STORAGE_STATE } from "./env";

/**
 * 인증 준비 — 실행마다 새 테스트 계정을 **실제 가입 API**로 만들고, 받은 httpOnly 세션 쿠키를 저장한다.
 *
 * - 프론트 오리진(/api/auth/signup → next.config.mjs rewrite → 백엔드)으로 호출해야 쿠키가 화면과 같은
 *   localhost에 붙는다.
 * - 생략하는 것: 가입·로그인 **화면** 입력과 카카오 로그인. 이 시나리오의 대상은 '내 여정'이라 인증은
 *   준비 단계로만 쓴다. 쿠키 발급·검증(JWT)은 실제 백엔드 코드를 그대로 탄다.
 */
setup("테스트 계정 가입", async ({ request }) => {
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const response = await request.post("/api/auth/signup", {
    data: { email: `e2e-${runId}@${E2E_EMAIL_DOMAIN}`, nickname: "E2E 보호자", password: "e2e-password-1234" },
  });
  expect(response.status(), await response.text()).toBe(201);

  const me = await request.get("/api/auth/me");
  expect(me.ok()).toBe(true);

  await request.storageState({ path: STORAGE_STATE });
});
