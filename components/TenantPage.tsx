import React, { useLayoutEffect, useState } from "react";

import { Layout } from "@/components/Layout";
import { Dialog } from "@/components/pages/Dialog";
import { TenantContext } from "@/components/TenantContext";
import { AppEvent, useAppState_Page } from "@/share/store/appState/main";
import { setCurrentRoute } from "@/share/store/appState/route";

import type { TenantPageProps } from "@/lib/auth";

type Props = TenantPageProps & {
  // この URL で出す画面（今の部品は、画面の状態の page を見て、自分を出すかを決める）
  page: string;
  header: string;
  // 画面に渡す値（バッジの短い名前など）
  param?: string | null;
  children: React.ReactNode;
};

// 画面の枠を作るたびに増やす番号（同じ URL にあとで戻ってきたときも、前に頼んだ通信の応答と区別するため）
let mountSeq = 0;

/**
 * テナントの画面の共通の枠。URL を移ったときに、画面の状態を、その URL の画面にそろえる。
 * 画面の切り替えは URL の移動で行い、画面の状態は、通信中の操作の止め（lock）とダイアログのために使う。
 */
export const TenantPage: React.FC<Props> = ({ loginUser, tenant, tenantCount, isSystemAdmin, page, header, param = null, children }) => {
  const [statePage, setStatePage] = useAppState_Page();
  const routeId = `${tenant.key}|${page}|${param ?? ""}`;
  const [mountId] = useState(() => ++mountSeq);
  // 通信の応答を書くかを確かめるときの印（URL と、この枠を作った回）
  const routeToken = `${routeId}#${mountId}`;

  // 描画の前にそろえる（移った直後に、何も出ない画面を一瞬見せないため）。
  // 下の後片付けも同じ useLayoutEffect にする（あとから動くと、次の画面の記録を消してしまう）
  useLayoutEffect(() => {
    // トップは、操作を止めて待つ通信をしない（追加項目は、画面を使える状態のまま読む）。それ以外は、開いたときに一覧を読む
    const opensWithFetch = page !== "TopPage";
    setCurrentRoute(routeToken);
    setStatePage({
      route: routeToken,
      header,
      page,
      param,
      event: opensWithFetch ? AppEvent.OpenPage : null,
      lock: opensWithFetch,
    });
  }, [routeToken, header, page, param, setStatePage]);

  // テナントの画面を離れたら（テナントを選ぶ画面などへ移ったら）、URL の記録を消す。
  // 戻ってきたときに、前に読んだ一覧を、読み直す前に出さないため。
  // 通信中の操作の止め（lock）も外す（離れたあとの応答は捨てるので、ここで外さないと、上部のバーのリンクが押せないまま残る）
  useLayoutEffect(
    () => () => {
      setCurrentRoute(null);
      setStatePage((state) => ({ ...state, route: null, event: null, lock: false }));
    },
    [setStatePage],
  );

  return (
    <TenantContext.Provider value={tenant}>
      <Layout maxW="container.xl" loginUser={loginUser} tenant={tenant} tenantCount={tenantCount} isSystemAdmin={isSystemAdmin}>
        {/* 画面の状態をこの URL にそろえるまでは、前の画面（前のテナント）のデータを出さない */}
        {/* URL ごとに部品を作り直し、部品の中の状態（選んだ行など）を持ち越さない */}
        {statePage.route === routeToken && <React.Fragment key={`content:${routeId}`}>{children}</React.Fragment>}
        {/* URL を移ったら、ダイアログを作り直す（ブラウザの戻る・進むで、前の画面のダイアログを残さない）。 */}
        {/* 状態をそろえる前に出すと、前の画面の「ダイアログを出す」を読んで開いてしまうので、中身と同じく待つ */}
        {statePage.route === routeToken && <Dialog key={`dialog:${routeId}`} />}
      </Layout>
    </TenantContext.Provider>
  );
};
