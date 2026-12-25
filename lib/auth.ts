import { Access, getAccess, tenantOf } from "@/lib/access";
import { DB_TIMEOUT_MESSAGE, isDbTimeout } from "@/lib/dbTimeout";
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

// テナントの画面に渡す、テナントの表示用の情報（tenantId は渡さない）
export type PageTenant = {
  key: string;
  name: string;
  userlistTitle: string;
};

export type TenantPageProps = {
  loginUser: PageLoginUser;
  tenant: PageTenant;
  // 職員として見られるテナントの数（2 つ以上なら、上部のバーに「テナントを切り替える」を出す）
  tenantCount: number;
  // システム管理者なら、上部のバーにシステム管理者の画面へのリンクを出す
  isSystemAdmin: boolean;
};

/**
 * テナントの画面（/t/[key]/…）の getServerSideProps で使う。URL のキーのテナントの職員だけが開ける。
 * 未ログインならログインへ、そのテナントの職員でない・テナントが使わない／削除・存在しないキーは、どれも「使う権限がない」画面へ送る。
 */
export const requireTenantPage = async (
  context: GetServerSidePropsContext,
): Promise<GetServerSidePropsResult<TenantPageProps>> => {
  const user = await getLoginUser(context.req);
  if (!user) {
    return { redirect: { destination: loginRedirectUrl(), permanent: false } };
  }
  const access = await getAccess(user.eppn);
  const tenantKey = typeof context.params?.key === "string" ? context.params.key : "";
  const tenant = tenantOf(access, tenantKey);
  if (!tenant) {
    loggerWarn(`access denied: page ${pathOf(context.resolvedUrl)} eppn=${user.eppn}`);
    return { redirect: { destination: "/forbidden", permanent: false } };
  }
  loggerInfo(`access: page ${pathOf(context.resolvedUrl)} tenant=${tenant.tenantKey} eppn=${user.eppn}`);
  return {
    props: {
      loginUser: { displayName: user.displayName },
      tenant: { key: tenant.tenantKey, name: tenant.tenantName, userlistTitle: tenant.userlistTitle },
      tenantCount: access.tenants.length,
      isSystemAdmin: access.isSystemAdmin,
    },
  };
};

export type SelectTenantPageProps = {
  loginUser: PageLoginUser;
  tenants: { key: string; name: string }[];
  isSystemAdmin: boolean;
};

/**
 * テナントを選ぶ画面（/）の getServerSideProps で使う。
 * 職員として見られるテナントが 1 つならそのトップへ、0 ならシステム管理者は /admin へ、どちらでもなければ「使う権限がない」画面へ送る。
 * 2 つ以上なら、選ぶ画面を出す。
 */
export const selectTenantPage = async (
  context: GetServerSidePropsContext,
): Promise<GetServerSidePropsResult<SelectTenantPageProps>> => {
  const user = await getLoginUser(context.req);
  if (!user) {
    return { redirect: { destination: loginRedirectUrl(), permanent: false } };
  }
  const access = await getAccess(user.eppn);
  if (access.tenants.length === 1) {
    return { redirect: { destination: `/t/${access.tenants[0].tenantKey}`, permanent: false } };
  }
  if (access.tenants.length === 0) {
    if (access.isSystemAdmin) {
      return { redirect: { destination: "/admin", permanent: false } };
    }
    loggerWarn(`access denied: page / eppn=${user.eppn}`);
    return { redirect: { destination: "/forbidden", permanent: false } };
  }
  loggerInfo(`access: page / eppn=${user.eppn}`);
  return {
    props: {
      loginUser: { displayName: user.displayName },
      tenants: access.tenants.map((tenant) => ({ key: tenant.tenantKey, name: tenant.tenantName })),
      isSystemAdmin: access.isSystemAdmin,
    },
  };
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
    let tenant: Tenant | null;
    try {
      tenant = tenantOf(await getAccess(user.eppn), tenantKey);
    } catch (err) {
      return respondApiError(res, `api access check error: ${apiPathOf(req)} ${req.method} eppn=${user.eppn}`, err);
    }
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
      return respondApiError(res, `api error: ${apiPathOf(req)} ${req.method} tenant=${tenant.tenantKey}`, err);
    }
  };

