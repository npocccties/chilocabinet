import { getAccess, tenantOf } from "@/lib/access";
import { findActiveTenantsOfStaff, Tenant } from "@/lib/tenantDb";

// 職員のテナントは DB から読むので、tenantDb を差し替える
jest.mock("@/lib/prisma", () => ({ __esModule: true, default: {} }));
jest.mock("@/lib/tenantDb", () => ({ findActiveTenantsOfStaff: jest.fn() }));

const mockFindTenants = findActiveTenantsOfStaff as jest.Mock;

const tenantA: Tenant = { tenantId: 1, tenantKey: "univ-a", tenantName: "A 大学", userlistTitle: "", status: "active" };

const OLD_ENV = process.env;

beforeEach(() => {
  jest.resetAllMocks();
  process.env = { ...OLD_ENV, system_admin_eppns: "admin1@example.org, both@example.org" };
  mockFindTenants.mockImplementation(async (eppn: string) =>
    ["staff1@example.org", "both@example.org"].includes(eppn) ? [tenantA] : [],
  );
});

afterAll(() => {
  process.env = OLD_ENV;
});

describe("getAccess", () => {
  test.each([
    ["システム管理者だけ", "admin1@example.org", true, []],
    ["職員だけ", "staff1@example.org", false, [tenantA]],
    ["両方", "both@example.org", true, [tenantA]],
    ["どちらでもない", "other@example.org", false, []],
  ])("%s", async (_label, eppn, isSystemAdmin, tenants) => {
    await expect(getAccess(eppn)).resolves.toEqual({ eppn, isSystemAdmin, tenants });
  });

  test("空の eppn は、DB を探さずに、だれでもないとする", async () => {
    await expect(getAccess("")).resolves.toEqual({ eppn: "", isSystemAdmin: false, tenants: [] });
    expect(mockFindTenants).not.toHaveBeenCalled();
  });

  test("システム管理者の判定は、大文字と小文字を区別する（eppn は大文字・小文字を区別する値のため）", async () => {
    await expect(getAccess("Admin1@example.org")).resolves.toMatchObject({ isSystemAdmin: false });
  });

  test("環境変数がなければ、システム管理者はいない", async () => {
    delete process.env.system_admin_eppns;

    await expect(getAccess("admin1@example.org")).resolves.toMatchObject({ isSystemAdmin: false });
  });
});

describe("tenantOf", () => {
  test("職員として見られるテナントなら返し、それ以外のキーは null", async () => {
    const access = await getAccess("staff1@example.org");

    expect(tenantOf(access, "univ-a")).toEqual(tenantA);
    expect(tenantOf(access, "univ-b")).toBeNull();
  });
});
