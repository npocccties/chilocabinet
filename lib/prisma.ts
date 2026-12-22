import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

import { LOCK_TIMEOUT_MS, STATEMENT_TIMEOUT_MS, TRANSACTION_TIMEOUT_MS } from "@/lib/dbTimeout";

// Prisma 7 から、DB への接続はドライバーのアダプター（pg）を通す。接続先は環境変数 DATABASE_URL。
// pg は接続先が渡されないと PGHOST などや localhost に黙ってつなぐので、未設定なら止める（Prisma 5 と同じく失敗させる）。
// ただし next build（ページの情報を集める段階）では DB を使わないので、未設定でも通す。
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl && process.env.NEXT_PHASE !== "phase-production-build") {
  throw new Error("DATABASE_URL が設定されていません。.env.production などで DB の接続先を設定してください。");
}

// pg の接続の待ち時間の既定は無期限なので、打ち切る。pg ではこの値が、接続の確立とプールの空き待ちの両方の上限になる。
// Prisma 5 の既定（接続 5 秒・プールの空き待ち 10 秒）の長いほうに合わせ、DB が止まっているときに API がいつまでも応答しないことを防ぐ。
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 10_000,
    lock_timeout: LOCK_TIMEOUT_MS,
    statement_timeout: STATEMENT_TIMEOUT_MS,
  }),
  transactionOptions: { timeout: TRANSACTION_TIMEOUT_MS },
  log: ["query", "error", "info", "warn"],
});

export default prisma;

export * from "@prisma/client";
