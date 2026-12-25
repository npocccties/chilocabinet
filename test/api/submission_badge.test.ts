import axios from "axios";
import { verifyCredential } from "did-jwt-vc";
import { Resolver } from "did-resolver";
import { NextApiRequest, NextApiResponse } from "next";
import { createRequest, createResponse } from "node-mocks-http";
import { getResolver } from "web-did-resolver";

import { requestVerifier } from "@/lib/openBadgeVerifier";
import prisma from "@/lib/prisma";
import handler from "@/pages/api/t/[key]/v1/submission_badge";
import assertion45 from "@/test/fixtures/moodle45/assertion.json";
import assertionNew53 from "@/test/fixtures/moodle53/assertion_new.json";
import assertionUpgraded53 from "@/test/fixtures/moodle53/assertion_upgraded.json";
import badge45 from "@/test/fixtures/moodle45/badge.json";
import issuer45 from "@/test/fixtures/moodle45/issuer.json";
import { bakeOpenBadgePng, buildVcJwt } from "@/test/helpers/vc";

type ApiRequest = NextApiRequest & ReturnType<typeof createRequest>;
type ApiResponse = NextApiResponse & ReturnType<typeof createResponse>;

jest.mock("@/lib/logger", () => ({
  loggerError: jest.fn(),
  loggerWarn: jest.fn(),
  loggerInfo: jest.fn(),
  loggerDebug: jest.fn(),
}));
jest.mock("@/configs/retry", () => {
  const config = { count: 1, time: 0 };
  return { badgeDataRetryConfig: config, openbadgeVerifyRetryConfig: config, resolveDIDRetryConfig: config };
});
jest.mock("@/lib/prisma", () => ({
  __esModule: true,
  default: {
    tenants: { findUnique: jest.fn() },
    users: { findUnique: jest.fn() },
    submittedBadges: { deleteMany: jest.fn(), create: jest.fn() },
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
  },
}));
jest.mock("did-jwt-vc", () => ({ verifyCredential: jest.fn() }));
jest.mock("did-resolver", () => ({ Resolver: jest.fn() }));
jest.mock("web-did-resolver", () => ({ getResolver: jest.fn() }));
jest.mock("@/lib/openBadgeVerifier", () => ({ requestVerifier: jest.fn() }));
jest.mock("axios");

const mockPrisma = prisma as unknown as {
  tenants: { findUnique: jest.Mock };
  users: { findUnique: jest.Mock };
  submittedBadges: { deleteMany: jest.Mock; create: jest.Mock };
  $transaction: jest.Mock;
  $queryRaw: jest.Mock;
};

// 提出の保存はトランザクションの中で行う。渡された関数を、差し替えた prisma で実行する
const runTransaction = async (fn: (tx: typeof mockPrisma) => unknown) => fn(mockPrisma);
const mockVerifyCredential = verifyCredential as jest.Mock;
const mockResolver = Resolver as unknown as jest.Mock;
const mockGetResolver = getResolver as jest.Mock;
const mockRequestVerifier = requestVerifier as jest.MockedFunction<typeof requestVerifier>;
const mockAxiosGet = axios.get as jest.Mock;

// フィクスチャの recipient.identity は、このメールアドレスとソルトから作ってある
const LEARNER_EMAIL = "learner1@example.org";
const USER_ID = "user-0001";
const USER_EMAIL = "user1@example.org";

// 提出先のテナント（ウォレットの提出先の URL は https://キャビネット/t/univ-a）
const TENANT = { tenantId: 1, tenantKey: "univ-a", tenantName: "A 大学", userlistTitle: "", status: "active" };

const inOneHour = () => Math.floor(Date.now() / 1000) + 3600;

const submit = async (vcJwt: string) => {
  const req = createRequest<ApiRequest>({
    method: "POST",
    query: { key: TENANT.tenantKey },
    body: { user_id: USER_ID, user_email: USER_EMAIL, badge_vc: vcJwt },
  });
  const res = createResponse<ApiResponse>();
  await handler(req, res);
  return res;
};

const vcFor = async (metadata: unknown, { email = LEARNER_EMAIL, exp = inOneHour() } = {}) =>
  buildVcJwt({ email, photo: await bakeOpenBadgePng(metadata), exp });

