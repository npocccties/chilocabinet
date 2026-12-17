import { SESSION_COOKIE } from "@/lib/verifyJwt";

import type { GetServerSideProps, NextPage } from "next";

// ログアウト：ほかのアプリ（ウォレットなど）と同じく、キャビネットの cookie を消して、
// 環境変数 logout_redirect_url のリンク先へ移る（未設定ならトップへ）
const Logout: NextPage = () => null;

export const getServerSideProps: GetServerSideProps = async (context) => {
  context.res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT`);
  return {
    redirect: { destination: process.env.logout_redirect_url || "/", permanent: false },
  };
};

export default Logout;
