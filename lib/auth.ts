import { getAccess } from "@/lib/access";
import { loggerInfo, loggerWarn } from "@/lib/logger";
import { LoginUser, SESSION_COOKIE, verifyLoginJwt } from "@/lib/verifyJwt";

import type { GetServerSidePropsContext, GetServerSidePropsResult, NextApiHandler, NextApiRequest } from "next";

// 未ログインのときの送り先（学認・Orthros の SP がログインさせ、session_cookie を付けて戻す）
export const loginRedirectUrl = (): string => process.env.get_session_redirect_url || "/redirect";

// 画面に渡す、ログインした人の表示用の情報（eppn は渡さない）
export type PageLoginUser = {
  displayName: string;
};

const cookieOf = (req: { cookies?: Partial<Record<string, string>> }): string | undefined =>
  req.cookies?.[SESSION_COOKIE];

export const getLoginUser = async (req: { cookies?: Partial<Record<string, string>> }): Promise<LoginUser | null> =>
  verifyLoginJwt(cookieOf(req));

/**
 * 職員の画面の getServerSideProps で使う。
 * 未ログインならログインへ、職員でなければ「使う権限がない」画面へ送る。
 */
export const requireStaffPage = async (
  context: GetServerSidePropsContext,
): Promise<GetServerSidePropsResult<{ loginUser: PageLoginUser }>> => {
  const user = await getLoginUser(context.req);
  if (!user) {
    return { redirect: { destination: loginRedirectUrl(), permanent: false } };
  }
  const access = await getAccess(user.eppn);
  if (!access.isStaff) {
    loggerWarn(`access denied: page ${context.resolvedUrl} eppn=${user.eppn}`);
    return { redirect: { destination: "/forbidden", permanent: false } };
  }
  loggerInfo(`access: page ${context.resolvedUrl} eppn=${user.eppn}`);
  return { props: { loginUser: { displayName: user.displayName } } };
};

/**
 * 職員の画面の API の入口。未ログインは 401、職員でなければ 403 を返し、ハンドラーを呼ばない。
 * 誰が（eppn）どの API を呼んだかをログに残す。
 */
export const withStaffApi =
  (handler: NextApiHandler): NextApiHandler =>
  async (req, res) => {
    const user = await getLoginUser(req);
    if (!user) {
      return res.status(401).json({ error: { errorMessage: "ログインしていません" } });
    }
    const access = await getAccess(user.eppn);
    if (!access.isStaff) {
      loggerWarn(`access denied: api ${apiPathOf(req)} ${req.method} eppn=${user.eppn}`);
      return res.status(403).json({ error: { errorMessage: "使う権限がありません" } });
    }
    loggerInfo(`access: api ${apiPathOf(req)} ${req.method} eppn=${user.eppn}`);
    return handler(req, res);
  };

const apiPathOf = (req: NextApiRequest): string => (req.url ?? "").split("?")[0];
