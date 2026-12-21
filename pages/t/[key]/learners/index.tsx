import React from "react";

import { UserList } from "@/components/pages/UserList";
import { TenantPage } from "@/components/TenantPage";
import { TenantPageProps, requireTenantPage } from "@/lib/auth";
import { AppHeader, AppPage } from "@/share/store/appState/main";

import type { GetServerSideProps, NextPage } from "next";

// 学習者の設定
const Page: NextPage<TenantPageProps> = (props) => (
  <TenantPage {...props} page={AppPage.UserList} header={AppHeader.UserList}>
    <UserList />
  </TenantPage>
);

// URL のキーのテナントの職員だけが開ける
export const getServerSideProps: GetServerSideProps<TenantPageProps> = requireTenantPage;

export default Page;
