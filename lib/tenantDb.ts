// テナントのデータを読み書きする関数。画面の API・提出の受け口からは、prisma を直接呼ばずに、ここだけを通す。
// どの関数もテナント（tenantId）を必ず受け取り、そのテナントの行だけを読み書きする
// （テナントどうしは独立したキャビネットとして扱い、互いのデータは見えない）。

import { createHash } from "crypto";

import { Prisma } from "@prisma/client";

import prisma from "@/lib/prisma";

export type TenantStatus = "active" | "inactive" | "deleted";

export type Tenant = {
  tenantId: number;
  tenantKey: string;
  tenantName: string;
  userlistTitle: string;
  status: TenantStatus;
};

const tenantSelect = {
  tenantId: true,
  tenantKey: true,
  tenantName: true,
  userlistTitle: true,
  status: true,
} as const;

// 画面・API の URL に入れる、提出されたバッジの短い名前（badge_class_id は URL なので、そのままでは入れない）
export const badgeKeyOf = (badgeClassId: string): string =>
  createHash("sha256").update(badgeClassId).digest("hex").slice(0, 16);

// 日本時間の今（今の表の日時は、日本時間の時刻をそのまま入れている）
const JST_OFFSET = 9 * 60 * 60 * 1000;
export const nowJst = (): Date => new Date(Date.now() + JST_OFFSET);

//<---- テナント ---->

/** キーでテナントを探す（状態は問わない）。なければ null */
export const findTenantByKey = async (tenantKey: string): Promise<Tenant | null> => {
  const tenant = await prisma.tenants.findUnique({ where: { tenantKey }, select: tenantSelect });
  return tenant ? (tenant as Tenant) : null;
};

/** eppn が職員として登録された、使う（active）テナント */
export const findActiveTenantsOfStaff = async (eppn: string): Promise<Tenant[]> => {
  const rows = await prisma.staff.findMany({
    where: { eppn, tenant: { status: "active" } },
    select: { tenant: { select: tenantSelect } },
    orderBy: { tenant: { tenantName: "asc" } },
  });
  return rows.map((row) => row.tenant as Tenant);
};

//<---- 学習者 ---->

/** 学習者の一覧と、提出はあるが学習者として登録されていない ID の一覧 */
// 学習者として登録されているかは、関連 userIDInfo の中身（userID）で絞る。
// submitted_badges から users への外部キーは張っていないので、Prisma の { is: null }／{ isNot: null } は使わない
// （Prisma は外部キーがあるものとして、提出の側の列が null かどうかだけを見てしまい、登録の有無で絞れない）
export const listLearners = async (tenantId: number) => {
  const [learners, unregistered] = await Promise.all([
    prisma.users.findMany({
      where: { tenantId },
      select: { userID: true, userName: true },
      orderBy: { userID: "asc" },
    }),
    prisma.submittedBadges.findMany({
      where: { tenantId, NOT: { userIDInfo: { userID: { not: "" } } } },
      select: { userID: true, userEMail: true, submittedAt: true },
      orderBy: [{ userID: "asc" }, { submittedAt: "asc" }],
      distinct: ["userID"],
    }),
  ]);
  return { learners, unregistered };
};

type Tx = Prisma.TransactionClient;

// 完全に削除のトランザクションの打ち切りまでの時間。提出されたバッジ（画像を含む）が多いテナントでも、打ち切られないようにする。
// nginx が応答を待つ時間（既定 60 秒）より短くする。1 つの問い合わせが長いときは、先に statement_timeout（lib/dbTimeout.ts）で止まる
export const PURGE_TIMEOUT_MS = 50_000;

// テナントの行をロックして書くトランザクションの打ち切りまでの時間（全体の上限）。
// ロックの待ち（最大 10 秒ほど。lib/dbTimeout.ts の lock_timeout で打ち切る）が加わるので、完全に削除より少し長くし、nginx の 60 秒よりは短くする
export const TENANT_WRITE_TIMEOUT_MS = PURGE_TIMEOUT_MS + 5_000;

