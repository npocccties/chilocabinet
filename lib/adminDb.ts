// システム管理者の画面で使う、テナント・職員・トップの追加項目を管理する関数。管理の API からは、prisma を直接呼ばずに、ここだけを通す。
// システム管理者は、テナントのデータ（学習者・提出されたバッジ）を読まない。ここで触れるのは、完全に削除するときだけ。
// 完全に削除したテナント（status = 'deleted'）は、キーを予約するために行だけを残し、管理の画面にも出さない。

import { Prisma } from "@prisma/client";

import prisma from "@/lib/prisma";
import { PURGE_TIMEOUT_MS, TENANT_WRITE_TIMEOUT_MS } from "@/lib/tenantDb";

import type { TopLinkGroupInput } from "@/lib/adminInput";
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
  topLinks: TopLinkGroupInput[];
};

const NOT_DELETED = { in: ["active", "inactive"] };

// トップの追加項目を、表示の順に読む（見出しと、その中のリンク）
const TOP_LINKS_SELECT = {
  select: {
    heading: true,
    links: { select: { label: true, url: true }, orderBy: [{ sortOrder: "asc" }, { linkId: "asc" }] },
  },
  // 並び順が同じ行（SQL で入れたものなど）でも、毎回同じ順にする（読むたびに順が変わると、保存が 409 になり続ける）
  orderBy: [{ sortOrder: "asc" }, { groupId: "asc" }],
} satisfies Prisma.Tenants$topLinkGroupsArgs;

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
      topLinkGroups: TOP_LINKS_SELECT,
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
    topLinks: row.topLinkGroups,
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

export type UpdateResult = "ok" | "not_found" | "conflict";

/** conflict のときに画面に出す文 */
export const CONFLICT_MESSAGE = "ほかの管理者が先に変えていたため、保存しませんでした。最新の内容を確かめてから、もう一度保存してください";

/**
 * テナント名と学習者一覧のタイトルを変える。完全に削除した・存在しないキーは not_found。
 * 今の値が before と違う（ほかの管理者が先に変えた）ときは、上書きせずに conflict
 */
export const updateTenant = async (
  tenantKey: string,
  input: { name: string; userlistTitle: string; before: { name: string; userlistTitle: string } },
): Promise<UpdateResult> => {
  const result = await prisma.tenants.updateMany({
    where: { tenantKey, status: NOT_DELETED, tenantName: input.before.name, userlistTitle: input.before.userlistTitle },
    data: { tenantName: input.name, userlistTitle: input.userlistTitle },
  });
  if (result.count > 0) {
    return "ok";
  }
  const exists = await prisma.tenants.findFirst({ where: { tenantKey, status: NOT_DELETED }, select: { tenantId: true } });
  return exists ? "conflict" : "not_found";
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
    }, { timeout: TENANT_WRITE_TIMEOUT_MS });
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

// 送られた値のうち、文字列だけを使う（形の崩れた値は空にして、比べると違うものになる）
const textOrEmpty = (value: unknown): string => (typeof value === "string" ? value : "");

// 比べるために、追加項目を決まった形の文字列にする（余分な項目は落とす）
const topLinksKey = (groups: unknown): string =>
  JSON.stringify(
    (Array.isArray(groups) ? groups : []).map((group) => ({
      heading: textOrEmpty(group?.heading),
      links: (Array.isArray(group?.links) ? group.links : []).map((link: { label?: unknown; url?: unknown }) => ({
        label: textOrEmpty(link?.label),
        url: textOrEmpty(link?.url),
      })),
    })),
  );

/**
 * トップの追加項目を、送られた並びに置き換える（見出しとリンクを全部消して、並びの順に入れ直す）。
 * 完全に削除した・存在しないキーは not_found。今の追加項目が before と違う（ほかの管理者が先に変えた）ときは conflict。
 * テナントの行を排他ロックしてから読む・書く。置き換えどうしが重なっても、片方の変更を黙って消さないため。
 * 完全に削除とも互いに待つので、削除のあとに追加項目の行が残らない
 */
export const replaceTopLinks = async (
  tenantKey: string,
  input: { groups: TopLinkGroupInput[]; before: unknown },
): Promise<UpdateResult> =>
  prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ tenant_id: number }[]>`
      SELECT tenant_id FROM tenants WHERE tenant_key = ${tenantKey} AND status IN ('active', 'inactive') FOR UPDATE`;
    const tenantId = locked[0]?.tenant_id;
    if (tenantId === undefined) {
      return "not_found";
    }
    const current = await tx.topLinkGroups.findMany({ where: { tenantId }, ...TOP_LINKS_SELECT });
    if (topLinksKey(current) !== topLinksKey(input.before)) {
      return "conflict";
    }
    await tx.topLinkGroups.deleteMany({ where: { tenantId } });
    for (const [i, group] of input.groups.entries()) {
      await tx.topLinkGroups.create({
        data: {
          tenantId,
          heading: group.heading,
          sortOrder: i,
          links: { create: group.links.map((link, j) => ({ label: link.label, url: link.url, sortOrder: j })) },
        },
      });
    }
    return "ok";
  }, { timeout: TENANT_WRITE_TIMEOUT_MS });
