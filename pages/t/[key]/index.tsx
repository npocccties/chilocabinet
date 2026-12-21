import React from "react";

import { TopPage } from "@/components/pages/TopPage";
import { TenantPage } from "@/components/TenantPage";
import { TenantPageProps, requireTenantPage } from "@/lib/auth";
import { AppHeader, AppPage } from "@/share/store/appState/main";

import type { GetServerSideProps, NextPage } from "next";

// テナントのトップ
const Page: NextPage<TenantPageProps> = (props) => (
  <TenantPage {...props} page={AppPage.TopPage} header={AppHeader.TopPage}>
    <TopPage />
  </TenantPage>
);

// URL のキーのテナントの職員だけが開ける
export const getServerSideProps: GetServerSideProps<TenantPageProps> = requireTenantPage;

export default Page;
