import { requireTenantPage, selectTenantPage } from "@/lib/auth";
import { findActiveTenantsOfStaff, Tenant } from "@/lib/tenantDb";
import { loginPublicKeyBase64, signLoginJwt } from "@/test/helpers/login";

import type { GetServerSidePropsContext } from "next";

// API の入口（テナントごと）は test/api/tenantApi.test.ts で確かめる。ここでは画面の入口を確かめる
jest.mock("@/lib/logger", () => ({
  loggerError: jest.fn(),
  loggerWarn: jest.fn(),
  loggerInfo: jest.fn(),
  loggerDebug: jest.fn(),
}));
jest.mock("@/lib/prisma", () => ({ __esModule: true, default: {} }));
jest.mock("@/lib/tenantDb", () => ({ findActiveTenantsOfStaff: jest.fn() }));

const mockFindTenants = findActiveTenantsOfStaff as jest.Mock;

const tenantA: Tenant = { tenantId: 1, tenantKey: "univ-a", tenantName: "A 大学", userlistTitle: "2027 年度", status: "active" };
const tenantB: Tenant = { tenantId: 2, tenantKey: "univ-b", tenantName: "B 大学", userlistTitle: "", status: "active" };

// 使う状態のテナントの職員の登録（findActiveTenantsOfStaff は、使う状態のテナントだけを返す）
const STAFF: Record<string, Tenant[]> = {
  "staff1@example.org": [tenantA],
  "both@example.org": [tenantA, tenantB],
};

const OLD_ENV = process.env;

beforeEach(async () => {
  jest.resetAllMocks();
  process.env = {
    ...OLD_ENV,
    orthros_login_key_base64: await loginPublicKeyBase64(),
    system_admin_eppns: "admin1@example.org",
    get_session_redirect_url: "/redirect",
  };
  mockFindTenants.mockImplementation(async (eppn: string) => STAFF[eppn] ?? []);
});

afterAll(() => {
  process.env = OLD_ENV;
});

const cookieFor = async (eppn: string) => ({ session_cookie: await signLoginJwt({ eppn, displayName: "テスト 職員" }) });

const contextWith = (cookies: Record<string, string>, params: Record<string, string> = {}, resolvedUrl = "/") =>
  ({ req: { cookies }, params, resolvedUrl }) as unknown as GetServerSidePropsContext;

describe("requireTenantPage（テナントの画面の getServerSideProps）", () => {
  test("URL のテナントの職員なら、表示用の名前とテナントの表示用の情報だけを渡す（eppn と tenantId は渡さない）", async () => {
    await expect(
      requireTenantPage(contextWith(await cookieFor("staff1@example.org"), { key: "univ-a" }, "/t/univ-a")),
    ).resolves.toEqual({
      props: {
        loginUser: { displayName: "テスト 職員" },
        tenant: { key: "univ-a", name: "A 大学", userlistTitle: "2027 年度" },
        tenantCount: 1,
      },
    });
  });

  test("複数のテナントの職員なら、テナントの数を渡す（上部のバーの「テナントを切り替える」に使う）", async () => {
    const result = await requireTenantPage(contextWith(await cookieFor("both@example.org"), { key: "univ-b" }));
    expect(result).toMatchObject({ props: { tenant: { key: "univ-b" }, tenantCount: 2 } });
  });

  test("ログインしていなければ、ログインの戻り先へ送る", async () => {
    await expect(requireTenantPage(contextWith({}, { key: "univ-a" }))).resolves.toEqual({
      redirect: { destination: "/redirect", permanent: false },
    });
  });

  test("ほかのテナント・存在しないキー・どのテナントの職員でもない人・システム管理者だけの人は、どれも「使う権限がない」画面へ送る", async () => {
    for (const [eppn, key] of [
      ["staff1@example.org", "univ-b"],
      ["staff1@example.org", "no-such"],
      ["other@example.org", "univ-a"],
      ["admin1@example.org", "univ-a"],
    ]) {
      await expect(requireTenantPage(contextWith(await cookieFor(eppn), { key }))).resolves.toEqual({
        redirect: { destination: "/forbidden", permanent: false },
      });
    }
  });
});

describe("selectTenantPage（テナントを選ぶ画面の getServerSideProps）", () => {
  test("テナントが 1 つなら、そのテナントのトップへ送る", async () => {
    await expect(selectTenantPage(contextWith(await cookieFor("staff1@example.org")))).resolves.toEqual({
      redirect: { destination: "/t/univ-a", permanent: false },
    });
  });

  test("テナントが 2 つ以上なら、選ぶ画面に、キーと名前だけを渡す", async () => {
    await expect(selectTenantPage(contextWith(await cookieFor("both@example.org")))).resolves.toEqual({
      props: {
        loginUser: { displayName: "テスト 職員" },
        tenants: [
          { key: "univ-a", name: "A 大学" },
          { key: "univ-b", name: "B 大学" },
        ],
      },
    });
  });

  test("テナントがなく、システム管理者なら、システム管理者の画面へ送る", async () => {
    await expect(selectTenantPage(contextWith(await cookieFor("admin1@example.org")))).resolves.toEqual({
      redirect: { destination: "/admin", permanent: false },
    });
  });

  test("テナントがなく、システム管理者でもなければ、「使う権限がない」画面へ送る", async () => {
    await expect(selectTenantPage(contextWith(await cookieFor("other@example.org")))).resolves.toEqual({
      redirect: { destination: "/forbidden", permanent: false },
    });
  });

  test("ログインしていなければ、ログインの戻り先へ送る", async () => {
    await expect(selectTenantPage(contextWith({}))).resolves.toEqual({
      redirect: { destination: "/redirect", permanent: false },
    });
  });
});
