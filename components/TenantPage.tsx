import React, { useEffect } from "react";

import { Layout } from "@/components/Layout";
import { Dialog } from "@/components/pages/Dialog";
import { TenantContext } from "@/components/TenantContext";
import { AppEvent, useAppState_Page } from "@/share/store/appState/main";

import type { TenantPageProps } from "@/lib/auth";

type Props = TenantPageProps & {
  // この URL で出す画面（今の部品は、画面の状態の page を見て、自分を出すかを決める）
  page: string;
  header: string;
  // 画面に渡す値（バッジの短い名前など）
  param?: string | null;
  children: React.ReactNode;
};

/**
 * テナントの画面の共通の枠。URL を移ったときに、画面の状態を、その URL の画面にそろえる。
 * 画面の切り替えは URL の移動で行い、画面の状態は、通信中の操作の止め（lock）とダイアログのために使う。
 */
export const TenantPage: React.FC<Props> = ({ loginUser, tenant, tenantCount, page, header, param = null, children }) => {
  const [statePage, setStatePage] = useAppState_Page();
  const routeId = `${tenant.key}|${page}|${param ?? ""}`;

  useEffect(() => {
    // トップは通信しない。それ以外は、開いたときに一覧を読む
    const opensWithFetch = page !== "TopPage";
    setStatePage({
      route: routeId,
      header,
      page,
      param,
      event: opensWithFetch ? AppEvent.OpenPage : null,
      lock: opensWithFetch,
    });
  }, [routeId, header, page, param, setStatePage]);

  return (
    <TenantContext.Provider value={tenant}>
      <Layout maxW="container.xl" loginUser={loginUser} tenant={tenant} tenantCount={tenantCount}>
        {/* 画面の状態をこの URL にそろえるまでは、前の画面（前のテナント）のデータを出さない */}
        {statePage.route === routeId && children}
        <Dialog />
      </Layout>
    </TenantContext.Provider>
  );
};
