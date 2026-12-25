import { NextApiRequest, NextApiResponse } from "next";
import { createRequest, createResponse } from "node-mocks-http";

import * as adminDb from "@/lib/adminDb";
import { DB_TIMEOUT_MESSAGE } from "@/lib/dbTimeout";
import { loggerInfo } from "@/lib/logger";
import { findActiveTenantsOfStaff } from "@/lib/tenantDb";
import tenantHandler from "@/pages/api/admin/tenants/[key]/index";
import staffHandler from "@/pages/api/admin/tenants/[key]/staff";
import statusHandler from "@/pages/api/admin/tenants/[key]/status";
import topLinksHandler from "@/pages/api/admin/tenants/[key]/top-links";
import tenantsHandler from "@/pages/api/admin/tenants/index";
import { dbError } from "@/test/helpers/dbError";
import { loginPublicKeyBase64, signLoginJwt } from "@/test/helpers/login";

jest.mock("@/lib/logger", () => ({
  loggerError: jest.fn(),
  loggerWarn: jest.fn(),
  loggerInfo: jest.fn(),
  loggerDebug: jest.fn(),
}));
jest.mock("@/lib/prisma", () => ({ __esModule: true, default: {} }));
jest.mock("@/lib/adminDb", () => ({
  ...jest.createMockFromModule<typeof import("@/lib/adminDb")>("@/lib/adminDb"),
  CONFLICT_MESSAGE: jest.requireActual("@/lib/adminDb").CONFLICT_MESSAGE,
}));
// admin1 はシステム管理者だけ、staff1 は職員だけ（システム管理者ではない）
jest.mock("@/lib/tenantDb", () => ({
  findActiveTenantsOfStaff: jest.fn(async (eppn: string) =>
    eppn === "staff1@example.org"
      ? [{ tenantId: 1, tenantKey: "univ-a", tenantName: "A 大学", userlistTitle: "", status: "active" }]
      : [],
  ),
}));

type ApiRequest = NextApiRequest & ReturnType<typeof createRequest>;
type ApiResponse = NextApiResponse & ReturnType<typeof createResponse>;

const mockDb = adminDb as jest.Mocked<typeof adminDb>;
const ADMIN = "admin1@example.org";
const JSON_HEADERS = { "content-type": "application/json" };

const OLD_ENV = process.env;

beforeEach(async () => {
  jest.clearAllMocks();
  process.env = { ...OLD_ENV, orthros_login_key_base64: await loginPublicKeyBase64(), system_admin_eppns: ADMIN };
});

afterAll(() => {
  process.env = OLD_ENV;
});

const call = async (
  handler: (req: ApiRequest, res: ApiResponse) => unknown,
  {
    key,
    method = "GET",
    eppn = ADMIN,
    body = {},
    headers = method === "GET" ? {} : JSON_HEADERS,
  }: { key?: string; method?: string; eppn?: string | null; body?: object; headers?: Record<string, string> },
) => {
  const cookies: Record<string, string> = eppn ? { session_cookie: await signLoginJwt({ eppn, displayName: "テスト 管理者" }) } : {};
  const req = createRequest<ApiRequest>({
    method: method as "GET",
    url: key ? `/api/admin/tenants/${key}` : "/api/admin/tenants",
    query: key ? { key } : {},
    cookies,
    body,
    headers,
  });
  const res = createResponse<ApiResponse>();
  await handler(req, res);
  return res;
};

