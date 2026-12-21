import React from "react";

import { BadgeList } from "@/components/pages/BadgeList";
import { TenantPage } from "@/components/TenantPage";
import { TenantPageProps, requireTenantPage } from "@/lib/auth";
import { AppHeader, AppPage } from "@/share/store/appState/main";

import type { GetServerSideProps, NextPage } from "next";

// バッジ提出状況の確認
const Page: NextPage<TenantPageProps> = (props) => (
  <TenantPage {...props} page={AppPage.BadgeList} header={AppHeader.BadgeList}>
    <BadgeList />
  </TenantPage>
);

// URL のキーのテナントの職員だけが開ける
export const getServerSideProps: GetServerSideProps<TenantPageProps> = requireTenantPage;

export default Page;
