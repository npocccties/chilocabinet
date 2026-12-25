import { createContext, useContext } from "react";

import type { PageTenant } from "@/lib/auth";

// テナントの画面の中で、URL のテナント（キー・名前・学習者一覧のタイトル）を部品に渡す
export const TenantContext = createContext<PageTenant | null>(null);

export const useTenant = (): PageTenant => {
  const tenant = useContext(TenantContext);
  if (!tenant) {
    throw new Error("useTenant はテナントの画面（TenantPage）の中だけで使えます");
  }
  return tenant;
};

// テナントの API の URL（/t/キー/api/v1/…）
export const tenantApiUrl = (tenant: PageTenant, path: string): string =>
  `/t/${encodeURIComponent(tenant.key)}/api/v1/${path}`;

// テナントの画面の URL（/t/キー/…）
export const tenantPageUrl = (tenant: PageTenant, path = ""): string =>
  `/t/${encodeURIComponent(tenant.key)}${path ? `/${path}` : ""}`;
