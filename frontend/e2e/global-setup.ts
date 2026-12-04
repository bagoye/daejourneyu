import { execSync } from "node:child_process";
import path from "node:path";
import { e2eDatabaseUrl } from "./env";

/**
 * E2E 시작 전 1회: 대상이 로컬 DB인지 확인하고, 저장소의 마이그레이션을 수정 없이 적용한다(스키마 = 운영과 동일).
 * 데이터 시드는 하지 않는다 — 시나리오가 필요한 계정·코스·일정은 테스트가 실제 API로 직접 만든다.
 */
export default function globalSetup() {
  const url = e2eDatabaseUrl();
  execSync("npx prisma migrate deploy", {
    cwd: path.resolve(__dirname, "../../backend"),
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
  });
}
