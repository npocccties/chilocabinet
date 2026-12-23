import { NextApiRequest, NextApiResponse } from "next";
import { createRequest, createResponse } from "node-mocks-http";

import { withTenantApi } from "@/lib/auth";
import { DB_TIMEOUT_MESSAGE } from "@/lib/dbTimeout";
import { handleSubmissionBadge } from "@/lib/submissionBadge";
import * as tenantDb from "@/lib/tenantDb";
import exportHandler from "@/pages/api/t/[key]/v1/badges/export";
import badgesHandler from "@/pages/api/t/[key]/v1/badges/index";
import learnersHandler from "@/pages/api/t/[key]/v1/learners";
import submissionHandler from "@/pages/api/t/[key]/v1/submission_badge";
import topLinksHandler from "@/pages/api/t/[key]/v1/top-links";
import { dbError } from "@/test/helpers/dbError";
import { loginPublicKeyBase64, signLoginJwt } from "@/test/helpers/login";

jest.mock("@/lib/logger", () => ({
  loggerError: jest.fn(),
  loggerWarn: jest.fn(),
  loggerInfo: jest.fn(),
  loggerDebug: jest.fn(),
}));
// tenantDb の自動のモックを作るときに読み込まれる prisma は、DB につながない空のものにする
jest.mock("@/lib/prisma", () => ({ __esModule: true, default: {} }));
jest.mock("@/lib/tenantDb");
jest.mock("@/lib/submissionBadge", () => ({ handleSubmissionBadge: jest.fn() }));

type ApiRequest = NextApiRequest & ReturnType<typeof createRequest>;
type ApiResponse = NextApiResponse & ReturnType<typeof createResponse>;

const mockDb = tenantDb as jest.Mocked<typeof tenantDb>;
const mockHandleSubmission = handleSubmissionBadge as jest.Mock;

const tenantA: tenantDb.Tenant = { tenantId: 1, tenantKey: "univ-a", tenantName: "A 大学", userlistTitle: "", status: "active" };
const tenantB: tenantDb.Tenant = { tenantId: 2, tenantKey: "univ-b", tenantName: "B 大学", userlistTitle: "", status: "active" };

const OLD_ENV = process.env;

beforeEach(async () => {
  jest.resetAllMocks();
  process.env = { ...OLD_ENV, orthros_login_key_base64: await loginPublicKeyBase64(), system_admin_eppns: "admin1@example.org" };
  // staff1 は A だけの職員、admin1 はシステム管理者だけ
  mockDb.findActiveTenantsOfStaff.mockImplementation(async (eppn: string) => (eppn === "staff1@example.org" ? [tenantA] : []));
});

afterAll(() => {
  process.env = OLD_ENV;
});

const call = async (
  handler: (req: ApiRequest, res: ApiResponse) => unknown,
  {
    key,
    method = "GET",
    eppn,
    body = {},
    headers = {},
  }: { key: string; method?: string; eppn?: string; body?: object; headers?: Record<string, string> },
) => {
  const cookies: Record<string, string> = eppn ? { session_cookie: await signLoginJwt({ eppn, displayName: "テスト 職員" }) } : {};
  const req = createRequest<ApiRequest>({ method: method as "GET", url: `/api/t/${key}/v1/test`, query: { key }, cookies, body, headers });
  const res = createResponse<ApiResponse>();
  await handler(req, res);
  return res;
};

