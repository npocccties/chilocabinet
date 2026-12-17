import { NextApiRequest, NextApiResponse } from "next";
import { createRequest, createResponse } from "node-mocks-http";

import prisma from "@/lib/prisma";
import handler from "@/pages/api/v1/badgelist/index";
import { loginPublicKeyBase64, signLoginJwt } from "@/test/helpers/login";

type ApiRequest = NextApiRequest & ReturnType<typeof createRequest>;
type ApiResponse = NextApiResponse & ReturnType<typeof createResponse>;

jest.mock("@/lib/logger", () => ({
  loggerError: jest.fn(),
  loggerWarn: jest.fn(),
  loggerInfo: jest.fn(),
  loggerDebug: jest.fn(),
}));
jest.mock("@/lib/prisma", () => ({
  __esModule: true,
  default: { submittedBadges: { groupBy: jest.fn(), findMany: jest.fn() } },
}));

const mockPrisma = prisma as unknown as { submittedBadges: { groupBy: jest.Mock; findMany: jest.Mock } };

// Moodle 4.5 の criteria.id（提出 API がバッジクラス ID として保存する値）
const BADGE_CLASS_ID = "https://lms45.example.org/badges/badgeclass.php?id=2";

// この API は職員だけが呼べるので、職員としてログインした cookie を付けて呼ぶ
const STAFF_EPPN = "staff1@example.org";
const OLD_ENV = process.env;

const callApi = async () => {
  const cookies = { session_cookie: await signLoginJwt({ eppn: STAFF_EPPN, displayName: "テスト 職員" }) };
  const req = createRequest<ApiRequest>({ method: "POST", body: {}, cookies });
  const res = createResponse<ApiResponse>();
  await handler(req, res);
  return res;
};

describe("POST /api/v1/badgelist", () => {
  beforeEach(async () => {
    jest.resetAllMocks();
    process.env = { ...OLD_ENV, orthros_login_key_base64: await loginPublicKeyBase64(), staff_eppns: STAFF_EPPN };
  });

  afterAll(() => {
    process.env = OLD_ENV;
  });

  test("バッジクラス ID ごとの提出数と、学習者として登録された人数を返す", async () => {
    mockPrisma.submittedBadges.groupBy.mockResolvedValue([
      {
        badgeClassId: BADGE_CLASS_ID,
        badgeName: "テストコース (v1.0)",
        badgeIssuerName: "テスト用の発行者",
        _count: { _all: 3, userID: 3 },
      },
    ]);
    mockPrisma.submittedBadges.findMany.mockResolvedValue([{ userID: "user-0001" }, { userID: "user-0002" }]);

    const res = await callApi();

    expect(res.statusCode).toBe(200);
    expect(res._getJSONData()).toEqual({
      list: [
        {
          badgeClassId: BADGE_CLASS_ID,
          badgeName: "テストコース (v1.0)",
          badgeIssuerName: "テスト用の発行者",
          _count: { _all: 3, userID: 2 },
        },
      ],
      msg: null,
    });
    expect(mockPrisma.submittedBadges.groupBy).toHaveBeenCalledWith({
      by: ["badgeClassId", "badgeName", "badgeIssuerName"],
      _count: { _all: true, userID: true },
      orderBy: [{ badgeIssuerName: "asc" }, { badgeName: "asc" }, { badgeClassId: "asc" }],
    });
    expect(mockPrisma.submittedBadges.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { badgeClassId: BADGE_CLASS_ID, userIDInfo: { userID: { not: "" } } },
        distinct: ["userID"],
      }),
    );
  });

  test("DB の読み出しに失敗したら 500", async () => {
    mockPrisma.submittedBadges.groupBy.mockRejectedValue(new Error("db down"));

    const res = await callApi();

    expect(res.statusCode).toBe(500);
    expect(res._getJSONData()).toEqual({ list: null, msg: "DB access error." });
  });
});
