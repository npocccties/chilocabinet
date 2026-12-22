import { checkStaffFields, isEppn } from "@/lib/adminInput";
import { isNewTenantKey, isTenantKey, RESERVED_TENANT_KEYS } from "@/lib/tenantKey";

describe("isEppn（職員の eppn の形）", () => {
  test("「ID@スコープ」の形を通す", () => {
    expect(isEppn("staff1@example.org")).toBe(true);
  });

  test("256 文字ちょうどまで通し、257 文字は通さない", () => {
    const at256 = `${"a".repeat(256 - "@example.org".length)}@example.org`;
    expect(at256).toHaveLength(256);
    expect(isEppn(at256)).toBe(true);
    expect(isEppn(`a${at256}`)).toBe(false);
  });

  test.each([
    ["NUL", "staff\u0000@example.org"],
    ["ESC", "staff\u001b[31m@example.org"],
    ["タブ", "staff\t@example.org"],
    ["改行", "staff@example.org\nforged"],
    ["@ が 2 つ", "a@b@example.org"],
    ["@ の後ろが空", "staff@"],
  ])("%s を含むものは通さない", (_label, value) => {
    expect(isEppn(value)).toBe(false);
  });

  test("checkStaffFields も、制御文字を含む eppn を断る", () => {
    expect(checkStaffFields({ eppn: "staff\u0000@example.org" })).toHaveProperty("message");
  });
});

describe("isNewTenantKey（新しいテナントのキー）", () => {
  test("形に合い、予約していないキーを通す", () => {
    expect(isNewTenantKey("univ-a")).toBe(true);
  });

  test.each(RESERVED_TENANT_KEYS.filter((key) => isTenantKey(key)))("予約した語 %s は通さない", (key) => {
    expect(isNewTenantKey(key)).toBe(false);
  });

  test("形に合わないキーは通さない", () => {
    expect(isNewTenantKey("ab")).toBe(false);
    expect(isNewTenantKey("Univ-a")).toBe(false);
  });
});
