import React from "react";

import { Layout } from "@/components/Layout";
import { BadgeList } from "@/components/pages/BadgeList";
import { BadgeUserList } from "@/components/pages/BadgeUserList";
import { Dialog } from "@/components/pages/Dialog";
import { TopPage } from "@/components/pages/TopPage";
import { UserList } from "@/components/pages/UserList";
import { PageLoginUser, requireStaffPage } from "@/lib/auth";

import type { GetServerSideProps, NextPage } from "next";

type Props = {
  loginUser: PageLoginUser;
};

const Home: NextPage<Props> = ({ loginUser }) => {
  return (
    <Layout maxW="container.xl" loginUser={loginUser}>
      <TopPage />
      <UserList />
      <BadgeList />
      <BadgeUserList />
      <Dialog />
    </Layout>
  );
};

// 職員だけが開ける（未ログインはログインへ、職員でなければ「使う権限がない」画面へ）
export const getServerSideProps: GetServerSideProps<Props> = requireStaffPage;

export default Home;
