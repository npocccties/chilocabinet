import { NextRequest } from "next/server";

import { proxy } from "@/proxy";
import { loginPublicKeyBase64, signLoginJwt } from "@/test/helpers/login";

jest.mock("@/lib/logger", () => ({
  loggerError: jest.fn(),
  loggerWarn: jest.fn(),
  loggerInfo: jest.fn(),
  loggerDebug: jest.fn(),
}));

const OLD_ENV = process.env;

beforeEach(async () => {
  process.env = { ...OLD_ENV, orthros_login_key_base64: await loginPublicKeyBase64(), get_session_redirect_url: "/redirect" };
});

afterAll(() => {
  process.env = OLD_ENV;
});

const request = (path: string, cookie?: string) =>
  new NextRequest(`https://cabinet.example.org${path}`, { headers: cookie ? { cookie: `session_cookie=${cookie}` } : {} });

describe("proxy（ログインしているかの確認）", () => {
  test("正しい JWT があれば、そのまま通す", async () => {
    const token = await signLoginJwt({ eppn: "staff1@example.org" });

    const res = await proxy(request("/", token));

    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  test("画面は、ログインしていなければログインの戻り先へ送る", async () => {
    const res = await proxy(request("/"));

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://cabinet.example.org/redirect");
  });

  test("API は、ログインしていなければ 401", async () => {
    const res = await proxy(request("/api/v1/badgelist", "broken"));

    expect(res.status).toBe(401);
  });

  test("テナントの提出の受け口とログアウトは、ログインしていなくても通す", async () => {
    for (const path of ["/t/univ-a/api/v1/submission_badge", "/logout"]) {
      const res = await proxy(request(path));
      expect(res.headers.get("x-middleware-next")).toBe("1");
    }
  });

  test("テナントのほかの API は、ログインしていなければ 401（画面のように送り直さない）", async () => {
    for (const path of ["/t/univ-a/api/v1/learners", "/api/t/univ-a/v1/learners"]) {
      expect((await proxy(request(path))).status).toBe(401);
    }
  });

  test("テナントのない前の提出の受け口、振り分け先を直接呼ぶ形、似た URL は通さない", async () => {
    for (const path of [
      "/api/v1/submission_badge",
      "/api/t/univ-a/v1/submission_badge",
      "/t/univ-a/api/v1/submission_badge/extra",
      "/t/univ-a/submission_badge",
    ]) {
      const res = await proxy(request(path));
      expect(res.headers.get("x-middleware-next")).toBeNull();
    }
  });
});