/**
 * テナントの行を共有ロックして、使う（active）状態かを確かめる。書き込むトランザクションの最初に呼ぶ。
 * 入口で確かめてから書くまでの間に、テナントを使わないにされたり完全に削除されたりしても、消したはずのデータを残さないため。
 * 共有ロックは、書き込みどうし（提出どうし）では待たないが、テナントの状態の変更とは互いに待つ。
 * 状態の変更が先なら、ここで使わない・削除を読んで書かずに断り、ここが先なら、状態の変更はこの書き込みが終わるのを待つ
 * （そのあとの完全に削除で、この書き込みも消える）
 */
const lockActiveTenant = async (tx: Tx, tenantId: number): Promise<boolean> => {
  const rows = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM tenants WHERE tenant_id = ${tenantId} FOR SHARE`;
  return rows[0]?.status === "active";
};

/**
 * 学習者を置き換える（そのテナントの学習者だけを消して、入れ直す）。
 * テナントが使う状態でなくなっていたら、書かずに false を返す
 */
export const replaceLearners = async (tenantId: number, rows: { userID: string; userName: string }[]): Promise<boolean> => {
  const createdAt = nowJst();
  return prisma.$transaction(async (tx) => {
    if (!(await lockActiveTenant(tx, tenantId))) {
      return false;
    }
    await tx.users.deleteMany({ where: { tenantId } });
    await tx.users.createMany({ data: rows.map((row) => ({ tenantId, ...row, createdAt })) });
    return true;
  }, { timeout: TENANT_WRITE_TIMEOUT_MS });
};

/** 学習者として登録されているか（提出を受け付けるかの判定） */
export const isLearner = async (tenantId: number, userID: string): Promise<boolean> => {
  const learner = await prisma.users.findUnique({
    where: { tenantId_userID: { tenantId, userID } },
    select: { userID: true },
  });
  return learner != null;
};

//<---- 提出されたバッジ ---->

/** 提出されたバッジの集計（バッジごとの提出数と、学習者として登録された提出者の数） */
export const summarizeBadges = async (tenantId: number) => {
  const groups = await prisma.submittedBadges.groupBy({
    by: ["badgeClassId", "badgeName", "badgeIssuerName"],
    where: { tenantId },
    _count: { _all: true, userID: true },
    orderBy: [{ badgeIssuerName: "asc" }, { badgeName: "asc" }, { badgeClassId: "asc" }],
  });
  // 学習者として登録された提出者の数（同じ人の重なりは 1 人として数える）を、1 回の問い合わせでまとめて数える
  const registered = await prisma.submittedBadges.findMany({
    where: { tenantId, userIDInfo: { userID: { not: "" } } },
    select: { badgeClassId: true, userID: true },
    distinct: ["badgeClassId", "userID"],
  });
  const registeredCount = new Map<string, number>();
  for (const row of registered) {
    registeredCount.set(row.badgeClassId, (registeredCount.get(row.badgeClassId) ?? 0) + 1);
  }
  return groups.map((group) => ({
    ...group,
    badgeKey: badgeKeyOf(group.badgeClassId),
    _count: { ...group._count, userID: registeredCount.get(group.badgeClassId) ?? 0 },
  }));
};

/** 短い名前から、そのテナントの提出されたバッジの badge_class_id を探す。なければ null */
export const findBadgeClassIdByKey = async (tenantId: number, badgeKey: string): Promise<string | null> =>
  (await findBadgeClassIdsByKeys(tenantId, [badgeKey])).get(badgeKey) ?? null;

/** バッジの短い名前の並びから、そのテナントの badge_class_id を引く（読み出しは 1 回）。見つからない名前は、結果に入らない */
export const findBadgeClassIdsByKeys = async (tenantId: number, badgeKeys: string[]): Promise<Map<string, string>> => {
  const wanted = new Set(badgeKeys);
  const classes = await prisma.submittedBadges.findMany({
    where: { tenantId },
    select: { badgeClassId: true },
    distinct: ["badgeClassId"],
  });
  const found = new Map<string, string>();
  for (const { badgeClassId } of classes) {
    const badgeKey = badgeKeyOf(badgeClassId);
    if (wanted.has(badgeKey)) found.set(badgeKey, badgeClassId);
  }
  return found;
};

/** バッジごとの提出者（同じ人は最新の提出だけ）。学習者として登録されているかで分ける */
export const listBadgeSubmitters = async (tenantId: number, badgeClassId: string) => {
  const rows = await prisma.submittedBadges.findMany({
    where: { tenantId, badgeClassId },
    select: {
      userID: true,
      badgeName: true,
      userEMail: true,
      submittedAt: true,
      downloadedAt: true,
      userIDInfo: { select: { userName: true } },
    },
    orderBy: { submittedAt: "desc" },
    distinct: ["userID"],
  });
  return rows;
};

/**
 * CSV に書き出す提出者（学習者として登録された人だけ。同じ人は最新の提出だけ）。
 * 書き出したバッジの提出には、書き出した日時（downloadedAt）を付ける（今のとおり、登録のない提出者の行にも付ける）。
 */
export const exportBadgeSubmitters = async (tenantId: number, badgeClassIds: string[]) => {
  const downloadedAt = nowJst();
  // 選んだバッジ全部を 1 つのトランザクションで扱う（途中で失敗したときに、一部のバッジだけに日時が付かないように）
  const [, rows] = await prisma.$transaction([
    prisma.submittedBadges.updateMany({
      where: { tenantId, badgeClassId: { in: badgeClassIds } },
      data: { downloadedAt },
    }),
    prisma.submittedBadges.findMany({
      where: { tenantId, badgeClassId: { in: badgeClassIds }, userIDInfo: { userID: { not: "" } } },
      select: {
        badgeClassId: true,
        userID: true,
        userEMail: true,
        badgeName: true,
        badgeDescription: true,
        badgeIssuerName: true,
        badgeIssuedOn: true,
        downloadedAt: true,
      },
      orderBy: { submittedAt: "desc" },
      distinct: ["badgeClassId", "userID"],
    }),
  ]);
  // CSV の行は、選んだバッジの順に並べる（バッジの中は、新しい提出から）
  const order = new Map(badgeClassIds.map((id, index) => [id, index]));
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => (order.get(a.row.badgeClassId) ?? 0) - (order.get(b.row.badgeClassId) ?? 0) || a.index - b.index)
    .map(({ row }) => ({
      userID: row.userID,
      userEMail: row.userEMail,
      badgeName: row.badgeName,
      badgeDescription: row.badgeDescription,
      badgeIssuerName: row.badgeIssuerName,
      badgeIssuedOn: row.badgeIssuedOn,
      downloadedAt: row.downloadedAt,
    }));
};

/**
 * 提出を保存する（同じ人の同じバッジの前の提出は消す。どちらもそのテナントの中だけ）。
 * 検証の間にテナントが使う状態でなくなっていたら、書かずに "tenant_not_accepting" を返す
 */
export const saveSubmission = async (
  tenantId: number,
  data: Omit<Prisma.SubmittedBadgesUncheckedCreateInput, "tenantId" | "downloadedAt">,
) =>
  prisma.$transaction(async (tx) => {
    if (!(await lockActiveTenant(tx, tenantId))) {
      return "tenant_not_accepting" as const;
    }
    await tx.submittedBadges.deleteMany({ where: { tenantId, userID: data.userID, badgeClassId: data.badgeClassId } });
    return tx.submittedBadges.create({ data: { tenantId, ...data, downloadedAt: null } });
  }, { timeout: TENANT_WRITE_TIMEOUT_MS });

/** そのテナントの学習者と提出されたバッジを、全部消す */
export const clearTenantData = async (tenantId: number) => {
  await prisma.$transaction([
    prisma.users.deleteMany({ where: { tenantId } }),
    prisma.submittedBadges.deleteMany({ where: { tenantId } }),
  ]);
};

//<---- トップの追加項目 ---->

/** トップの追加項目（見出しと、その中のリンク。どちらも並び順のとおり） */
export const listTopLinks = async (tenantId: number) => {
  const groups = await prisma.topLinkGroups.findMany({
    where: { tenantId },
    select: {
      heading: true,
      links: { select: { label: true, url: true }, orderBy: [{ sortOrder: "asc" }, { linkId: "asc" }] },
    },
    // 並び順が同じ行（SQL で入れたものなど）でも、毎回同じ順にする
    orderBy: [{ sortOrder: "asc" }, { groupId: "asc" }],
  });
  return groups;
};
