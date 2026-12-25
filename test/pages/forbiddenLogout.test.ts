import { getServerSideProps as forbiddenProps } from "@/pages/forbidden";
import { getServerSideProps as logoutProps } from "@/pages/logout";
import { loginPublicKeyBase64, signLoginJwt } from "@/test/helpers/login";

import type { GetServerSidePropsContext } from "next";

// 画面の部品が読み込む prisma は、DB につながない空のものにする（この画面は DB を使わない）
jest.mock("@/lib/prisma", () => ({ __esModule: true, default: {} }));
jest.mock("@/lib/logger", () => ({
  loggerError: jest.fn(),
  loggerWarn: jest.fn(),
  loggerInfo: jest.fn(),
  loggerDebug: jest.fn(),
}));

const OLD_ENV = process.env;

beforeEach(async () => {
  process.env = {
    ...OLD_ENV,
    orthros_login_key_base64: await loginPublicKeyBase64(),
    get_session_redirect_url: "/redirect",
    logout_redirect_url: "https://portal.example.org/",
  };
});

afterAll(() => {
  process.env = OLD_ENV;
});

const contextWith = (cookies: Record<string, string>) => {
  const setHeader = jest.fn();
  return { context: { req: { cookies }, res: { setHeader }, resolvedUrl: "/" } as unknown as GetServerSidePropsContext, setHeader };
};

describe("「使う権限がない」画面", () => {
  test("ログインしていれば、職員でなくても開ける", async () => {
    const { context } = contextWith({ session_cookie: await signLoginJwt({ eppn: "other@example.org" }) });

    await expect(forbiddenProps(context)).resolves.toEqual({ props: {} });
  });

  test("ログインしていなければ、ログインの戻り先へ送る", async () => {
    const { context } = contextWith({});

    await expect(forbiddenProps(context)).resolves.toEqual({ redirect: { destination: "/redirect", permanent: false } });
  });
});

describe("ログアウト", () => {
  test("session_cookie を消して、logout_redirect_url へ送る", async () => {
    const { context, setHeader } = contextWith({ session_cookie: "anything" });

    await expect(logoutProps(context)).resolves.toEqual({
      redirect: { destination: "https://portal.example.org/", permanent: false },
    });
    expect(setHeader).toHaveBeenCalledWith("Set-Cookie", "session_cookie=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT");
  });
});
