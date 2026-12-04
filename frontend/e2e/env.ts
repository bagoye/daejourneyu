/**
 * E2E 환경 값. 개발 서버(3000/4000)와 겹치지 않는 포트로 프론트·백엔드를 따로 띄운다.
 *
 * DB는 `E2E_DATABASE_URL` 하나로만 받는다 — backend/.env의 DATABASE_URL(개발·운영 DB)을 실수로 쓰지 않게,
 * 그 값을 읽지 않고 이 변수가 없으면 시작하지 않는다. 호스트가 localhost/127.0.0.1이 아니어도 중단한다.
 */
export const FRONTEND_PORT = 3100;
export const BACKEND_PORT = 4100;
export const BASE_URL = `http://localhost:${FRONTEND_PORT}`;
export const BACKEND_URL = `http://localhost:${BACKEND_PORT}`;

/** 인증 준비(auth.setup.ts)가 저장하는 세션 쿠키 파일. .gitignore 처리돼 있다. */
export const STORAGE_STATE = "e2e/.auth/user.json";

/** E2E가 만드는 계정의 이메일 형식. 정리(teardown)는 이 형식만 지운다. */
export const E2E_EMAIL_DOMAIN = "e2e.daejourneyu.test";

export function e2eDatabaseUrl(): string {
  const url = process.env.E2E_DATABASE_URL;
  if (!url) {
    throw new Error(
      "E2E_DATABASE_URL이 없습니다. 격리된 로컬 DB를 띄우고 그 URL을 넣어주세요 — frontend/e2e/README.md 참고"
    );
  }
  const host = new URL(url).hostname;
  if (host !== "localhost" && host !== "127.0.0.1") {
    throw new Error(`E2E는 로컬 DB에서만 실행합니다(현재 호스트: ${host})`);
  }
  return url;
}
