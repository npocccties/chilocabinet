import { Prisma } from "@prisma/client";

import {
  addStaff,
  createTenant,
  findTenantForAdmin,
  listTenantsForAdmin,
  purgeTenant,
  removeStaff,
  setTenantStatus,
  updateTenant,
} from "@/lib/adminDb";
import prisma from "@/lib/prisma";

// prisma を差し替え、完全に削除したテナントを扱わないことと、削除の順と条件を確かめる
jest.mock("@/lib/prisma", () => ({
  __esModule: true,
  default: {
    tenants: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), updateMany: jest.fn() },
    staff: { create: jest.fn(), deleteMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

const mockPrisma = prisma as unknown as {
  tenants: Record<string, jest.Mock>;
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
  test("完全に削除したテナントは変えない", async () => {
    mockPrisma.tenants.updateMany.mockResolvedValue({ count: 0 });

    await expect(updateTenant("univ-a", { name: "A", userlistTitle: "" })).resolves.toBe(false);
    await expect(setTenantStatus("univ-a", "active")).resolves.toBe(false);
    for (const [args] of mockPrisma.tenants.updateMany.mock.calls) {
      expect(args.where).toEqual({ tenantKey: "univ-a", status: NOT_DELETED });
    }
    expect(mockPrisma.tenants.updateMany.mock.calls[1][0].data).toEqual({ status: "active" });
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
    for (const deleteMany of deletes()) {
      expect(deleteMany).toHaveBeenCalledWith({ where: { tenantId: 7 } });
    }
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
