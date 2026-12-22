// システム管理者の画面で使う、テナントと職員を管理する関数。管理の API からは、prisma を直接呼ばずに、ここだけを通す。
// システム管理者は、テナントのデータ（学習者・提出されたバッジ）を読まない。ここで触れるのは、完全に削除するときだけ。
// 完全に削除したテナント（status = 'deleted'）は、キーを予約するために行だけを残し、管理の画面にも出さない。

import { Prisma } from "@prisma/client";

import prisma from "@/lib/prisma";

import type { TenantStatus } from "@/lib/tenantDb";

export type AdminTenantSummary = {
  key: string;
  name: string;
  status: Exclude<TenantStatus, "deleted">;
  staffCount: number;
  linkCount: number;
};

export type AdminTenantDetail = {
  key: string;
  name: string;
  userlistTitle: string;
  status: Exclude<TenantStatus, "deleted">;
  staff: { eppn: string; memo: string }[];
};

const NOT_DELETED = { in: ["active", "inactive"] };

const isUniqueViolation = (err: unknown): boolean =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

/** テナントの一覧（完全に削除したものは出さない）。職員の数と、トップの追加項目（リンク）の数を付ける */
export const listTenantsForAdmin = async (): Promise<AdminTenantSummary[]> => {
  const rows = await prisma.tenants.findMany({
    where: { status: NOT_DELETED },
    select: {
      tenantKey: true,
      tenantName: true,
      status: true,
      _count: { select: { staff: true } },
      topLinkGroups: { select: { _count: { select: { links: true } } } },
    },
    orderBy: { tenantName: "asc" },
  });
  return rows.map((row) => ({
    key: row.tenantKey,
    name: row.tenantName,
    status: row.status as AdminTenantSummary["status"],
    staffCount: row._count.staff,
    linkCount: row.topLinkGroups.reduce((sum, group) => sum + group._count.links, 0),
  }));
};

/** テナントの詳しい情報と職員の一覧。完全に削除した・存在しないキーは null */
export const findTenantForAdmin = async (tenantKey: string): Promise<AdminTenantDetail | null> => {
  const row = await prisma.tenants.findFirst({
    where: { tenantKey, status: NOT_DELETED },
    select: {
      tenantKey: true,
      tenantName: true,
      userlistTitle: true,
      status: true,
      staff: { select: { eppn: true, memo: true }, orderBy: { eppn: "asc" } },
    },
  });
  if (!row) {
    return null;
  }
  return {
    key: row.tenantKey,
    name: row.tenantName,
    userlistTitle: row.userlistTitle,
    status: row.status as AdminTenantDetail["status"],
    staff: row.staff,
  };
};

/** テナントを作る（使う状態で作る）。キーがすでにある（完全に削除したものを含む）ときは false */
export const createTenant = async (input: { key: string; name: string; userlistTitle: string }): Promise<boolean> => {
  try {
    await prisma.tenants.create({
      data: { tenantKey: input.key, tenantName: input.name, userlistTitle: input.userlistTitle, status: "active" },
    });
    return true;
  } catch (err) {
    if (isUniqueViolation(err)) {
      return false;
    }
    throw err;
  }
};

/** テナント名と学習者一覧のタイトルを変える。完全に削除した・存在しないキーは false */
export const updateTenant = async (tenantKey: string, input: { name: string; userlistTitle: string }): Promise<boolean> => {
  const result = await prisma.tenants.updateMany({
    where: { tenantKey, status: NOT_DELETED },
    data: { tenantName: input.name, userlistTitle: input.userlistTitle },
  });
  return result.count > 0;
};

/** 使う／使わないを切り替える。完全に削除した・存在しないキーは false */
export const setTenantStatus = async (tenantKey: string, status: "active" | "inactive"): Promise<boolean> => {
  const result = await prisma.tenants.updateMany({
    where: { tenantKey, status: NOT_DELETED },
    data: { status },
  });
  return result.count > 0;
};

export type PurgeResult = "purged" | "not_found" | "not_inactive";

/**
 * テナントを完全に削除する。使わない状態のテナントだけ。
 * 職員・トップの追加項目（見出しを消すとリンクも消える）・学習者・提出されたバッジを 1 つのトランザクションで消し、
 * テナントの行は status を deleted にして残す（キーを予約して、再び使わせない）。
 */
// 完全に削除のトランザクションの打ち切りまでの時間。提出されたバッジ（画像を含む）が多いテナントでも、打ち切られないようにする。
// nginx が応答を待つ時間（既定 60 秒）より短くする
const PURGE_TIMEOUT_MS = 50_000;

export const purgeTenant = async (tenantKey: string): Promise<PurgeResult> =>
  prisma.$transaction(async (tx) => {
    const tenant = await tx.tenants.findUnique({ where: { tenantKey }, select: { tenantId: true, status: true } });
    if (!tenant || tenant.status === "deleted") {
      return "not_found";
    }
    // 調べてから消すまでの間に「使う」に戻されても消さないよう、状態を条件にして先に deleted にする
    const marked = await tx.tenants.updateMany({
      where: { tenantId: tenant.tenantId, status: "inactive" },
      data: { status: "deleted" },
    });
    if (marked.count === 0) {
      return "not_inactive";
    }
    const where = { tenantId: tenant.tenantId };
    await tx.staff.deleteMany({ where });
    await tx.topLinkGroups.deleteMany({ where });
    await tx.users.deleteMany({ where });
    await tx.submittedBadges.deleteMany({ where });
    return "purged";
  }, { timeout: PURGE_TIMEOUT_MS });

export type StaffChangeResult = "ok" | "not_found" | "duplicate";

/**
 * 職員を足す。完全に削除した・存在しないテナントは not_found、すでに登録された eppn は duplicate。
 * テナントの行を更新してロックしてから足す。完全に削除と同時に走っても、削除のあとに職員の行が残らないようにするため
 * （完全に削除は、このトランザクションが終わるのを待ってから、職員を消す）
 */
export const addStaff = async (tenantKey: string, input: { eppn: string; memo: string }): Promise<StaffChangeResult> => {
  try {
    return await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenants.findFirst({ where: { tenantKey, status: NOT_DELETED }, select: { tenantId: true } });
      if (!tenant) {
        return "not_found";
      }
      const locked = await tx.tenants.updateMany({
        where: { tenantId: tenant.tenantId, status: NOT_DELETED },
        data: { updatedAt: new Date() },
      });
      if (locked.count === 0) {
        return "not_found";
      }
      await tx.staff.create({ data: { tenantId: tenant.tenantId, eppn: input.eppn, memo: input.memo } });
      return "ok";
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      return "duplicate";
    }
    throw err;
  }
};

/** 職員を消す。完全に削除した・存在しないテナント、登録されていない eppn は not_found */
export const removeStaff = async (tenantKey: string, eppn: string): Promise<Exclude<StaffChangeResult, "duplicate">> => {
  const tenant = await prisma.tenants.findFirst({ where: { tenantKey, status: NOT_DELETED }, select: { tenantId: true } });
  if (!tenant) {
    return "not_found";
  }
  const result = await prisma.staff.deleteMany({ where: { tenantId: tenant.tenantId, eppn } });
  return result.count > 0 ? "ok" : "not_found";
};
