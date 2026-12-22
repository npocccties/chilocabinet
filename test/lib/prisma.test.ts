import { PrismaPg } from "@prisma/adapter-pg";

import { LOCK_TIMEOUT_MS, STATEMENT_TIMEOUT_MS } from "@/lib/dbTimeout";

jest.mock("@prisma/adapter-pg", () => ({ PrismaPg: jest.fn() }));
jest.mock("@prisma/client", () => ({ PrismaClient: jest.fn() }));

const OLD_ENV = process.env;

afterAll(() => {
  process.env = OLD_ENV;
});

test("DB への接続に、ロックの待ちと問い合わせの時間の上限を付ける", async () => {
  process.env = { ...OLD_ENV, DATABASE_URL: "postgresql://user@db.example.org/test" };

  await import("@/lib/prisma");

  expect(PrismaPg).toHaveBeenCalledWith(
    expect.objectContaining({ lock_timeout: LOCK_TIMEOUT_MS, statement_timeout: STATEMENT_TIMEOUT_MS }),
  );
});
