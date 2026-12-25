import { NextResponse } from "next/server";

import { loginRedirectUrl } from "@/lib/loginUrl";
import { SESSION_COOKIE, verifyLoginJwt } from "@/lib/verifyJwt";

import type { NextRequest } from "next/server";

// ログインしていなくても開けるもの
// - 提出の受け口（テナントごと）：ウォレットのサーバーから呼ばれる（VC の署名とバッジの検証で守る）
// - ログアウト：cookie が切れていても、ログアウトの送り先へ移れるように
const PUBLIC_PATHS = ["/logout"];
// proxy は振り分け（next.config.js の rewrites）の前の URL を見るので、ウォレットが呼ぶ /t/キー/api/v1/… の形だけを通す。
// 振り分け先の /api/t/キー/v1/… を外から直接呼ぶ道は、ログインなしでは通さない（nginx の回数の制限を分けているのも /t/… の形だけ）
const SUBMISSION_PATH = /^\/t\/[^/]+\/api\/v1\/submission_badge$/;
// API（JSON を返すもの）。ログインしていなければ、画面のように送り直さず 401 を返す
const API_PATH = /^\/(api\/|t\/[^/]+\/api\/)/;

/**
 * 画面と API の前で、ログインしているか（session_cookie の JWT が正しいか）だけを確かめる。
 * 誰が何を使えるか（職員か、など）は、各画面の getServerSideProps と API の入口（lib/auth.ts）で判定する。
 *
 * proxy は守りの 1 つ目にすぎない。matcher で除くパス（/_next/ や、ドットを含むパス）は proxy を通らないので、
 * 画面と API を足すときは、必ず requireTenantPage・selectTenantPage・withTenantApi（またはそれに当たる確認）を通すこと。
 */
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PATHS.includes(pathname) || SUBMISSION_PATH.test(pathname)) {
    return NextResponse.next();
  }

  const user = await verifyLoginJwt(req.cookies.get(SESSION_COOKIE)?.value);
  if (user) {
    return NextResponse.next();
  }

  if (API_PATH.test(pathname)) {
    return NextResponse.json({ error: { errorMessage: "ログインしていません" } }, { status: 401 });
  }
  return NextResponse.redirect(new URL(loginRedirectUrl(), req.url));
}

export const config = {
  // Next.js の配信ファイルと、拡張子の付いた public のファイル（favicon など）は除く
  matcher: ["/((?!_next/|.*\\..*).*)"],
};
