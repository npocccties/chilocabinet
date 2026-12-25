import prisma from "@/lib/prisma";
import {
  PURGE_TIMEOUT_MS,
  TENANT_WRITE_TIMEOUT_MS,
  badgeKeyOf,
  clearTenantData,
  exportBadgeSubmitters,
  findActiveTenantsOfStaff,
  findBadgeClassIdByKey,
  findBadgeClassIdsByKeys,
  isLearner,
  listLearners,
  listTopLinks,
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
    topLinkGroups: { findMany: jest.fn() },
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
  },
}));

const mockPrisma = prisma as unknown as {
  staff: Record<string, jest.Mock>;
  users: Record<string, jest.Mock>;
  submittedBadges: Record<string, jest.Mock>;
  topLinkGroups: Record<string, jest.Mock>;
  $transaction: jest.Mock;
  $queryRaw: jest.Mock;
};

// トランザクションの中の問い合わせ。トランザクションの外の prisma とは別のモックにして、
// ロックや書き込みがトランザクションの外に出たら分かるようにする
const tx = {
  users: { deleteMany: jest.fn(), createMany: jest.fn() },
  submittedBadges: { deleteMany: jest.fn(), create: jest.fn() },
  $queryRaw: jest.fn(),
};

// 書き込みをトランザクションの中で行う関数のために、$transaction に関数が渡されたら、トランザクションの中のモックで実行する
// （配列が渡されたら、これまでどおり操作の戻り値をそのまま返す）
const runTransaction = async (arg: unknown) =>
  typeof arg === "function" ? (arg as (t: typeof tx) => unknown)(tx) : Promise.all(arg as unknown[]);

// テナントの行をロックして読んだ状態（トランザクションの中の $queryRaw の SELECT … FOR SHARE）
const tenantStatusIs = (status: string | null) => tx.$queryRaw.mockResolvedValue(status === null ? [] : [{ status }]);

const sqlOf = (call = 0) => (tx.$queryRaw.mock.calls[call][0] as TemplateStringsArray).join("?");

const TENANT_ID = 7;

beforeEach(() => {
  jest.resetAllMocks();
  mockPrisma.$transaction.mockImplementation(runTransaction);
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
    tenantStatusIs("active");

    await expect(replaceLearners(TENANT_ID, [{ userID: "learner1@example.org", userName: "テスト 学習者" }])).resolves.toBe(true);

    expect(whereOf(tx.users.deleteMany)).toEqual({ tenantId: TENANT_ID });
    expect(tx.users.createMany.mock.calls[0][0].data).toEqual([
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

    tenantStatusIs("active");
    tx.submittedBadges.create.mockImplementation(async ({ data: saved }) => saved);

    await expect(saveSubmission(TENANT_ID, data)).resolves.toEqual({ tenantId: TENANT_ID, ...data, downloadedAt: null });

    expect(whereOf(tx.submittedBadges.deleteMany)).toEqual({
      tenantId: TENANT_ID,
      userID: data.userID,
      badgeClassId: data.badgeClassId,
    });
    expect(tx.submittedBadges.create.mock.calls[0][0].data).toEqual({ tenantId: TENANT_ID, ...data, downloadedAt: null });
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

  test("CSV の書き出しで付ける日時も、読み出しも、そのテナントの中だけ（選んだバッジをまとめて 1 回で扱い、選んだ順に並べる）", async () => {
    const A = "https://lms.example.org/a";
    const B = "https://lms.example.org/b";
    const row = (badgeClassId: string, userID: string) => ({
      badgeClassId,
      userID,
      userEMail: `${userID}@example.org`,
      badgeName: "テストコース",
      badgeDescription: "説明",
      badgeIssuerName: "発行者",
      badgeIssuedOn: null,
      downloadedAt: null,
    });
    mockPrisma.submittedBadges.updateMany.mockResolvedValue({ count: 3 });
    // DB からは新しい提出の順に返る（バッジは混ざっている）
    mockPrisma.submittedBadges.findMany.mockResolvedValue([row(A, "u2"), row(B, "u1"), row(A, "u1")]);

    const output = await exportBadgeSubmitters(TENANT_ID, [B, A]);

    expect(output.map((r) => r.userID)).toEqual(["u1", "u2", "u1"]);
    expect(output.map((r) => r.badgeName)).toEqual(["テストコース", "テストコース", "テストコース"]);
    // CSV の行に badge_class_id は入れない（前と同じ形）
    expect(output[0]).not.toHaveProperty("badgeClassId");
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(whereOf(mockPrisma.submittedBadges.updateMany)).toEqual({ tenantId: TENANT_ID, badgeClassId: { in: [B, A] } });
    expect(whereOf(mockPrisma.submittedBadges.findMany)).toEqual({
      tenantId: TENANT_ID,
      badgeClassId: { in: [B, A] },
      userIDInfo: { userID: { not: "" } },
    });
    expect(mockPrisma.submittedBadges.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ distinct: ["badgeClassId", "userID"] }),
    );
  });

  test("全部消すのは、そのテナントの学習者と提出されたバッジだけ", async () => {
    await clearTenantData(TENANT_ID);

    expect(whereOf(mockPrisma.users.deleteMany)).toEqual({ tenantId: TENANT_ID });
    expect(whereOf(mockPrisma.submittedBadges.deleteMany)).toEqual({ tenantId: TENANT_ID });
  });
});

