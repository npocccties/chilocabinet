import { getAccess } from "@/lib/access";

const OLD_ENV = process.env;

beforeEach(() => {
  process.env = {
    ...OLD_ENV,
    system_admin_eppns: "admin1@example.org, both@example.org",
    staff_eppns: "staff1@example.org,both@example.org,",
  };
});

afterAll(() => {
  process.env = OLD_ENV;
});

describe("getAccess", () => {
  test.each([
    ["システム管理者だけ", "admin1@example.org", true, false],
    ["職員だけ", "staff1@example.org", false, true],
    ["両方", "both@example.org", true, true],
    ["どちらでもない", "other@example.org", false, false],
    ["空の eppn", "", false, false],
  ])("%s", async (_label, eppn, isSystemAdmin, isStaff) => {
    await expect(getAccess(eppn)).resolves.toEqual({ eppn, isSystemAdmin, isStaff });
  });

  test("大文字と小文字は区別する（eppn は大文字・小文字を区別する値のため）", async () => {
    await expect(getAccess("Staff1@example.org")).resolves.toMatchObject({ isStaff: false });
  });

  test("環境変数がなければ、だれも使えない", async () => {
    delete process.env.system_admin_eppns;
    delete process.env.staff_eppns;

    await expect(getAccess("staff1@example.org")).resolves.toMatchObject({ isSystemAdmin: false, isStaff: false });
  });
});