describe("withSystemAdminApi（システム管理者の API の入口）", () => {
  test("ログインしていなければ 401", async () => {
    const res = await call(tenantsHandler, { eppn: null });
    expect(res.statusCode).toBe(401);
    expect(mockDb.listTenantsForAdmin).not.toHaveBeenCalled();
  });

  test("職員でも、システム管理者でなければ 403", async () => {
    const res = await call(tenantsHandler, { eppn: "staff1@example.org" });
    expect(res.statusCode).toBe(403);
    expect(res._getJSONData()).toEqual({ error: { errorMessage: "使う権限がありません" } });
    expect(mockDb.listTenantsForAdmin).not.toHaveBeenCalled();
  });

  test("想定外のメソッドは 405", async () => {
    const res = await call(tenantsHandler, { method: "DELETE" });
    expect(res.statusCode).toBe(405);
    expect(res.getHeader("Allow")).toBe("GET, POST");
  });

  test("GET 以外で、Content-Type が application/json でなければ 415（ほかのサイトのフォームから送らせない）", async () => {
    const res = await call(tenantsHandler, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: { tenant_key: "univ-c", tenant_name: "C 大学" },
    });
    expect(res.statusCode).toBe(415);
    expect(mockDb.createTenant).not.toHaveBeenCalled();
  });

  test("charset の付いた application/json は受ける", async () => {
    mockDb.createTenant.mockResolvedValue(true);
    const res = await call(tenantsHandler, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: { tenant_key: "univ-c", tenant_name: "C 大学" },
    });
    expect(res.statusCode).toBe(201);
  });

  test("例外の中身は応答に返さない", async () => {
    mockDb.listTenantsForAdmin.mockRejectedValue(new Error("connection refused: db secret"));
    const res = await call(tenantsHandler, {});
    expect(res.statusCode).toBe(500);
    expect(JSON.stringify(res._getJSONData())).not.toContain("secret");
  });

  test("DB の待ちの時間切れは、もう一度試すよう伝える 503", async () => {
    mockDb.listTenantsForAdmin.mockRejectedValue(dbError("P2039", "55P03"));
    const res = await call(tenantsHandler, {});
    expect(res.statusCode).toBe(503);
    expect(res._getJSONData()).toEqual({ error: { errorMessage: DB_TIMEOUT_MESSAGE } });
  });

  test.each([
    ["時間切れなら 503", dbError("P2039", "57014"), 503, DB_TIMEOUT_MESSAGE],
    ["ほかの失敗なら 500", new Error("connection refused: db secret"), 500, "サーバーで問題が起きました"],
  ])("権限を調べる途中で DB が失敗したときも、%s を JSON で返す", async (_label, err, status, message) => {
    jest.mocked(findActiveTenantsOfStaff).mockRejectedValueOnce(err);
    const res = await call(tenantsHandler, {});
    expect(res.statusCode).toBe(status);
    // 例外の中身（secret）は返さず、決まった文だけを返す
    expect(res._getJSONData()).toEqual({ error: { errorMessage: message } });
    expect(mockDb.listTenantsForAdmin).not.toHaveBeenCalled();
  });
});

describe("テナントの一覧と追加（/api/admin/tenants）", () => {
  test("GET で、テナントの一覧を返す", async () => {
    mockDb.listTenantsForAdmin.mockResolvedValue([{ key: "univ-a", name: "A 大学", status: "active", staffCount: 2, linkCount: 0 }]);
    const res = await call(tenantsHandler, {});
    expect(res.statusCode).toBe(200);
    expect(res._getJSONData()).toEqual({ tenants: [{ key: "univ-a", name: "A 大学", status: "active", staffCount: 2, linkCount: 0 }] });
  });

  test("POST で、前後の空白を除いてテナントを作り、誰が作ったかをログに残す", async () => {
    mockDb.createTenant.mockResolvedValue(true);
    const res = await call(tenantsHandler, {
      method: "POST",
      body: { tenant_key: " univ-c ", tenant_name: " C 大学 ", userlist_title: " 2027 年度 " },
    });
    expect(res.statusCode).toBe(201);
    expect(res._getJSONData()).toEqual({ key: "univ-c" });
    expect(mockDb.createTenant).toHaveBeenCalledWith({ key: "univ-c", name: "C 大学", userlistTitle: "2027 年度" });
    expect(loggerInfo).toHaveBeenCalledWith(`admin: create tenant key=univ-c eppn=${ADMIN}`);
  });

  test.each([
    ["形に合わないキー（大文字）", "Univ-c"],
    ["形に合わないキー（2 文字）", "ab"],
    ["形に合わないキー（先頭が数字）", "1univ"],
    ["予約した語", "admin"],
  ])("%s は 400 で、作らない", async (_label, key) => {
    const res = await call(tenantsHandler, { method: "POST", body: { tenant_key: key, tenant_name: "C 大学" } });
    expect(res.statusCode).toBe(400);
    expect(mockDb.createTenant).not.toHaveBeenCalled();
  });

  test("テナント名が空なら 400", async () => {
    const res = await call(tenantsHandler, { method: "POST", body: { tenant_key: "univ-c", tenant_name: "  " } });
    expect(res.statusCode).toBe(400);
    expect(mockDb.createTenant).not.toHaveBeenCalled();
  });

  test("テナント名が 256 文字を超えたら 400", async () => {
    const res = await call(tenantsHandler, { method: "POST", body: { tenant_key: "univ-c", tenant_name: "あ".repeat(257) } });
    expect(res.statusCode).toBe(400);
  });

  test("キーがすでにある（完全に削除したものを含む）なら 409", async () => {
    mockDb.createTenant.mockResolvedValue(false);
    const res = await call(tenantsHandler, { method: "POST", body: { tenant_key: "univ-a", tenant_name: "A 大学" } });
    expect(res.statusCode).toBe(409);
  });
});