describe("POST /t/[key]/api/v1/submission_badge（Moodle 4.5 のバッジ）", () => {
  const OLD_ENV = process.env;

  beforeEach(() => {
    jest.resetAllMocks();
    process.env = { ...OLD_ENV, openbadge_verifier_url: "http://verifier.example.org/" };
    mockPrisma.tenants.findUnique.mockResolvedValue(TENANT);
    mockPrisma.users.findUnique.mockResolvedValue({ userID: USER_ID });
    mockPrisma.$transaction.mockImplementation(runTransaction);
    // 保存の前にロックして読むテナントの状態
    mockPrisma.$queryRaw.mockResolvedValue([{ status: "active" }]);
    mockPrisma.submittedBadges.deleteMany.mockReturnValue({ count: 0 });
    mockPrisma.submittedBadges.create.mockImplementation(({ data }) => ({ id: 1, ...data }));
    mockGetResolver.mockReturnValue({});
    mockResolver.mockImplementation(() => ({ resolve: jest.fn().mockResolvedValue({ didDocument: {} }) }));
    mockVerifyCredential.mockResolvedValue({ verified: true });
    mockRequestVerifier.mockResolvedValue({ status: "valid" });
  });

  afterAll(() => {
    process.env = OLD_ENV;
  });

  test("バッジが授与の中に入っている形（4.5）を受け付け、criteria.id をバッジクラス ID として保存する", async () => {
    const res = await submit(await vcFor(assertion45));

    expect(res.statusCode).toBe(200);
    expect(res._getJSONData()).toEqual({ reason_code: 0, reason_msg: "success" });
    expect(mockRequestVerifier).toHaveBeenCalledWith("http://verifier.example.org/", assertion45);
    // 学習者の確かめ・前の提出の削除・保存は、どれも提出先のテナントの中だけ
    expect(mockPrisma.users.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId_userID: { tenantId: 1, userID: USER_ID } } }),
    );
    expect(mockPrisma.submittedBadges.deleteMany).toHaveBeenCalledWith({
      where: { tenantId: 1, userID: USER_ID, badgeClassId: "https://lms45.example.org/badges/badgeclass.php?id=2" },
    });
    expect(mockPrisma.submittedBadges.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 1,
        userID: USER_ID,
        userEMail: USER_EMAIL,
        badgeName: "テストコース (v1.0)",
        badgeClassId: "https://lms45.example.org/badges/badgeclass.php?id=2",
        badgeEMail: LEARNER_EMAIL,
        badgeIssuerName: "テスト用の発行者",
        badgeDescription: "テストコースが完了したら授与",
        badgeIssuedOn: new Date("2026-09-06T11:41:13+09:00"),
      }),
    });
    expect(mockAxiosGet).not.toHaveBeenCalled();
  });

  test("バッジと発行者が URL の形でも、取りに行って同じ値で保存する", async () => {
    const assertionWithUrls = {
      ...assertion45,
      badge: badge45.id,
    };
    mockAxiosGet.mockImplementation(async (url: string) => {
      if (url === badge45.id) return { data: { ...badge45, issuer: issuer45.id } };
      if (url === issuer45.id) return { data: issuer45 };
      throw new Error(`unexpected url: ${url}`);
    });

    const res = await submit(await vcFor(assertionWithUrls));

    expect(res.statusCode).toBe(200);
    expect(mockAxiosGet).toHaveBeenCalledWith(badge45.id);
    expect(mockAxiosGet).toHaveBeenCalledWith(issuer45.id);
    expect(mockPrisma.submittedBadges.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        badgeName: "テストコース (v1.0)",
        badgeClassId: "https://lms45.example.org/badges/badgeclass.php?id=2",
        badgeIssuerName: "テスト用の発行者",
      }),
    });
  });

  test("検証の間にテナントが使わない・完全に削除になったら、入口で断るときと同じ 400・100 で、保存しない", async () => {
    // 入口ではテナントが使う状態で、保存の前にロックして読み直すと、完全に削除になっている
    mockPrisma.$queryRaw.mockResolvedValue([{ status: "deleted" }]);

    const res = await submit(await vcFor(assertion45));

    expect(res.statusCode).toBe(400);
    expect(res._getJSONData()).toEqual({ reason_code: 100, reason_msg: "Error, submission is not accepted." });
    expect(mockPrisma.submittedBadges.deleteMany).not.toHaveBeenCalled();
    expect(mockPrisma.submittedBadges.create).not.toHaveBeenCalled();
  });

  test("VC のメールアドレスが授与の受け取り手と合わなければ、400・102 で検証サービスに問い合わせない", async () => {
    const res = await submit(await vcFor(assertion45, { email: "other@example.org" }));

    expect(res.statusCode).toBe(400);
    expect(res._getJSONData().reason_code).toBe(102);
    expect(res._getJSONData().reason_msg).toMatch(/^Error, validateOpenBadge, email and salt unmatch/);
    expect(mockRequestVerifier).not.toHaveBeenCalled();
    expect(mockPrisma.submittedBadges.create).not.toHaveBeenCalled();
  });

  test("検証サービスがバッジを不正と判定したら、400・102 で保存しない", async () => {
    mockRequestVerifier.mockResolvedValue({ status: "invalid", reason: "verifier reported 1 error(s)" });

    const res = await submit(await vcFor(assertion45));

    expect(res.statusCode).toBe(400);
    expect(res._getJSONData()).toEqual({ reason_code: 102, reason_msg: "OpenBadge verification failed" });
    expect(mockPrisma.submittedBadges.create).not.toHaveBeenCalled();
  });

  test("検証サービスに一時的に問い合わせられなければ、400・102 で、不正とは別の文面を返す", async () => {
    mockRequestVerifier.mockResolvedValue({ status: "unavailable", reason: "verifier request failed" });

    const res = await submit(await vcFor(assertion45));

    expect(res.statusCode).toBe(400);
    expect(res._getJSONData()).toEqual({
      reason_code: 102,
      reason_msg: "OpenBadge verification temporarily unavailable",
    });
    expect(mockPrisma.submittedBadges.create).not.toHaveBeenCalled();
  });

  test("検証サービスの URL が設定されていなければ、400・102 で保存しない", async () => {
    delete process.env.openbadge_verifier_url;

    const res = await submit(await vcFor(assertion45));

    expect(res.statusCode).toBe(400);
    expect(res._getJSONData()).toEqual({
      reason_code: 102,
      reason_msg: "OpenBadge verification temporarily unavailable: verifier is not configured",
    });
    expect(mockRequestVerifier).not.toHaveBeenCalled();
    expect(mockPrisma.submittedBadges.create).not.toHaveBeenCalled();
  });

  test("登録されていない user_id なら、400・101", async () => {
    mockPrisma.users.findUnique.mockResolvedValue(null);

    const res = await submit(await vcFor(assertion45));

    expect(res.statusCode).toBe(400);
    expect(res._getJSONData().reason_code).toBe(101);
  });

  test("VC の署名の検証に失敗したら、400・103", async () => {
    mockVerifyCredential.mockResolvedValue({ verified: false });

    const res = await submit(await vcFor(assertion45));

    expect(res.statusCode).toBe(400);
    expect(res._getJSONData()).toEqual({ reason_code: 103, reason_msg: "Error, VC signature check NG." });
  });

  test("VC の有効期限が切れていたら、400・103", async () => {
    const res = await submit(await vcFor(assertion45, { exp: Math.floor(Date.now() / 1000) - 60 }));

    expect(res.statusCode).toBe(400);
    expect(res._getJSONData()).toEqual({ reason_code: 103, reason_msg: "VC expire time is over." });
  });
});

