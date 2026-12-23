import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

import { LOCK_TIMEOUT_MS, STATEMENT_TIMEOUT_MS, TRANSACTION_TIMEOUT_MS } from "@/lib/dbTimeout";

jest.mock("@prisma/adapter-pg", () => ({ PrismaPg: jest.fn() }));
jest.mock("@prisma/client", () => ({ PrismaClient: jest.fn() }));

const OLD_ENV = process.env;

afterAll(() => {
  process.env = OLD_ENV;
});

test("DB への接続に、ロックの待ちと問い合わせの時間の上限を付け、トランザクションの既定の上限を延ばす", async () => {
  process.env = { ...OLD_ENV, DATABASE_URL: "postgresql://user@db.example.org/test" };

  await import("@/lib/prisma");

  expect(PrismaPg).toHaveBeenCalledWith(
    expect.objectContaining({ lock_timeout: LOCK_TIMEOUT_MS, statement_timeout: STATEMENT_TIMEOUT_MS }),
  );
  expect(PrismaClient).toHaveBeenCalledWith(
    expect.objectContaining({ transactionOptions: { timeout: TRANSACTION_TIMEOUT_MS } }),
  );
});
