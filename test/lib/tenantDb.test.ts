import prisma from "@/lib/prisma";
import {
  badgeKeyOf,
  clearTenantData,
  exportBadgeSubmitters,
  findActiveTenantsOfStaff,
  findBadgeClassIdByKey,
  isLearner,
  listLearners,
  replaceLearners,
  saveSubmission,
  summarizeBadges,
} from "@/lib/tenantDb";

// prisma を差し替え、どの問い合わせにもテナント（tenantId）の条件が付くことを確かめる
jest.mock("@/lib/prisma", () => ({
  __esModule: true,
  default: {
    staff: { findMany: jest.fn() },
    users: { findMany: jest.fn(), findUnique: jest.fn(), deleteMany: jest.fn(), createMany: jest.fn() },
    submittedBadges: {
      findMany: jest.fn(),
      groupBy: jest.fn(),
      deleteMany: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

const mockPrisma = prisma as unknown as {
  staff: Record<string, jest.Mock>;
  users: Record<string, jest.Mock>;
  submittedBadges: Record<string, jest.Mock>;
  $transaction: jest.Mock;
};

const TENANT_ID = 7;

beforeEach(() => {
  jest.resetAllMocks();
  // $transaction に渡した操作（jest.fn の戻り値）をそのまま返す
  mockPrisma.$transaction.mockImplementation(async (ops: unknown[]) => Promise.all(ops));
});

const whereOf = (mock: jest.Mock, call = 0) => mock.mock.calls[call][0].where;

describe("テナントの条件", () => {
  test("職員のテナントは、使う（active）テナントだけを探す", async () => {
    mockPrisma.staff.findMany.mockResolvedValue([{ tenant: { tenantId: 1, tenantKey: "univ-a" } }]);

    await expect(findActiveTenantsOfStaff("staff1@example.org")).resolves.toEqual([{ tenantId: 1, tenantKey: "univ-a" }]);
    expect(whereOf(mockPrisma.staff.findMany)).toEqual({ eppn: "staff1@example.org", tenant: { status: "active" } });
  });

  test("学習者の一覧と、登録のない提出者は、そのテナントの中だけ", async () => {
    mockPrisma.users.findMany.mockResolvedValue([]);
    mockPrisma.submittedBadges.findMany.mockResolvedValue([]);

    await listLearners(TENANT_ID);

    expect(whereOf(mockPrisma.users.findMany)).toEqual({ tenantId: TENANT_ID });
    expect(whereOf(mockPrisma.submittedBadges.findMany)).toEqual({ tenantId: TENANT_ID, NOT: { userIDInfo: { userID: { not: "" } } } });
  });

  test("学習者の置き換えは、そのテナントの学習者だけを消して入れ直す", async () => {
    await replaceLearners(TENANT_ID, [{ userID: "learner1@example.org", userName: "テスト 学習者" }]);

    expect(whereOf(mockPrisma.users.deleteMany)).toEqual({ tenantId: TENANT_ID });
    expect(mockPrisma.users.createMany.mock.calls[0][0].data).toEqual([
      expect.objectContaining({ tenantId: TENANT_ID, userID: "learner1@example.org", userName: "テスト 学習者" }),
    ]);
  });

  test("提出を受け付けるかは、そのテナントの学習者で判定する", async () => {
    mockPrisma.users.findUnique.mockResolvedValueOnce({ userID: "learner1@example.org" }).mockResolvedValueOnce(null);

    await expect(isLearner(TENANT_ID, "learner1@example.org")).resolves.toBe(true);
    await expect(isLearner(TENANT_ID, "learner2@example.org")).resolves.toBe(false);
    expect(whereOf(mockPrisma.users.findUnique)).toEqual({
      tenantId_userID: { tenantId: TENANT_ID, userID: "learner1@example.org" },
    });
  });

  test("提出の保存は、前の提出の削除も、保存も、そのテナントの中だけ", async () => {
    const data = {
      userID: "learner1@example.org",
      userEMail: "learner1@example.org",
      submittedAt: new Date("2026-12-17T00:00:00Z"),
      badgeName: "テストバッジ",
      badgeClassId: "https://lms53.example.org/badges/badgeclass.php?id=20",
      badgeEMail: "learner1@example.org",
      badgeIssuerName: "テスト用の発行者",
      badgeDescription: null,
      badgeIssuedOn: null,
      badgeData: Buffer.from("png"),
    };

    await saveSubmission(TENANT_ID, data);

    expect(whereOf(mockPrisma.submittedBadges.deleteMany)).toEqual({
      tenantId: TENANT_ID,
      userID: data.userID,
      badgeClassId: data.badgeClassId,
    });
    expect(mockPrisma.submittedBadges.create.mock.calls[0][0].data).toEqual({ tenantId: TENANT_ID, ...data, downloadedAt: null });
  });

  test("集計は、そのテナントの中だけで数え、学習者として登録された提出者の数と短い名前を付ける", async () => {
    mockPrisma.submittedBadges.groupBy.mockResolvedValue([
      { badgeClassId: "https://lms.example.org/a", badgeName: "A", badgeIssuerName: "発行者", _count: { _all: 3, userID: 3 } },
    ]);
    mockPrisma.submittedBadges.findMany.mockResolvedValue([
      { badgeClassId: "https://lms.example.org/a", userID: "u1" },
      { badgeClassId: "https://lms.example.org/a", userID: "u2" },
    ]);

    const result = await summarizeBadges(TENANT_ID);

    expect(whereOf(mockPrisma.submittedBadges.groupBy)).toEqual({ tenantId: TENANT_ID });
    expect(whereOf(mockPrisma.submittedBadges.findMany)).toEqual({ tenantId: TENANT_ID, userIDInfo: { userID: { not: "" } } });
    expect(result[0]).toEqual(
      expect.objectContaining({ badgeKey: badgeKeyOf("https://lms.example.org/a"), _count: { _all: 3, userID: 2 } }),
    );
  });

  test("短い名前からのバッジの特定は、そのテナントの提出されたバッジの中だけ", async () => {
    mockPrisma.submittedBadges.findMany.mockResolvedValue([{ badgeClassId: "https://lms.example.org/a" }]);

    await expect(findBadgeClassIdByKey(TENANT_ID, badgeKeyOf("https://lms.example.org/a"))).resolves.toBe(
      "https://lms.example.org/a",
    );
    await expect(findBadgeClassIdByKey(TENANT_ID, "0000000000000000")).resolves.toBeNull();
    expect(whereOf(mockPrisma.submittedBadges.findMany)).toEqual({ tenantId: TENANT_ID });
  });

  test("CSV の書き出しで付ける日時も、読み出しも、そのテナントの中だけ", async () => {
    mockPrisma.submittedBadges.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.submittedBadges.findMany.mockResolvedValue([{ userID: "u1" }]);

    await expect(exportBadgeSubmitters(TENANT_ID, ["https://lms.example.org/a"])).resolves.toEqual([{ userID: "u1" }]);
    expect(whereOf(mockPrisma.submittedBadges.updateMany)).toEqual({ tenantId: TENANT_ID, badgeClassId: "https://lms.example.org/a" });
    expect(whereOf(mockPrisma.submittedBadges.findMany)).toEqual({
      tenantId: TENANT_ID,
      badgeClassId: "https://lms.example.org/a",
      userIDInfo: { userID: { not: "" } },
    });
  });

  test("全部消すのは、そのテナントの学習者と提出されたバッジだけ", async () => {
    await clearTenantData(TENANT_ID);

    expect(whereOf(mockPrisma.users.deleteMany)).toEqual({ tenantId: TENANT_ID });
    expect(whereOf(mockPrisma.submittedBadges.deleteMany)).toEqual({ tenantId: TENANT_ID });
  });
});

describe("badgeKeyOf", () => {
  test("同じ badge_class_id からは同じ、16 文字の英小文字と数字", () => {
    const key = badgeKeyOf("https://lms.example.org/badges/badgeclass.php?id=2");
    expect(key).toMatch(/^[0-9a-f]{16}$/);
    expect(badgeKeyOf("https://lms.example.org/badges/badgeclass.php?id=2")).toBe(key);
    expect(badgeKeyOf("https://lms.example.org/badges/badgeclass.php?id=3")).not.toBe(key);
  });
});