describe("POST /t/[key]/api/v1/submission_badge（Moodle 5.3 のバッジ）", () => {
  const OLD_ENV = process.env;

  beforeEach(() => {
    jest.resetAllMocks();
    process.env = { ...OLD_ENV, openbadge_verifier_url: "http://verifier.example.org/" };
    mockPrisma.tenants.findUnique.mockResolvedValue(TENANT);
    mockPrisma.users.findUnique.mockResolvedValue({ userID: USER_ID });
    mockPrisma.$transaction.mockImplementation(runTransaction);
    // 保存の前にロックして読むテナントの状態
    mockPrisma.$queryRaw.mockResolvedValue([{ status: "active" }]);
    mockPrisma.submittedBadges.deleteMany.mockReturnValue({ count: 0 });
    mockPrisma.submittedBadges.create.mockImplementation(({ data }) => ({ id: 1, ...data }));
    mockGetResolver.mockReturnValue({});
    mockResolver.mockImplementation(() => ({ resolve: jest.fn().mockResolvedValue({ didDocument: {} }) }));
    mockVerifyCredential.mockResolvedValue({ verified: true });
    mockRequestVerifier.mockResolvedValue({ status: "valid" });
  });

  afterAll(() => {
    process.env = OLD_ENV;
  });

  // バッジクラス ID には criteria.id を使う。criteria.id の形は 4.5 から変わらないので、
  // 4.5 から上げたバッジは、上げる前に提出されたものと同じ ID になる（同じ人の提出は 1 件にまとまる）
  test.each([
    ["4.5 から上げたバッジ", assertionUpgraded53, "https://lms53.example.org/badges/badgeclass.php?id=2", "テストコース (v1.0)", "2026-09-06T11:41:13+09:00"],
    ["5.3 で新しく作ったバッジ", assertionNew53, "https://lms53.example.org/badges/badgeclass.php?id=20", "テストコース (v2.0)", "2026-12-12T18:34:20+09:00"],
  ])("%s：criteria.id をバッジクラス ID として保存する", async (_label, assertion, badgeClassId, badgeName, issuedOn) => {
    const res = await submit(await vcFor(assertion));

    expect(res.statusCode).toBe(200);
    expect(res._getJSONData()).toEqual({ reason_code: 0, reason_msg: "success" });
    expect(mockRequestVerifier).toHaveBeenCalledWith("http://verifier.example.org/", assertion);
    expect(mockPrisma.submittedBadges.deleteMany).toHaveBeenCalledWith({
      where: { tenantId: 1, userID: USER_ID, badgeClassId },
    });
    expect(mockPrisma.submittedBadges.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 1,
        badgeName,
        badgeClassId,
        badgeEMail: LEARNER_EMAIL,
        badgeIssuerName: "テスト用の発行者",
        badgeDescription: "テストコースが完了したら授与",
        badgeIssuedOn: new Date(issuedOn),
      }),
    });
    expect(mockAxiosGet).not.toHaveBeenCalled();
  });
});
