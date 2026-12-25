// 「この人は何を使えるか」の判定。画面・API のどこからも、ここだけを通して判定する。
//
// - システム管理者：環境変数 system_admin_eppns の eppn（カンマ区切り）。テナント・職員・追加項目を管理する。
//   テナントのデータ（学習者・提出されたバッジ）は見られない
// - 職員：DB の staff 表に登録された eppn。登録されたテナントのうち、使う（active）テナントのデータだけを見られる

import { findActiveTenantsOfStaff, Tenant } from "@/lib/tenantDb";

export type Access = {
  eppn: string;
  isSystemAdmin: boolean;
  // 職員として見られるテナント（使う状態のものだけ）
  tenants: Tenant[];
};

const parseEppnList = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");

export const getAccess = async (eppn: string): Promise<Access> => {
  const target = eppn.trim();
  if (target === "") {
    return { eppn: target, isSystemAdmin: false, tenants: [] };
  }
  return {
    eppn: target,
    isSystemAdmin: parseEppnList(process.env.system_admin_eppns).includes(target),
    tenants: await findActiveTenantsOfStaff(target),
  };
};

/** 職員として、そのキーのテナントを見られるか。見られればそのテナント、見られなければ null */
export const tenantOf = (access: Access, tenantKey: string): Tenant | null =>
  access.tenants.find((tenant) => tenant.tenantKey === tenantKey) ?? null;
