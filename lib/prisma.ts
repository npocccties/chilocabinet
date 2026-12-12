import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

// Prisma 7 から、DB への接続はドライバーのアダプター（pg）を通す。接続先は環境変数 DATABASE_URL。
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  log: ["query", "error", "info", "warn"],
});

export default prisma;

export * from "@prisma/client";
