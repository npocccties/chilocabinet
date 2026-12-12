import { defineConfig } from "prisma/config";

// Prisma CLI（generate・db pull など）の設定。Prisma 7 から接続先は schema ではなくここに書く。
// .env は自動では読まれないので、DATABASE_URL は環境変数で渡す。
// generate（CI・イメージのビルド）は接続しないので、未設定でも通るようにしている。
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    seed: 'ts-node --compiler-options {"module":"CommonJS"} prisma/seed.ts',
  },
  datasource: {
    url: process.env.DATABASE_URL ?? "",
  },
});
