import { loadEnvConfig } from "@next/env";
import { defineConfig } from "prisma/config";

// Prisma CLI（generate・db pull・db seed など）の設定。Prisma 7 から接続先は schema ではなくここに書く。
// Prisma 7 は .env を自動では読まないので、Next.js と同じ決まりで .env・.env.development などを読む。
loadEnvConfig(process.cwd());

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
