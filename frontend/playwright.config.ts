import { defineConfig, devices } from "@playwright/test";
import { BACKEND_PORT, BACKEND_URL, BASE_URL, FRONTEND_PORT, STORAGE_STATE, e2eDatabaseUrl } from "./e2e/env";

/**
 * Playwright E2E — 실제 프론트(Next 개발 서버)와 실제 백엔드(Express)를 격리된 로컬 DB에 붙여 띄운다.
 * 실행 방법·범위·한계는 e2e/README.md.
 *
 * - 개발 서버(3000/4000)와 겹치지 않게 3100/4100을 쓰고, 이미 떠 있는 서버를 재사용하지 않는다
 *   (다른 DB에 붙은 서버를 모르고 쓰는 일을 막기 위해).
 * - 모바일 viewport는 Chromium 에뮬레이션(Pixel 7)이다. 실기기·웹뷰 테스트가 아니다.
 * - worker 1개·재시도 0회: 한 계정의 상태를 순서대로 쌓는 시나리오이고, 불안정하면 숨기지 않고 드러낸다.
 */
const databaseUrl = e2eDatabaseUrl();

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  use: {
    baseURL: BASE_URL,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "mobile-chromium",
      testMatch: /.*\.spec\.ts/,
      dependencies: ["setup"],
      use: { ...devices["Pixel 7"], storageState: STORAGE_STATE },
    },
  ],
  webServer: [
    {
      name: "backend",
      command: "npx tsx src/index.ts",
      cwd: "../backend",
      url: `${BACKEND_URL}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        PORT: String(BACKEND_PORT),
        DATABASE_URL: databaseUrl,
        DIRECT_URL: databaseUrl,
        // 테스트 전용 값. 운영 시크릿이 아니며 이 실행에서만 토큰 서명에 쓴다.
        JWT_SECRET: "e2e-only-jwt-secret",
        FRONTEND_ORIGIN: BASE_URL,
        NODE_ENV: "test",
      },
    },
    {
      name: "frontend",
      command: `npx next dev -p ${FRONTEND_PORT}`,
      url: BASE_URL,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        BACKEND_ORIGIN: BACKEND_URL,
        // 비워 두면 화면이 상대경로(/api)로 호출해 rewrite를 탄다 — 세션 쿠키가 같은 오리진에 붙는다.
        NEXT_PUBLIC_API_ORIGIN: "",
      },
    },
  ],
});
