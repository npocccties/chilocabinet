import React from "react";

import { UserList } from "@/components/pages/UserList";
import { TenantPage } from "@/components/TenantPage";
import { TenantPageProps, requireTenantPage } from "@/lib/auth";
import { AppHeader, AppPage } from "@/share/store/appState/main";

import type { GetServerSideProps, NextPage } from "next";

// 提出はあるが、学習者として登録されていない ID
const Page: NextPage<TenantPageProps> = (props) => (
  <TenantPage {...props} page={AppPage.UserListNotApp} header={AppHeader.UserList}>
    <UserList />
  </TenantPage>
);

// URL のキーのテナントの職員だけが開ける
export const getServerSideProps: GetServerSideProps<TenantPageProps> = requireTenantPage;

export default Page;