describe("findBadgeClassIdsByKeys", () => {
  test("いくつのバッジを指定しても、読み出しは 1 回で、そのテナントの中だけ。見つからない名前は結果に入らない", async () => {
    const A = "https://lms.example.org/a";
    const B = "https://lms.example.org/b";
    mockPrisma.submittedBadges.findMany.mockResolvedValue([{ badgeClassId: A }, { badgeClassId: B }]);

    const found = await findBadgeClassIdsByKeys(TENANT_ID, [badgeKeyOf(A), badgeKeyOf(B), "0000000000000000"]);

    expect(found).toEqual(new Map([[badgeKeyOf(A), A], [badgeKeyOf(B), B]]));
    expect(mockPrisma.submittedBadges.findMany).toHaveBeenCalledTimes(1);
    expect(whereOf(mockPrisma.submittedBadges.findMany)).toEqual({ tenantId: TENANT_ID });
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

describe("書き込む前のテナントの状態の確かめ（完全に削除と重なっても、消したはずのデータを残さない）", () => {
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

  test("書く前に、そのテナントの行を共有ロックして状態を読む", async () => {
    tenantStatusIs("active");
    tx.submittedBadges.create.mockResolvedValue({});

    await saveSubmission(TENANT_ID, data);
    await replaceLearners(TENANT_ID, [{ userID: "learner1@example.org", userName: "テスト 学習者" }]);

    for (const call of [0, 1]) {
      expect(sqlOf(call)).toMatch(/FROM tenants WHERE tenant_id = \? FOR SHARE/);
      expect(tx.$queryRaw.mock.calls[call][1]).toBe(TENANT_ID);
    }
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.submittedBadges.deleteMany.mock.invocationCallOrder[0]);
    expect(tx.$queryRaw.mock.invocationCallOrder[1]).toBeLessThan(tx.users.deleteMany.mock.invocationCallOrder[0]);
  });

  test.each([["使わない", "inactive"], ["完全に削除した", "deleted"], ["行がない", null]])(
    "テナントが%s なら、提出を保存せず tenant_not_accepting を返す",
    async (_label, status) => {
      tenantStatusIs(status);

      await expect(saveSubmission(TENANT_ID, data)).resolves.toBe("tenant_not_accepting");
      expect(tx.submittedBadges.deleteMany).not.toHaveBeenCalled();
      expect(tx.submittedBadges.create).not.toHaveBeenCalled();
    },
  );

  test.each([["使わない", "inactive"], ["完全に削除した", "deleted"]])("テナントが%s なら、学習者を置き換えず false を返す", async (_label, status) => {
    tenantStatusIs(status);

    await expect(replaceLearners(TENANT_ID, [{ userID: "learner1@example.org", userName: "テスト 学習者" }])).resolves.toBe(false);
    expect(tx.users.deleteMany).not.toHaveBeenCalled();
    expect(tx.users.createMany).not.toHaveBeenCalled();
  });

  test("ロックも書き込みも、トランザクションの中で行い、打ち切りまでの時間を完全に削除の終わりを待てる長さにする", async () => {
    tenantStatusIs("active");
    tx.submittedBadges.create.mockResolvedValue({});

    await saveSubmission(TENANT_ID, data);
    await replaceLearners(TENANT_ID, [{ userID: "learner1@example.org", userName: "テスト 学習者" }]);

    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
    expect(mockPrisma.submittedBadges.deleteMany).not.toHaveBeenCalled();
    expect(mockPrisma.submittedBadges.create).not.toHaveBeenCalled();
    expect(mockPrisma.users.deleteMany).not.toHaveBeenCalled();
    expect(mockPrisma.users.createMany).not.toHaveBeenCalled();
    for (const call of [0, 1]) {
      expect(mockPrisma.$transaction.mock.calls[call][1]).toEqual({ timeout: TENANT_WRITE_TIMEOUT_MS });
    }
    expect(TENANT_WRITE_TIMEOUT_MS).toBeGreaterThan(PURGE_TIMEOUT_MS);
  });
});

describe("トップの追加項目", () => {
  test("そのテナントの見出しとリンクだけを、並び順（同じなら作った順）に読む", async () => {
    const groups = [{ heading: "見出し", links: [{ label: "リンク", url: "https://links.example.org/" }] }];
    mockPrisma.topLinkGroups.findMany.mockResolvedValue(groups);

    await expect(listTopLinks(TENANT_ID)).resolves.toEqual(groups);

    const query = mockPrisma.topLinkGroups.findMany.mock.calls[0][0];
    expect(query.where).toEqual({ tenantId: TENANT_ID });
    expect(query.orderBy).toEqual([{ sortOrder: "asc" }, { groupId: "asc" }]);
    // 読む列は、見出しと、リンクのテキスト・URL だけ（番号などを画面に渡さない）
    expect(query.select).toEqual({
      heading: true,
      links: { select: { label: true, url: true }, orderBy: [{ sortOrder: "asc" }, { linkId: "asc" }] },
    });
  });
});
