import { useRouter } from "next/router";
import React from "react";

import { BadgeUserList } from "@/components/pages/BadgeUserList";
import { TenantPage } from "@/components/TenantPage";
import { TenantPageProps, requireTenantPage } from "@/lib/auth";
import { AppHeader, AppPage } from "@/share/store/appState/main";

import type { GetServerSideProps, NextPage } from "next";

// バッジごとの提出者（URL の [badge] は、提出されたバッジの短い名前）
const Page: NextPage<TenantPageProps> = (props) => {
  const router = useRouter();
  const badgeKey = typeof router.query.badge === "string" ? router.query.badge : null;
  return (
    <TenantPage {...props} page={AppPage.BadgeUserList} header={AppHeader.BadgeList} param={badgeKey}>
      <BadgeUserList />
    </TenantPage>
  );
};

// URL のキーのテナントの職員だけが開ける
export const getServerSideProps: GetServerSideProps<TenantPageProps> = requireTenantPage;

export default Page;