describe("テナントの編集（/api/admin/tenants/[key]）", () => {
  const detail: adminDb.AdminTenantDetail = {
    key: "univ-a",
    name: "A 大学",
    userlistTitle: "",
    status: "active",
    staff: [{ eppn: "staff1@example.org", memo: "教務課" }],
    topLinks: [{ heading: "単位連携", links: [{ label: "キャビネット", url: "https://cabinet.example.org/" }] }],
  };
  const before = { tenant_name: "A 大学", userlist_title: "" };

  test("GET で、テナントの情報と職員を返す", async () => {
    mockDb.findTenantForAdmin.mockResolvedValue(detail);
    const res = await call(tenantHandler, { key: "univ-a" });
    expect(res.statusCode).toBe(200);
    expect(res._getJSONData()).toEqual({ tenant: detail });
  });

  test("GET で、完全に削除した・存在しないキーは 404", async () => {
    mockDb.findTenantForAdmin.mockResolvedValue(null);
    const res = await call(tenantHandler, { key: "univ-z" });
    expect(res.statusCode).toBe(404);
  });

  test("形に合わないキーは、DB を引かずに 404", async () => {
    const res = await call(tenantHandler, { key: "Bad\nKey" });
    expect(res.statusCode).toBe(404);
    expect(mockDb.findTenantForAdmin).not.toHaveBeenCalled();
  });

  test("PUT で、テナント名と学習者一覧のタイトルを変える（変える前の値も渡す）", async () => {
    mockDb.updateTenant.mockResolvedValue("ok");
    const res = await call(tenantHandler, {
      key: "univ-a",
      method: "PUT",
      body: { tenant_name: "A 大学（新）", userlist_title: "", before },
    });
    expect(res.statusCode).toBe(200);
    expect(mockDb.updateTenant).toHaveBeenCalledWith("univ-a", {
      name: "A 大学（新）",
      userlistTitle: "",
      before: { name: "A 大学", userlistTitle: "" },
    });
    expect(loggerInfo).toHaveBeenCalledWith(`admin: update tenant key=univ-a eppn=${ADMIN}`);
  });

  test("PUT で、テナント名が空なら 400", async () => {
    const res = await call(tenantHandler, { key: "univ-a", method: "PUT", body: { tenant_name: "", userlist_title: "", before } });
    expect(res.statusCode).toBe(400);
    expect(mockDb.updateTenant).not.toHaveBeenCalled();
  });

  test("PUT で、完全に削除した・存在しないキーは 404", async () => {
    mockDb.updateTenant.mockResolvedValue("not_found");
    const res = await call(tenantHandler, { key: "univ-z", method: "PUT", body: { tenant_name: "Z", userlist_title: "", before } });
    expect(res.statusCode).toBe(404);
  });

  test("PUT で、ほかの管理者が先に変えていたら 409 で、ログに残さない", async () => {
    mockDb.updateTenant.mockResolvedValue("conflict");
    const res = await call(tenantHandler, { key: "univ-a", method: "PUT", body: { tenant_name: "A", userlist_title: "", before } });
    expect(res.statusCode).toBe(409);
    expect(res._getJSONData().error.errorMessage).toBe(adminDb.CONFLICT_MESSAGE);
    expect(loggerInfo).not.toHaveBeenCalledWith(expect.stringContaining("admin: update tenant"));
  });

  test.each([
    ["学習者一覧のタイトルを送らない", { tenant_name: "A 大学", before }],
    ["学習者一覧のタイトルが文字でない", { tenant_name: "A 大学", userlist_title: 1, before }],
    ["変える前の値を送らない", { tenant_name: "A 大学", userlist_title: "" }],
    ["変える前の値が欠けている", { tenant_name: "A 大学", userlist_title: "", before: { tenant_name: "A 大学" } }],
    ["テナント名が空", { tenant_name: " ", userlist_title: "", before }],
  ])("PUT で、%s なら 400 で、変えない", async (_label, body) => {
    const res = await call(tenantHandler, { key: "univ-a", method: "PUT", body });
    expect(res.statusCode).toBe(400);
    expect(mockDb.updateTenant).not.toHaveBeenCalled();
  });

  test("DELETE で、確かめのキーが合えば完全に削除し、ログに残す", async () => {
    mockDb.purgeTenant.mockResolvedValue("purged");
    const res = await call(tenantHandler, { key: "univ-a", method: "DELETE", body: { tenant_key: "univ-a" } });
    expect(res.statusCode).toBe(200);
    expect(mockDb.purgeTenant).toHaveBeenCalledWith("univ-a");
    expect(loggerInfo).toHaveBeenCalledWith(`admin: purge tenant key=univ-a eppn=${ADMIN}`);
  });

  test("DELETE で、確かめのキーが合わなければ 400 で、消さない", async () => {
    const res = await call(tenantHandler, { key: "univ-a", method: "DELETE", body: { tenant_key: "univ-b" } });
    expect(res.statusCode).toBe(400);
    expect(mockDb.purgeTenant).not.toHaveBeenCalled();
  });

  test("DELETE で、使うテナントは 409（先に使わないにする）", async () => {
    mockDb.purgeTenant.mockResolvedValue("not_inactive");
    const res = await call(tenantHandler, { key: "univ-a", method: "DELETE", body: { tenant_key: "univ-a" } });
    expect(res.statusCode).toBe(409);
  });

  test("DELETE で、完全に削除した・存在しないキーは 404", async () => {
    mockDb.purgeTenant.mockResolvedValue("not_found");
    const res = await call(tenantHandler, { key: "univ-z", method: "DELETE", body: { tenant_key: "univ-z" } });
    expect(res.statusCode).toBe(404);
  });
});

