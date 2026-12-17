import { NextApiRequest, NextApiResponse } from "next";
import { createRequest, createResponse } from "node-mocks-http";

import { requireStaffPage, withStaffApi } from "@/lib/auth";
import prisma from "@/lib/prisma";
import badgeUserListHandler from "@/pages/api/v1/badge_userlist/index";
import badgeListHandler from "@/pages/api/v1/badgelist/index";
import clearDbHandler from "@/pages/api/v1/cleardb/index";
import userListHandler from "@/pages/api/v1/userlist/index";
import { loginPublicKeyBase64, signLoginJwt } from "@/test/helpers/login";

import type { GetServerSidePropsContext } from "next";

jest.mock("@/lib/logger", () => ({
  loggerError: jest.fn(),
  loggerWarn: jest.fn(),
  loggerInfo: jest.fn(),
  loggerDebug: jest.fn(),
}));
jest.mock("@/lib/prisma", () => ({
  __esModule: true,
  default: {
    users: { findMany: jest.fn(), deleteMany: jest.fn(), createMany: jest.fn() },
    submittedBadges: { findMany: jest.fn(), groupBy: jest.fn(), deleteMany: jest.fn(), updateMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

type ApiRequest = NextApiRequest & ReturnType<typeof createRequest>;
type ApiResponse = NextApiResponse & ReturnType<typeof createResponse>;

const mockPrisma = prisma as unknown as {
  users: Record<string, jest.Mock>;
  submittedBadges: Record<string, jest.Mock>;
  $transaction: jest.Mock;
};

const OLD_ENV = process.env;

beforeEach(async () => {
  jest.clearAllMocks();
  process.env = {
    ...OLD_ENV,
    orthros_login_key_base64: await loginPublicKeyBase64(),
    system_admin_eppns: "admin1@example.org",
    staff_eppns: "staff1@example.org",
    get_session_redirect_url: "/redirect",
  };
});

afterAll(() => {
  process.env = OLD_ENV;
});

const cookieFor = async (eppn: string) => ({ session_cookie: await signLoginJwt({ eppn, displayName: "テスト 職員" }) });

const callApi = async (handler: (req: ApiRequest, res: ApiResponse) => unknown, cookies: Record<string, string> = {}) => {
  const req = createRequest<ApiRequest>({ method: "POST", url: "/api/v1/test", cookies, body: {} });
  const res = createResponse<ApiResponse>();
  await handler(req, res);
  return res;
};

describe("withStaffApi（職員の画面の API の入口）", () => {
  const inner = jest.fn((_req: NextApiRequest, res: NextApiResponse) => res.status(200).json({ ok: true }));
  const guarded = withStaffApi(inner);

  test("職員なら、ハンドラーを呼ぶ", async () => {
    const res = await callApi(guarded, await cookieFor("staff1@example.org"));

    expect(res.statusCode).toBe(200);
    expect(inner).toHaveBeenCalledTimes(1);
  });

  test("ログインしていなければ 401 で、ハンドラーを呼ばない", async () => {
    const res = await callApi(guarded);

    expect(res.statusCode).toBe(401);
    expect(inner).not.toHaveBeenCalled();
  });

  test("職員でなければ 403 で、ハンドラーを呼ばない（システム管理者だけの人も、テナントのデータは見られない）", async () => {
    for (const eppn of ["other@example.org", "admin1@example.org"]) {
      const res = await callApi(guarded, await cookieFor(eppn));
      expect(res.statusCode).toBe(403);
    }
    expect(inner).not.toHaveBeenCalled();
  });
});

describe("職員の画面の API は、ログインと職員の確認を通らないと DB に触れない", () => {
  test.each([
    ["学習者の一覧・登録", userListHandler],
    ["提出されたバッジの一覧", badgeListHandler],
    ["バッジごとの提出者・CSV", badgeUserListHandler],
    ["全部消す", clearDbHandler],
  ])("%s：未ログインは 401、職員でなければ 403", async (_label, handler) => {
    expect((await callApi(handler)).statusCode).toBe(401);
    expect((await callApi(handler, await cookieFor("other@example.org"))).statusCode).toBe(403);

    for (const model of [mockPrisma.users, mockPrisma.submittedBadges]) {
      for (const fn of Object.values(model)) expect(fn).not.toHaveBeenCalled();
    }
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });
});

describe("requireStaffPage（職員の画面の getServerSideProps）", () => {
  const contextWith = (cookies: Record<string, string>) =>
    ({ req: { cookies }, resolvedUrl: "/" }) as unknown as GetServerSidePropsContext;

  test("職員なら、表示用の名前だけを渡す（eppn は渡さない）", async () => {
    await expect(requireStaffPage(contextWith(await cookieFor("staff1@example.org")))).resolves.toEqual({
      props: { loginUser: { displayName: "テスト 職員" } },
    });
  });

  test("ログインしていなければ、ログインの戻り先へ送る", async () => {
    await expect(requireStaffPage(contextWith({}))).resolves.toEqual({
      redirect: { destination: "/redirect", permanent: false },
    });
  });

  test("職員でなければ、「使う権限がない」画面へ送る", async () => {
    await expect(requireStaffPage(contextWith(await cookieFor("other@example.org")))).resolves.toEqual({
      redirect: { destination: "/forbidden", permanent: false },
    });
  });
});
