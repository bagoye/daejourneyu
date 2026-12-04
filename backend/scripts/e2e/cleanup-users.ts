/**
 * 프론트 Playwright E2E(frontend/e2e)가 만든 계정 정리. frontend/e2e/global-teardown.ts가 부른다.
 *   DATABASE_URL=<로컬 E2E DB> npx tsx scripts/e2e/cleanup-users.ts e2e.daejourneyu.test
 *
 * 안전장치: DATABASE_URL이 로컬이 아니면 멈추고, 인자로 받은 테스트 전용 도메인 이메일만 지운다.
 * 코스·일정·반려동물 등은 User FK의 onDelete: Cascade로 함께 지워진다.
 */
import { PrismaClient } from "@prisma/client";

const domain = process.argv[2];
if (!domain || !domain.endsWith(".test")) {
  throw new Error("지울 테스트 도메인(예: e2e.daejourneyu.test)을 인자로 주세요 — .test 도메인만 허용합니다");
}

const host = new URL(process.env.DATABASE_URL ?? "").hostname;
if (host !== "localhost" && host !== "127.0.0.1") {
  throw new Error(`E2E 정리는 로컬 DB에서만 실행합니다(현재 호스트: ${host})`);
}

const prisma = new PrismaClient();

async function main() {
  const { count } = await prisma.user.deleteMany({ where: { email: { endsWith: `@${domain}` } } });
  console.log(`[e2e] 테스트 계정 ${count}개 정리`);
}

main().finally(() => prisma.$disconnect());
