import { getAccess, tenantOf } from "@/lib/access";
import { loggerError, loggerInfo, loggerWarn } from "@/lib/logger";
import { loginRedirectUrl } from "@/lib/loginUrl";
import { Tenant } from "@/lib/tenantDb";
import { LoginUser, SESSION_COOKIE, verifyLoginJwt } from "@/lib/verifyJwt";

import type {
  GetServerSidePropsContext,
  GetServerSidePropsResult,
  NextApiHandler,
  NextApiRequest,
  NextApiResponse,
} from "next";

export { loginRedirectUrl };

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
 * 未ログインならログインへ、どのテナントの職員でもなければ「使う権限がない」画面へ送る。
 * （テナントごとの画面の URL は、次の段階で入れる。それまでは、どれかのテナントの職員なら開ける）
 */
export const requireStaffPage = async (
  context: GetServerSidePropsContext,
): Promise<GetServerSidePropsResult<{ loginUser: PageLoginUser }>> => {
  const user = await getLoginUser(context.req);
  if (!user) {
    return { redirect: { destination: loginRedirectUrl(), permanent: false } };
  }
  const access = await getAccess(user.eppn);
  if (access.tenants.length === 0) {
    loggerWarn(`access denied: page ${pathOf(context.resolvedUrl)} eppn=${user.eppn}`);
    return { redirect: { destination: "/forbidden", permanent: false } };
  }
  loggerInfo(`access: page ${pathOf(context.resolvedUrl)} eppn=${user.eppn}`);
  return { props: { loginUser: { displayName: user.displayName } } };
};

export type TenantApiHandler = (req: NextApiRequest, res: NextApiResponse, tenant: Tenant) => unknown | Promise<unknown>;

/**
 * テナントの API（/api/t/[key]/v1/…）の入口。URL のキーのテナントの職員だけが呼べる。
 * - 未ログインは 401
 * - そのテナントの職員でない・テナントが使わない／削除・存在しないキーは、どれも同じ 403（応答を分けると、ほかのテナントがあるかどうかが分かるため）
 * - 想定外のメソッドは 405
 * 誰が（eppn）どのテナントのどの API を呼んだかをログに残す。
 */
export const withTenantApi =
  (methods: string[], handler: TenantApiHandler): NextApiHandler =>
  async (req, res) => {
    const user = await getLoginUser(req);
    if (!user) {
      return res.status(401).json({ error: { errorMessage: "ログインしていません" } });
    }
    const tenantKey = typeof req.query.key === "string" ? req.query.key : "";
    const tenant = tenantOf(await getAccess(user.eppn), tenantKey);
    if (!tenant) {
      loggerWarn(`access denied: api ${apiPathOf(req)} ${req.method} eppn=${user.eppn}`);
      return res.status(403).json({ error: { errorMessage: "使う権限がありません" } });
    }
    if (!methods.includes(req.method ?? "")) {
      res.setHeader("Allow", methods.join(", "));
      return res.status(405).json({ error: { errorMessage: "使えないメソッドです" } });
    }
    loggerInfo(`access: api ${apiPathOf(req)} ${req.method} tenant=${tenant.tenantKey} eppn=${user.eppn}`);
    try {
      return await handler(req, res, tenant);
    } catch (err) {
      // 例外の中身は応答に返さず、ログにだけ出す
      loggerError(`api error: ${apiPathOf(req)} ${req.method} tenant=${tenant.tenantKey}`, err);
      return res.status(500).json({ error: { errorMessage: "サーバーで問題が起きました" } });
    }
  };

const pathOf = (url: string | undefined): string => (url ?? "").split("?")[0];
const apiPathOf = (req: NextApiRequest): string => pathOf(req.url);
