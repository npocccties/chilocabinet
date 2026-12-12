import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

// Prisma 7 から、DB への接続はドライバーのアダプター（pg）を通す。接続先は環境変数 DATABASE_URL。
// pg の接続の待ち時間の既定は無期限なので、Prisma 5 の既定（接続 5 秒）に合わせて打ち切る。
// DB が止まっているときに、API がいつまでも応答しないことを防ぐ。
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5_000 }),
  log: ["query", "error", "info", "warn"],
});

export default prisma;

export * from "@prisma/client";
