import { requireStaffPage } from "@/lib/auth";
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

const tenantA: Tenant = { tenantId: 1, tenantKey: "univ-a", tenantName: "A 大学", userlistTitle: "", status: "active" };

const OLD_ENV = process.env;

beforeEach(async () => {
  jest.resetAllMocks();
  process.env = {
    ...OLD_ENV,
    orthros_login_key_base64: await loginPublicKeyBase64(),
    system_admin_eppns: "admin1@example.org",
    get_session_redirect_url: "/redirect",
  };
  // staff1 だけが、テナントの職員
  mockFindTenants.mockImplementation(async (eppn: string) => (eppn === "staff1@example.org" ? [tenantA] : []));
});

afterAll(() => {
  process.env = OLD_ENV;
});

const cookieFor = async (eppn: string) => ({ session_cookie: await signLoginJwt({ eppn, displayName: "テスト 職員" }) });

describe("requireStaffPage（職員の画面の getServerSideProps）", () => {
  const contextWith = (cookies: Record<string, string>) =>
    ({ req: { cookies }, resolvedUrl: "/" }) as unknown as GetServerSidePropsContext;

  test("どれかのテナントの職員なら、表示用の名前だけを渡す（eppn は渡さない）", async () => {
    await expect(requireStaffPage(contextWith(await cookieFor("staff1@example.org")))).resolves.toEqual({
      props: { loginUser: { displayName: "テスト 職員" } },
    });
  });

  test("ログインしていなければ、ログインの戻り先へ送る", async () => {
    await expect(requireStaffPage(contextWith({}))).resolves.toEqual({
      redirect: { destination: "/redirect", permanent: false },
    });
  });

  test("どのテナントの職員でもなければ、「使う権限がない」画面へ送る（システム管理者だけの人も、テナントのデータは見られない）", async () => {
    for (const eppn of ["other@example.org", "admin1@example.org"]) {
      await expect(requireStaffPage(contextWith(await cookieFor(eppn)))).resolves.toEqual({
        redirect: { destination: "/forbidden", permanent: false },
      });
    }
  });
});