export type AdminPageProps = {
  loginUser: PageLoginUser;
  // 職員としても見られるテナントがあれば、上部のバーに職員の画面へのリンクを出す
  hasStaffTenants: boolean;
};

/**
 * システム管理者の画面（/admin/…）の getServerSideProps で使う。システム管理者だけが開ける。
 * 未ログインならログインへ、システム管理者でなければ「使う権限がない」画面へ送る。
 */
export const requireSystemAdminPage = async (
  context: GetServerSidePropsContext,
): Promise<GetServerSidePropsResult<AdminPageProps>> => {
  const user = await getLoginUser(context.req);
  if (!user) {
    return { redirect: { destination: loginRedirectUrl(), permanent: false } };
  }
  const access = await getAccess(user.eppn);
  if (!access.isSystemAdmin) {
    loggerWarn(`access denied: page ${pathOf(context.resolvedUrl)} eppn=${user.eppn}`);
    return { redirect: { destination: "/forbidden", permanent: false } };
  }
  loggerInfo(`access: page ${pathOf(context.resolvedUrl)} admin eppn=${user.eppn}`);
  return {
    props: {
      loginUser: { displayName: user.displayName },
      hasStaffTenants: access.tenants.length > 0,
    },
  };
};

export type SystemAdminApiHandler = (req: NextApiRequest, res: NextApiResponse, adminEppn: string) => unknown | Promise<unknown>;

/**
 * システム管理者の画面の API（/api/admin/…）の入口。システム管理者だけが呼べる。
 * - 未ログインは 401、システム管理者でなければ 403、想定外のメソッドは 405
 * - GET 以外は、Content-Type が application/json の送信だけを受ける（415）。ほかのサイトのフォームから、管理の操作を送らせないため
 * 誰が（eppn）どの API を呼んだかをログに残す。何を変えたかは、各 API でログに残す。
 */
export const withSystemAdminApi =
  (methods: string[], handler: SystemAdminApiHandler): NextApiHandler =>
  async (req, res) => {
    const user = await getLoginUser(req);
    if (!user) {
      return res.status(401).json({ error: { errorMessage: "ログインしていません" } });
    }
    let access: Access;
    try {
      access = await getAccess(user.eppn);
    } catch (err) {
      return respondApiError(res, `api access check error: ${apiPathOf(req)} ${req.method} eppn=${user.eppn}`, err);
    }
    if (!access.isSystemAdmin) {
      loggerWarn(`access denied: api ${apiPathOf(req)} ${req.method} eppn=${user.eppn}`);
      return res.status(403).json({ error: { errorMessage: "使う権限がありません" } });
    }
    if (!methods.includes(req.method ?? "")) {
      res.setHeader("Allow", methods.join(", "));
      return res.status(405).json({ error: { errorMessage: "使えないメソッドです" } });
    }
    if (req.method !== "GET" && !isJsonRequest(req)) {
      return res.status(415).json({ error: { errorMessage: "Content-Type は application/json にしてください" } });
    }
    loggerInfo(`access: api ${apiPathOf(req)} ${req.method} admin eppn=${user.eppn}`);
    try {
      return await handler(req, res, access.eppn);
    } catch (err) {
      return respondApiError(res, `api error: ${apiPathOf(req)} ${req.method} admin eppn=${user.eppn}`, err);
    }
  };

/** Content-Type が application/json か（charset などの付け足しは問わない） */
export const isJsonRequest = (req: NextApiRequest): boolean =>
  (req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase() === "application/json";

/** API で例外が起きたときの応答。DB の待ちの時間切れは 503、ほかは 500。例外の中身は応答に返さず、ログにだけ出す */
const respondApiError = (res: NextApiResponse, logMessage: string, err: unknown): void => {
  loggerError(logMessage, err);
  if (isDbTimeout(err)) {
    return res.status(503).json({ error: { errorMessage: DB_TIMEOUT_MESSAGE } });
  }
  return res.status(500).json({ error: { errorMessage: "サーバーで問題が起きました" } });
};

const pathOf = (url: string | undefined): string => (url ?? "").split("?")[0];
const apiPathOf = (req: NextApiRequest): string => pathOf(req.url);
