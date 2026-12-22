import { Prisma } from "@prisma/client";

import {
  addStaff,
  createTenant,
  findTenantForAdmin,
  listTenantsForAdmin,
  purgeTenant,
  removeStaff,
  replaceTopLinks,
  setTenantStatus,
  updateTenant,
} from "@/lib/adminDb";
import prisma from "@/lib/prisma";
import { PURGE_TIMEOUT_MS, TENANT_WRITE_TIMEOUT_MS } from "@/lib/tenantDb";

// prisma を差し替え、完全に削除したテナントを扱わないことと、削除の順と条件を確かめる
jest.mock("@/lib/prisma", () => ({
  __esModule: true,
  default: {
    tenants: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), updateMany: jest.fn() },
    topLinkGroups: { findMany: jest.fn(), deleteMany: jest.fn(), create: jest.fn() },
    staff: { create: jest.fn(), deleteMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

const mockPrisma = prisma as unknown as {
  tenants: Record<string, jest.Mock>;
  topLinkGroups: Record<string, jest.Mock>;
  staff: Record<string, jest.Mock>;
  $transaction: jest.Mock;
};

const NOT_DELETED = { in: ["active", "inactive"] };

const uniqueViolation = () =>
  new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" });

beforeEach(() => {
  jest.resetAllMocks();
});

describe("listTenantsForAdmin", () => {
  test("完全に削除したテナントを除き、職員の数と、見出しをまたいだリンクの数を付ける", async () => {
    mockPrisma.tenants.findMany.mockResolvedValue([
      {
        tenantKey: "univ-a",
        tenantName: "A 大学",
        status: "inactive",
        _count: { staff: 2 },
        topLinkGroups: [{ _count: { links: 1 } }, { _count: { links: 3 } }],
      },
    ]);

    await expect(listTenantsForAdmin()).resolves.toEqual([
      { key: "univ-a", name: "A 大学", status: "inactive", staffCount: 2, linkCount: 4 },
    ]);
    expect(mockPrisma.tenants.findMany.mock.calls[0][0].where).toEqual({ status: NOT_DELETED });
  });
});

describe("findTenantForAdmin", () => {
  test("完全に削除したテナントは探さない", async () => {
    mockPrisma.tenants.findFirst.mockResolvedValue(null);

    await expect(findTenantForAdmin("univ-a")).resolves.toBeNull();
    expect(mockPrisma.tenants.findFirst.mock.calls[0][0].where).toEqual({ tenantKey: "univ-a", status: NOT_DELETED });
  });

  test("テナントの情報と職員を返す（tenantId は返さない）", async () => {
    mockPrisma.tenants.findFirst.mockResolvedValue({
      tenantKey: "univ-a",
      tenantName: "A 大学",
      userlistTitle: "2027 年度",
      status: "active",
      staff: [{ eppn: "staff1@example.org", memo: "" }],
    });

    await expect(findTenantForAdmin("univ-a")).resolves.toEqual({
      key: "univ-a",
      name: "A 大学",
      userlistTitle: "2027 年度",
      status: "active",
      staff: [{ eppn: "staff1@example.org", memo: "" }],
    });
  });
});

describe("findTenantForAdmin のトップの追加項目", () => {
  test("見出しとリンクを、並び順のとおりに読んで返す", async () => {
    const topLinkGroups = [{ heading: "単位連携", links: [{ label: "キャビネット", url: "https://cabinet.example.org/" }] }];
    mockPrisma.tenants.findFirst.mockResolvedValue({
      tenantKey: "univ-a",
      tenantName: "A 大学",
      userlistTitle: "",
      status: "active",
      staff: [],
      topLinkGroups,
    });

    await expect(findTenantForAdmin("univ-a")).resolves.toMatchObject({ topLinks: topLinkGroups });
    const select = mockPrisma.tenants.findFirst.mock.calls[0][0].select.topLinkGroups;
    // 並び順が同じ行でも毎回同じ順になるよう、ID を第 2 の並び順にする
    expect(select.orderBy).toEqual([{ sortOrder: "asc" }, { groupId: "asc" }]);
    expect(select.select.links.orderBy).toEqual([{ sortOrder: "asc" }, { linkId: "asc" }]);
  });
});

describe("createTenant", () => {
  test("使う状態で作る", async () => {
    mockPrisma.tenants.create.mockResolvedValue({});

    await expect(createTenant({ key: "univ-c", name: "C 大学", userlistTitle: "" })).resolves.toBe(true);
    expect(mockPrisma.tenants.create).toHaveBeenCalledWith({
      data: { tenantKey: "univ-c", tenantName: "C 大学", userlistTitle: "", status: "active" },
    });
  });

  test("キーが一意の制約にかかる（完全に削除したものを含む）と false", async () => {
    mockPrisma.tenants.create.mockRejectedValue(uniqueViolation());

    await expect(createTenant({ key: "univ-a", name: "A 大学", userlistTitle: "" })).resolves.toBe(false);
  });

  test("ほかの誤りは、そのまま投げる", async () => {
    mockPrisma.tenants.create.mockRejectedValue(new Error("db down"));

    await expect(createTenant({ key: "univ-c", name: "C 大学", userlistTitle: "" })).rejects.toThrow("db down");
  });
});

describe("updateTenant と setTenantStatus", () => {
  const input = { name: "A 大学（新）", userlistTitle: "2028 年度", before: { name: "A 大学", userlistTitle: "2027 年度" } };

  test("変える前の値と今の値が同じなら変える（条件に、完全に削除していないことと、変える前の値を入れる）", async () => {
    mockPrisma.tenants.updateMany.mockResolvedValue({ count: 1 });

    await expect(updateTenant("univ-a", input)).resolves.toBe("ok");
    expect(mockPrisma.tenants.updateMany).toHaveBeenCalledWith({
      where: { tenantKey: "univ-a", status: NOT_DELETED, tenantName: "A 大学", userlistTitle: "2027 年度" },
      data: { tenantName: "A 大学（新）", userlistTitle: "2028 年度" },
    });
  });

  test("テナントはあるが今の値が違う（ほかの管理者が先に変えた）なら conflict", async () => {
    mockPrisma.tenants.updateMany.mockResolvedValue({ count: 0 });
    mockPrisma.tenants.findFirst.mockResolvedValue({ tenantId: 7 });

    await expect(updateTenant("univ-a", input)).resolves.toBe("conflict");
    expect(mockPrisma.tenants.findFirst.mock.calls[0][0].where).toEqual({ tenantKey: "univ-a", status: NOT_DELETED });
  });

  test("完全に削除したテナントは変えない", async () => {
    mockPrisma.tenants.updateMany.mockResolvedValue({ count: 0 });
    mockPrisma.tenants.findFirst.mockResolvedValue(null);

    await expect(updateTenant("univ-a", input)).resolves.toBe("not_found");
    await expect(setTenantStatus("univ-a", "active")).resolves.toBe(false);
    expect(mockPrisma.tenants.updateMany.mock.calls[1][0]).toEqual({
      where: { tenantKey: "univ-a", status: NOT_DELETED },
      data: { status: "active" },
    });
  });
});

describe("purgeTenant", () => {
  // トランザクションの中の問い合わせ
  const tx = {
    tenants: { findUnique: jest.fn(), updateMany: jest.fn() },
    staff: { deleteMany: jest.fn() },
    topLinkGroups: { deleteMany: jest.fn() },
    users: { deleteMany: jest.fn() },
    submittedBadges: { deleteMany: jest.fn() },
  };

  beforeEach(() => {
    mockPrisma.$transaction.mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx));
  });

  const deletes = () => [tx.staff.deleteMany, tx.topLinkGroups.deleteMany, tx.users.deleteMany, tx.submittedBadges.deleteMany];

  test("使わないテナントは、deleted にしてから、そのテナントの職員・追加項目・学習者・提出されたバッジを消す", async () => {
    tx.tenants.findUnique.mockResolvedValue({ tenantId: 7, status: "inactive" });
    tx.tenants.updateMany.mockResolvedValue({ count: 1 });

    await expect(purgeTenant("univ-a")).resolves.toBe("purged");
    expect(tx.tenants.updateMany).toHaveBeenCalledWith({ where: { tenantId: 7, status: "inactive" }, data: { status: "deleted" } });
    const markedAt = tx.tenants.updateMany.mock.invocationCallOrder[0];
    for (const deleteMany of deletes()) {
      expect(deleteMany).toHaveBeenCalledWith({ where: { tenantId: 7 } });
      // deleted にしたあとで消す
      expect(deleteMany.mock.invocationCallOrder[0]).toBeGreaterThan(markedAt);
    }
  });

  test("トランザクションの打ち切りまでの時間を、既定（5 秒）より長くする（提出されたバッジの多いテナントでも打ち切られない）", async () => {
    tx.tenants.findUnique.mockResolvedValue({ tenantId: 7, status: "inactive" });
    tx.tenants.updateMany.mockResolvedValue({ count: 1 });

    await purgeTenant("univ-a");
    expect(mockPrisma.$transaction.mock.calls[0][1]).toEqual({ timeout: PURGE_TIMEOUT_MS });
    expect(PURGE_TIMEOUT_MS).toBeGreaterThan(5_000);
  });

  test("使うテナントは消さない（状態を条件にして deleted にするので、調べたあとに戻されても消さない）", async () => {
    tx.tenants.findUnique.mockResolvedValue({ tenantId: 7, status: "inactive" });
    tx.tenants.updateMany.mockResolvedValue({ count: 0 });

    await expect(purgeTenant("univ-a")).resolves.toBe("not_inactive");
    for (const deleteMany of deletes()) {
      expect(deleteMany).not.toHaveBeenCalled();
    }
  });

  test.each([
    ["存在しないキー", null],
    ["完全に削除したテナント", { tenantId: 7, status: "deleted" }],
  ])("%s は not_found で、何も消さない", async (_label, found) => {
    tx.tenants.findUnique.mockResolvedValue(found);

    await expect(purgeTenant("univ-a")).resolves.toBe("not_found");
    expect(tx.tenants.updateMany).not.toHaveBeenCalled();
    for (const deleteMany of deletes()) {
      expect(deleteMany).not.toHaveBeenCalled();
    }
  });
});

describe("addStaff と removeStaff", () => {
  // addStaff はトランザクションの中で動く。この中の問い合わせは、差し替えた prisma をそのまま使う
  beforeEach(() => {
    mockPrisma.$transaction.mockImplementation(async (fn: (t: typeof mockPrisma) => unknown) => fn(mockPrisma));
    mockPrisma.tenants.updateMany.mockResolvedValue({ count: 1 });
  });

  test("完全に削除した・存在しないテナントには足さない", async () => {
    mockPrisma.tenants.findFirst.mockResolvedValue(null);

    await expect(addStaff("univ-a", { eppn: "new@example.org", memo: "" })).resolves.toBe("not_found");
    expect(mockPrisma.tenants.findFirst.mock.calls[0][0].where).toEqual({ tenantKey: "univ-a", status: NOT_DELETED });
    expect(mockPrisma.staff.create).not.toHaveBeenCalled();
  });

  test("そのテナントの職員として足す", async () => {
    mockPrisma.tenants.findFirst.mockResolvedValue({ tenantId: 7 });
    mockPrisma.staff.create.mockResolvedValue({});

    await expect(addStaff("univ-a", { eppn: "new@example.org", memo: "教務課" })).resolves.toBe("ok");
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    // 完全に削除の終わりを待っても打ち切られない長さにする
    expect(mockPrisma.$transaction.mock.calls[0][1]).toEqual({ timeout: TENANT_WRITE_TIMEOUT_MS });
    expect(mockPrisma.staff.create).toHaveBeenCalledWith({ data: { tenantId: 7, eppn: "new@example.org", memo: "教務課" } });
  });

  test("足す前に、完全に削除していないことを条件にテナントの行を更新してロックする（完全に削除と同時に走っても、職員の行を残さない）", async () => {
    mockPrisma.tenants.findFirst.mockResolvedValue({ tenantId: 7 });
    mockPrisma.staff.create.mockResolvedValue({});

    await addStaff("univ-a", { eppn: "new@example.org", memo: "" });
    expect(mockPrisma.tenants.updateMany.mock.calls[0][0].where).toEqual({ tenantId: 7, status: NOT_DELETED });
    expect(mockPrisma.tenants.updateMany.mock.invocationCallOrder[0]).toBeLessThan(mockPrisma.staff.create.mock.invocationCallOrder[0]);
  });

  test("ロックするときにテナントが完全に削除されていたら、足さない", async () => {
    mockPrisma.tenants.findFirst.mockResolvedValue({ tenantId: 7 });
    mockPrisma.tenants.updateMany.mockResolvedValue({ count: 0 });

    await expect(addStaff("univ-a", { eppn: "new@example.org", memo: "" })).resolves.toBe("not_found");
    expect(mockPrisma.staff.create).not.toHaveBeenCalled();
  });

  test("すでに登録された eppn は duplicate", async () => {
    mockPrisma.tenants.findFirst.mockResolvedValue({ tenantId: 7 });
    mockPrisma.staff.create.mockRejectedValue(uniqueViolation());

    await expect(addStaff("univ-a", { eppn: "staff1@example.org", memo: "" })).resolves.toBe("duplicate");
  });

  test("消すのは、そのテナントの、その eppn だけ", async () => {
    mockPrisma.tenants.findFirst.mockResolvedValue({ tenantId: 7 });
    mockPrisma.staff.deleteMany.mockResolvedValue({ count: 1 });

    await expect(removeStaff("univ-a", "staff1@example.org")).resolves.toBe("ok");
    expect(mockPrisma.staff.deleteMany).toHaveBeenCalledWith({ where: { tenantId: 7, eppn: "staff1@example.org" } });
  });

  test("登録されていない eppn は not_found", async () => {
    mockPrisma.tenants.findFirst.mockResolvedValue({ tenantId: 7 });
    mockPrisma.staff.deleteMany.mockResolvedValue({ count: 0 });

    await expect(removeStaff("univ-a", "none@example.org")).resolves.toBe("not_found");
  });
});

describe("replaceTopLinks", () => {
  // トランザクションの中の問い合わせ（トランザクションの外の prisma とは別にする）
  const tx = {
    $queryRaw: jest.fn(),
    topLinkGroups: { findMany: jest.fn(), deleteMany: jest.fn(), create: jest.fn() },
  };
  const current = [{ heading: "単位連携", links: [{ label: "キャビネット", url: "https://cabinet.example.org/" }] }];
  const groups = [
    { heading: "お知らせ", links: [{ label: "学内ポータル", url: "https://portal.example.org/" }] },
    {
      heading: "単位連携",
      links: [
        { label: "キャビネット", url: "https://cabinet.example.org/" },
        { label: "手引き", url: "http://guide.example.org/a?b=c" },
      ],
    },
  ];

  beforeEach(() => {
    mockPrisma.$transaction.mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx));
    tx.$queryRaw.mockResolvedValue([{ tenant_id: 7 }]);
    tx.topLinkGroups.findMany.mockResolvedValue(current);
  });

  test("テナントの行を排他ロックしてから、完全に削除していないテナントを探す", async () => {
    await replaceTopLinks("univ-a", { groups, before: current });
    const sql = (tx.$queryRaw.mock.calls[0][0] as TemplateStringsArray).join("?");
    expect(sql).toMatch(/FROM tenants WHERE tenant_key = \? AND status IN \('active', 'inactive'\) FOR UPDATE/);
    expect(tx.$queryRaw.mock.calls[0][1]).toBe("univ-a");
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.topLinkGroups.findMany.mock.invocationCallOrder[0]);
  });

  test("今の追加項目が変える前と同じなら、全部消して、送られた並びの順に入れ直す", async () => {
    await expect(replaceTopLinks("univ-a", { groups, before: current })).resolves.toBe("ok");
    expect(tx.topLinkGroups.findMany.mock.calls[0][0].where).toEqual({ tenantId: 7 });
    expect(tx.topLinkGroups.deleteMany).toHaveBeenCalledWith({ where: { tenantId: 7 } });
    expect(tx.topLinkGroups.create.mock.calls.map(([args]) => args.data)).toEqual([
      {
        tenantId: 7,
        heading: "お知らせ",
        sortOrder: 0,
        links: { create: [{ label: "学内ポータル", url: "https://portal.example.org/", sortOrder: 0 }] },
      },
      {
        tenantId: 7,
        heading: "単位連携",
        sortOrder: 1,
        links: {
          create: [
            { label: "キャビネット", url: "https://cabinet.example.org/", sortOrder: 0 },
            { label: "手引き", url: "http://guide.example.org/a?b=c", sortOrder: 1 },
          ],
        },
      },
    ]);
    expect(tx.topLinkGroups.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
      tx.topLinkGroups.create.mock.invocationCallOrder[0],
    );
    // 書き込みは、どれもトランザクションの中
    expect(mockPrisma.topLinkGroups.deleteMany).not.toHaveBeenCalled();
    expect(mockPrisma.topLinkGroups.create).not.toHaveBeenCalled();
  });

  test("空の並びを送ると、全部消す", async () => {
    await expect(replaceTopLinks("univ-a", { groups: [], before: current })).resolves.toBe("ok");
    expect(tx.topLinkGroups.deleteMany).toHaveBeenCalledWith({ where: { tenantId: 7 } });
    expect(tx.topLinkGroups.create).not.toHaveBeenCalled();
  });

  test.each([
    ["見出しが違う", [{ heading: "単位", links: current[0].links }]],
    ["リンクの順や数が違う", [{ heading: "単位連携", links: [] }]],
    ["見出しの数が違う", []],
  ])("今の追加項目が変える前と違う（%s）なら conflict で、書かない", async (_label, before) => {
    await expect(replaceTopLinks("univ-a", { groups, before })).resolves.toBe("conflict");
    expect(tx.topLinkGroups.deleteMany).not.toHaveBeenCalled();
    expect(tx.topLinkGroups.create).not.toHaveBeenCalled();
  });

  test("変える前の内容の形が崩れていても（文字列でない値）、例外にせず conflict で、書かない", async () => {
    const before = [{ heading: { toString: 1, valueOf: 1 }, links: [{ label: null, url: 1 }] }];
    await expect(replaceTopLinks("univ-a", { groups, before })).resolves.toBe("conflict");
    expect(tx.topLinkGroups.deleteMany).not.toHaveBeenCalled();
  });

  test("リンクの順だけが違っても conflict", async () => {
    const twoLinks = [
      {
        heading: "単位連携",
        links: [
          { label: "キャビネット", url: "https://cabinet.example.org/" },
          { label: "手引き", url: "https://guide.example.org/" },
        ],
      },
    ];
    tx.topLinkGroups.findMany.mockResolvedValue(twoLinks);
    const reversed = [{ ...twoLinks[0], links: [...twoLinks[0].links].reverse() }];
    await expect(replaceTopLinks("univ-a", { groups, before: reversed })).resolves.toBe("conflict");
    expect(tx.topLinkGroups.deleteMany).not.toHaveBeenCalled();
  });

  test("完全に削除した・存在しないテナントは not_found で、書かない", async () => {
    tx.$queryRaw.mockResolvedValue([]);

    await expect(replaceTopLinks("univ-a", { groups, before: current })).resolves.toBe("not_found");
    expect(tx.topLinkGroups.findMany).not.toHaveBeenCalled();
    expect(tx.topLinkGroups.deleteMany).not.toHaveBeenCalled();
    expect(tx.topLinkGroups.create).not.toHaveBeenCalled();
  });

  test("トランザクションの打ち切りまでの時間を、完全に削除の終わりを待てる長さにする", async () => {
    await replaceTopLinks("univ-a", { groups, before: current });
    expect(mockPrisma.$transaction.mock.calls[0][1]).toEqual({ timeout: TENANT_WRITE_TIMEOUT_MS });
    expect(TENANT_WRITE_TIMEOUT_MS).toBeGreaterThan(PURGE_TIMEOUT_MS);
  });
});