describe("withTenantApi（テナントの API の入口）", () => {
  const inner = jest.fn();
  const guarded = withTenantApi(["GET"], inner);

  beforeEach(() => {
    // 外側の beforeEach の resetAllMocks で中身が消えるので、ここで入れ直す
    inner.mockImplementation((_req: NextApiRequest, res: NextApiResponse, tenant: tenantDb.Tenant) =>
      res.status(200).json({ tenantKey: tenant.tenantKey }),
    );
  });

  test("そのテナントの職員なら、テナントを渡してハンドラーを呼ぶ", async () => {
    const res = await call(guarded, { key: "univ-a", eppn: "staff1@example.org" });

    expect(res.statusCode).toBe(200);
    expect(res._getJSONData()).toEqual({ tenantKey: "univ-a" });
  });

  test("ログインしていなければ 401", async () => {
    expect((await call(guarded, { key: "univ-a" })).statusCode).toBe(401);
    expect(inner).not.toHaveBeenCalled();
  });

  test("ほかのテナント・存在しないキー・職員でない人・システム管理者だけの人は、どれも同じ 403 で（テナントがあるかどうかが分からない）、ハンドラーを呼ばない", async () => {
    for (const [key, eppn] of [
      ["univ-b", "staff1@example.org"],
      ["no-such", "staff1@example.org"],
      ["univ-a", "other@example.org"],
      ["univ-a", "admin1@example.org"],
    ]) {
      const res = await call(guarded, { key, eppn });
      expect(res.statusCode).toBe(403);
      expect(res._getJSONData()).toEqual({ error: { errorMessage: "使う権限がありません" } });
    }
    expect(inner).not.toHaveBeenCalled();
  });

  test("想定外のメソッドは 405", async () => {
    const res = await call(guarded, { key: "univ-a", method: "DELETE", eppn: "staff1@example.org" });

    expect(res.statusCode).toBe(405);
    expect(res.getHeader("Allow")).toBe("GET");
    expect(inner).not.toHaveBeenCalled();
  });

  test("ハンドラーで例外が起きても、中身は応答に返さない", async () => {
    const failing = withTenantApi(["GET"], async () => {
      throw new Error("db password=secret");
    });

    const res = await call(failing, { key: "univ-a", eppn: "staff1@example.org" });

    expect(res.statusCode).toBe(500);
    expect(JSON.stringify(res._getJSONData())).not.toContain("secret");
  });

  test("DB の待ちの時間切れは、もう一度試すよう伝える 503", async () => {
    inner.mockRejectedValue(dbError("P2010", "55P03"));

    const res = await call(guarded, { key: "univ-a", eppn: "staff1@example.org" });

    expect(res.statusCode).toBe(503);
    expect(res._getJSONData()).toEqual({ error: { errorMessage: DB_TIMEOUT_MESSAGE } });
  });

  test.each([
    ["時間切れなら 503", dbError("P2039", "57014"), 503, DB_TIMEOUT_MESSAGE],
    ["ほかの失敗なら 500", new Error("db password=secret"), 500, "サーバーで問題が起きました"],
  ])("権限を調べる途中で DB が失敗したときも、%s を JSON で返し、ハンドラーを呼ばない", async (_label, err, status, message) => {
    mockDb.findActiveTenantsOfStaff.mockRejectedValue(err);

    const res = await call(guarded, { key: "univ-a", eppn: "staff1@example.org" });

    expect(res.statusCode).toBe(status);
    // 例外の中身（secret）は返さず、決まった文だけを返す
    expect(res._getJSONData()).toEqual({ error: { errorMessage: message } });
    expect(inner).not.toHaveBeenCalled();
  });
});

describe("学習者の設定の API", () => {
  test("置き換えは、URL のテナントの学習者だけ", async () => {
    mockDb.replaceLearners.mockResolvedValue(true);
    const res = await call(learnersHandler, {
      key: "univ-a",
      method: "PUT",
      eppn: "staff1@example.org",
      body: { upload: [{ id: "learner1@example.org", name: "テスト 学習者" }] },
    });

    expect(res.statusCode).toBe(200);
    expect(mockDb.replaceLearners).toHaveBeenCalledWith(1, [{ userID: "learner1@example.org", userName: "テスト 学習者" }]);
  });

  test("置き換えの時点でテナントが使えなくなっていたら（使わない・完全に削除）、入口で断るときと同じ 403", async () => {
    mockDb.replaceLearners.mockResolvedValue(false);
    const res = await call(learnersHandler, {
      key: "univ-a",
      method: "PUT",
      eppn: "staff1@example.org",
      body: { upload: [{ id: "learner1@example.org", name: "テスト 学習者" }] },
    });

    expect(res.statusCode).toBe(403);
    expect(res._getJSONData()).toEqual({ error: { errorMessage: "使う権限がありません" } });
  });

  test.each([
    ["空の配列", []],
    ["ID がない", [{ id: "", name: "テスト 学習者" }]],
    ["氏名がない", [{ id: "learner1@example.org", name: "" }]],
    ["ID の重なり", [{ id: "a", name: "x" }, { id: "a", name: "y" }]],
    ["ID が長すぎる", [{ id: "x".repeat(255), name: "y" }]],
  ])("%s は 400 で、置き換えない", async (_label, upload) => {
    const res = await call(learnersHandler, { key: "univ-a", method: "PUT", eppn: "staff1@example.org", body: { upload } });

    expect(res.statusCode).toBe(400);
    expect(mockDb.replaceLearners).not.toHaveBeenCalled();
  });
});

