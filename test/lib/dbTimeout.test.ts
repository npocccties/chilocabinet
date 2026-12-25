import { LOCK_TIMEOUT_MS, STATEMENT_TIMEOUT_MS, isDbTimeout } from "@/lib/dbTimeout";
import { PURGE_TIMEOUT_MS } from "@/lib/tenantDb";
import { dbError } from "@/test/helpers/dbError";

jest.mock("@/lib/prisma", () => ({ __esModule: true, default: {} }));

describe("isDbTimeout", () => {
  test.each([
    ["ロックの待ちの時間切れ（SQL）", dbError("P2010", "55P03")],
    ["ロックの待ちの時間切れ（モデル）", dbError("P2039", "55P03")],
    ["問い合わせの時間切れ", dbError("P2039", "57014")],
    ["トランザクションの時間切れ", dbError("P2028")],
    ["接続の空き待ちの時間切れ", new Error("timeout exceeded when trying to connect")],
  ])("%s は true", (_label, err) => {
    expect(isDbTimeout(err)).toBe(true);
  });

  test.each([
    ["一意制約の違反", dbError("P2002", "23505")],
    ["DB につながらない", dbError("P1001")],
    ["ふつうの例外", new Error("boom")],
    ["Error でない値", "55P03"],
    ["undefined", undefined],
  ])("%s は false", (_label, err) => {
    expect(isDbTimeout(err)).toBe(false);
  });
});

test("1 つの問い合わせは、nginx の既定の 60 秒より先に止まる（ロックの待ちは、それより先に止まる）", () => {
  expect(LOCK_TIMEOUT_MS).toBeLessThan(STATEMENT_TIMEOUT_MS);
  expect(STATEMENT_TIMEOUT_MS).toBeLessThan(60_000);
  expect(STATEMENT_TIMEOUT_MS).toBeLessThan(PURGE_TIMEOUT_MS);
});