describe("使う／使わない（/api/admin/tenants/[key]/status）", () => {
  test.each(["active", "inactive"] as const)("%s にでき、ログに残す", async (status) => {
    mockDb.setTenantStatus.mockResolvedValue(true);
    const res = await call(statusHandler, { key: "univ-a", method: "PUT", body: { status } });
    expect(res.statusCode).toBe(200);
    expect(mockDb.setTenantStatus).toHaveBeenCalledWith("univ-a", status);
    expect(loggerInfo).toHaveBeenCalledWith(`admin: set tenant status key=univ-a status=${status} eppn=${ADMIN}`);
  });

  test("deleted などほかの値は 400（完全に削除は、削除の API だけで行う）", async () => {
    const res = await call(statusHandler, { key: "univ-a", method: "PUT", body: { status: "deleted" } });
    expect(res.statusCode).toBe(400);
    expect(mockDb.setTenantStatus).not.toHaveBeenCalled();
  });

  test("完全に削除した・存在しないキーは 404", async () => {
    mockDb.setTenantStatus.mockResolvedValue(false);
    const res = await call(statusHandler, { key: "univ-z", method: "PUT", body: { status: "active" } });
    expect(res.statusCode).toBe(404);
  });
});

describe("職員（/api/admin/tenants/[key]/staff）", () => {
  test("POST で、前後の空白を除いて職員を足し、ログに残す", async () => {
    mockDb.addStaff.mockResolvedValue("ok");
    const res = await call(staffHandler, { key: "univ-a", method: "POST", body: { eppn: " new@example.org ", memo: " 教務課 " } });
    expect(res.statusCode).toBe(201);
    expect(mockDb.addStaff).toHaveBeenCalledWith("univ-a", { eppn: "new@example.org", memo: "教務課" });
    expect(loggerInfo).toHaveBeenCalledWith(`admin: add staff key=univ-a staff=new@example.org eppn=${ADMIN}`);
  });

  test.each([
    ["@ がない", "staff.example.org"],
    ["空白を含む", "new staff@example.org"],
    ["改行を含む", "new@example.org\nforged"],
    ["@ の前が空", "@example.org"],
  ])("eppn が %s なら 400", async (_label, eppn) => {
    const res = await call(staffHandler, { key: "univ-a", method: "POST", body: { eppn } });
    expect(res.statusCode).toBe(400);
    expect(mockDb.addStaff).not.toHaveBeenCalled();
  });

  test("POST で、すでに登録された eppn は 409", async () => {
    mockDb.addStaff.mockResolvedValue("duplicate");
    const res = await call(staffHandler, { key: "univ-a", method: "POST", body: { eppn: "staff1@example.org" } });
    expect(res.statusCode).toBe(409);
  });

  test("POST で、完全に削除した・存在しないテナントは 404", async () => {
    mockDb.addStaff.mockResolvedValue("not_found");
    const res = await call(staffHandler, { key: "univ-z", method: "POST", body: { eppn: "new@example.org" } });
    expect(res.statusCode).toBe(404);
  });

  test("DELETE で、職員を消し、ログに残す", async () => {
    mockDb.removeStaff.mockResolvedValue("ok");
    const res = await call(staffHandler, { key: "univ-a", method: "DELETE", body: { eppn: "staff1@example.org" } });
    expect(res.statusCode).toBe(200);
    expect(mockDb.removeStaff).toHaveBeenCalledWith("univ-a", "staff1@example.org");
    expect(loggerInfo).toHaveBeenCalledWith(`admin: remove staff key=univ-a staff="staff1@example.org" eppn=${ADMIN}`);
  });

  test("DELETE で、登録されていない eppn は 404", async () => {
    mockDb.removeStaff.mockResolvedValue("not_found");
    const res = await call(staffHandler, { key: "univ-a", method: "DELETE", body: { eppn: "none@example.org" } });
    expect(res.statusCode).toBe(404);
  });

  test("DELETE で、今の形の確かめに合わない eppn（SQL で入れたもの）も、そのままの値で消せる", async () => {
    mockDb.removeStaff.mockResolvedValue("ok");
    const res = await call(staffHandler, { key: "univ-a", method: "DELETE", body: { eppn: " old staff " } });
    expect(res.statusCode).toBe(200);
    expect(mockDb.removeStaff).toHaveBeenCalledWith("univ-a", " old staff ");
  });

  test.each([
    ["空", ""],
    ["文字でない", 1],
    ["257 文字", "a".repeat(257)],
  ])("DELETE で、eppn が%s なら 400", async (_label, eppn) => {
    const res = await call(staffHandler, { key: "univ-a", method: "DELETE", body: { eppn } });
    expect(res.statusCode).toBe(400);
    expect(mockDb.removeStaff).not.toHaveBeenCalled();
  });

  test.each([
    ["改行", "x\ny", 'staff="x\\ny"'],
    ["向きを変える記号", "staff\u202e@example.org", String.raw`staff="staff\u202e@example.org"`],
    ["行の区切り", "x\u2028y", String.raw`staff="x\u2028y"`],
    ["DEL", "x\u007fy", String.raw`staff="x\u007fy"`],
  ])("DELETE で、%sを含む eppn（SQL で入れたもの）も消せ、ログには 1 行の JSON の文字列として置き換えて出す", async (_label, eppn, logged) => {
    mockDb.removeStaff.mockResolvedValue("ok");
    const res = await call(staffHandler, { key: "univ-a", method: "DELETE", body: { eppn } });
    expect(res.statusCode).toBe(200);
    expect(mockDb.removeStaff).toHaveBeenCalledWith("univ-a", eppn);
    const line = (loggerInfo as jest.Mock).mock.calls.map(([msg]) => msg).find((msg: string) => msg.startsWith("admin: remove staff"));
    expect(line).toContain(logged);
    expect(line).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u);
  });

  test("DELETE で、NUL を含む eppn は 400 で、DB に渡さない", async () => {
    const res = await call(staffHandler, { key: "univ-a", method: "DELETE", body: { eppn: "a\u0000" } });
    expect(res.statusCode).toBe(400);
    expect(mockDb.removeStaff).not.toHaveBeenCalled();
  });
});

