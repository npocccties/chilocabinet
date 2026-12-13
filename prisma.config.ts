import { existsSync } from "node:fs";

import { defineConfig } from "prisma/config";

// Prisma CLI（generate・db pull・db seed など）の設定。Prisma 7 から接続先は schema ではなくここに書く。
// Prisma 7 は .env を自動では読まないので、Prisma 5 と同じく .env だけを読む（.env.production などは読まない）。
// すでに環境変数で DATABASE_URL が渡されていれば、そちらを使う。
if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    seed: 'ts-node --compiler-options {"module":"CommonJS"} prisma/seed.ts',
  },
  datasource: {
    // generate（CI・イメージのビルド）は接続しないので、未設定でも通るようにしている
    url: process.env.DATABASE_URL ?? "",
  },
});