describe("全部消す API", () => {
  test("本文のテナントのキーが合えば、URL のテナントのデータだけを消す", async () => {
    const res = await call(badgesHandler, { key: "univ-a", method: "DELETE", eppn: "staff1@example.org", body: { tenant_key: "univ-a" } });

    expect(res.statusCode).toBe(200);
    expect(mockDb.clearTenantData).toHaveBeenCalledWith(1);
  });

  test("本文のテナントのキーが合わなければ 400 で、消さない", async () => {
    const res = await call(badgesHandler, { key: "univ-a", method: "DELETE", eppn: "staff1@example.org", body: { tenant_key: "univ-b" } });

    expect(res.statusCode).toBe(400);
    expect(mockDb.clearTenantData).not.toHaveBeenCalled();
  });
});

describe("提出の受け口（ログインは要らない）", () => {
  test("使うテナントなら、そのテナントで提出を処理する", async () => {
    mockDb.findTenantByKey.mockResolvedValue(tenantA);
    mockHandleSubmission.mockImplementation((_req, res) => res.status(200).json({ reason_code: 0 }));

    const res = await call(submissionHandler, { key: "univ-a", method: "POST" });

    expect(res.statusCode).toBe(200);
    expect(mockHandleSubmission).toHaveBeenCalledWith(expect.anything(), expect.anything(), tenantA);
  });

  test.each([
    ["使わないテナント", { ...tenantB, status: "inactive" as const }],
    ["削除したテナント", { ...tenantB, status: "deleted" as const }],
    ["存在しないキー", null],
  ])("%s への提出は、同じ応答（400・理由コード 100）で断る", async (_label, tenant) => {
    mockDb.findTenantByKey.mockResolvedValue(tenant);

    const res = await call(submissionHandler, { key: "univ-b", method: "POST" });

    expect(res.statusCode).toBe(400);
    expect(res._getJSONData()).toEqual({ reason_code: 100, reason_msg: "Error, submission is not accepted." });
    expect(mockHandleSubmission).not.toHaveBeenCalled();
  });

  test.each([["大文字を含む", "Univ-A"], ["短すぎる", "ab"], ["記号を含む", "univ_a"], ["長すぎる", "a".repeat(33)]])(
    "キーの形に合わない（%s）ものは、DB を引かずに同じ応答で断る",
    async (_label, key) => {
      const res = await call(submissionHandler, { key, method: "POST" });

      expect(res.statusCode).toBe(400);
      expect(res._getJSONData()).toEqual({ reason_code: 100, reason_msg: "Error, submission is not accepted." });
      expect(mockDb.findTenantByKey).not.toHaveBeenCalled();
      expect(mockHandleSubmission).not.toHaveBeenCalled();
    },
  );

  test("POST 以外は 405", async () => {
    const res = await call(submissionHandler, { key: "univ-a", method: "GET" });

    expect(res.statusCode).toBe(405);
    expect(mockDb.findTenantByKey).not.toHaveBeenCalled();
  });
});