describe("トップの追加項目（/api/admin/tenants/[key]/top-links）", () => {
  const groups = [
    { heading: " 単位連携 ", links: [{ label: "キャビネット", url: " https://cabinet.example.org/ " }] },
    { heading: "お知らせ", links: [{ label: "学内ポータル", url: "http://portal.example.org/news?id=1" }] },
  ];
  const before = [{ heading: "単位連携", links: [] }];

  test("PUT で、前後の空白を除いた並びに置き換え、ログに残す", async () => {
    mockDb.replaceTopLinks.mockResolvedValue("ok");
    const res = await call(topLinksHandler, { key: "univ-a", method: "PUT", body: { groups, before } });
    expect(res.statusCode).toBe(200);
    expect(mockDb.replaceTopLinks).toHaveBeenCalledWith("univ-a", {
      groups: [
        { heading: "単位連携", links: [{ label: "キャビネット", url: "https://cabinet.example.org/" }] },
        { heading: "お知らせ", links: [{ label: "学内ポータル", url: "http://portal.example.org/news?id=1" }] },
      ],
      before,
    });
    expect(loggerInfo).toHaveBeenCalledWith(`admin: replace top links key=univ-a groups=2 links=2 eppn=${ADMIN}`);
  });

  test("PUT で、空の並びも受ける（全部消す）", async () => {
    mockDb.replaceTopLinks.mockResolvedValue("ok");
    const res = await call(topLinksHandler, { key: "univ-a", method: "PUT", body: { groups: [], before } });
    expect(res.statusCode).toBe(200);
  });

  test("PUT で、ほかの管理者が先に変えていたら 409 で、ログに残さない", async () => {
    mockDb.replaceTopLinks.mockResolvedValue("conflict");
    const res = await call(topLinksHandler, { key: "univ-a", method: "PUT", body: { groups, before } });
    expect(res.statusCode).toBe(409);
    expect(loggerInfo).not.toHaveBeenCalledWith(expect.stringContaining("admin: replace top links"));
  });

  test("PUT で、完全に削除した・存在しないキーは 404", async () => {
    mockDb.replaceTopLinks.mockResolvedValue("not_found");
    const res = await call(topLinksHandler, { key: "univ-z", method: "PUT", body: { groups, before } });
    expect(res.statusCode).toBe(404);
  });

  test.each([
    ["並びがない", { before }],
    ["URL が javascript:", { groups: [{ heading: "a", links: [{ label: "b", url: "javascript:alert(1)" }] }], before }],
    ["変える前の並びがない", { groups }],
  ])("PUT で、%s なら 400 で、置き換えない", async (_label, body) => {
    const res = await call(topLinksHandler, { key: "univ-a", method: "PUT", body });
    expect(res.statusCode).toBe(400);
    expect(mockDb.replaceTopLinks).not.toHaveBeenCalled();
  });

  test("形に合わないキーは、DB を引かずに 404", async () => {
    const res = await call(topLinksHandler, { key: "Bad\nKey", method: "PUT", body: { groups, before } });
    expect(res.statusCode).toBe(404);
    expect(mockDb.replaceTopLinks).not.toHaveBeenCalled();
  });

  test("職員でも、システム管理者でなければ 403", async () => {
    const res = await call(topLinksHandler, { key: "univ-a", method: "PUT", eppn: "staff1@example.org", body: { groups, before } });
    expect(res.statusCode).toBe(403);
    expect(mockDb.replaceTopLinks).not.toHaveBeenCalled();
  });

  test("JSON でない送信は 415、PUT でなければ 405", async () => {
    const form = await call(topLinksHandler, {
      key: "univ-a",
      method: "PUT",
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    expect(form.statusCode).toBe(415);
    const get = await call(topLinksHandler, { key: "univ-a" });
    expect(get.statusCode).toBe(405);
    expect(mockDb.replaceTopLinks).not.toHaveBeenCalled();
  });
});
