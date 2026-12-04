import { execFileSync } from "node:child_process";
import path from "node:path";
import { E2E_EMAIL_DOMAIN, e2eDatabaseUrl } from "./env";

/**
 * E2E 종료 후: E2E가 만든 계정(@e2e.daejourneyu.test)만 지운다. 코스·일정·반려동물은 User FK의
 * onDelete: Cascade로 같이 지워진다. 백엔드의 Prisma 클라이언트를 그대로 쓰려고 backend/에서 스크립트를 돌린다.
 */
export default function globalTeardown() {
  const url = e2eDatabaseUrl();
  execFileSync("npx", ["tsx", "scripts/e2e/cleanup-users.ts", E2E_EMAIL_DOMAIN], {
    cwd: path.resolve(__dirname, "../../backend"),
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
  });
}