describe("CSV の書き出しの API", () => {
  const JSON_HEADERS = { "content-type": "application/json" };

  test("JSON で送られたら、URL のテナントの中でバッジを引いて書き出す", async () => {
    mockDb.findBadgeClassIdsByKeys.mockResolvedValue(new Map([["key-a", "https://lms.example.org/a"]]));
    mockDb.exportBadgeSubmitters.mockResolvedValue([]);

    const res = await call(exportHandler, {
      key: "univ-a",
      method: "POST",
      eppn: "staff1@example.org",
      headers: JSON_HEADERS,
      body: { badge_keys: ["key-a"] },
    });

    expect(res.statusCode).toBe(200);
    expect(mockDb.findBadgeClassIdsByKeys).toHaveBeenCalledWith(1, ["key-a"]);
    expect(mockDb.exportBadgeSubmitters).toHaveBeenCalledWith(1, ["https://lms.example.org/a"]);
  });

  test("JSON 以外（ほかのサイトのフォームなど）で送られたら 415 で、日時を付けない", async () => {
    const res = await call(exportHandler, {
      key: "univ-a",
      method: "POST",
      eppn: "staff1@example.org",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: { badge_keys: ["key-a"] },
    });

    expect(res.statusCode).toBe(415);
    expect(mockDb.exportBadgeSubmitters).not.toHaveBeenCalled();
  });

  test.each([
    ["文字コード付きの JSON", "application/json; charset=utf-8", 200],
    ["JSON に似た別の形", "application/jsonx", 415],
  ])("%s（%s）は %i", async (_label, contentType, status) => {
    mockDb.findBadgeClassIdsByKeys.mockResolvedValue(new Map([["key-a", "https://lms.example.org/a"]]));
    mockDb.exportBadgeSubmitters.mockResolvedValue([]);

    const res = await call(exportHandler, {
      key: "univ-a",
      method: "POST",
      eppn: "staff1@example.org",
      headers: { "content-type": contentType },
      body: { badge_keys: ["key-a"] },
    });

    expect(res.statusCode).toBe(status);
  });

  test("テナントの中にないバッジが含まれていたら 404 で、日時を付けない", async () => {
    mockDb.findBadgeClassIdsByKeys.mockResolvedValue(new Map([["key-a", "https://lms.example.org/a"]]));

    const res = await call(exportHandler, {
      key: "univ-a",
      method: "POST",
      eppn: "staff1@example.org",
      headers: JSON_HEADERS,
      body: { badge_keys: ["key-a", "key-x"] },
    });

    expect(res.statusCode).toBe(404);
    expect(mockDb.exportBadgeSubmitters).not.toHaveBeenCalled();
  });
});

describe("トップの追加項目（/api/t/[key]/v1/top-links）", () => {
  const groups = [{ heading: "見出し", links: [{ label: "リンク", url: "https://links.example.org/" }] }];

  beforeEach(() => {
    mockDb.listTopLinks.mockResolvedValue(groups);
  });

  test("そのテナントの職員に、URL のテナントの追加項目を返す", async () => {
    const res = await call(topLinksHandler, { key: "univ-a", eppn: "staff1@example.org" });

    expect(res.statusCode).toBe(200);
    expect(res._getJSONData()).toEqual({ groups });
    expect(mockDb.listTopLinks).toHaveBeenCalledWith(tenantA.tenantId);
  });

  test.each([
    ["ほかのテナントの職員", "univ-b", "staff1@example.org", 403],
    ["職員でないシステム管理者", "univ-a", "admin1@example.org", 403],
    ["ログインしていない人", "univ-a", undefined, 401],
  ])("%sには返さない", async (_label, key, eppn, status) => {
    const res = await call(topLinksHandler, { key, eppn });

    expect(res.statusCode).toBe(status);
    expect(mockDb.listTopLinks).not.toHaveBeenCalled();
  });

  test("書き込みは受けない（設定はシステム管理者の API だけ）", async () => {
    const res = await call(topLinksHandler, { key: "univ-a", method: "PUT", eppn: "staff1@example.org", body: { groups: [] } });

    expect(res.statusCode).toBe(405);
  });
});
