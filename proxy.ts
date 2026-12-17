import { NextResponse } from "next/server";

import { loginRedirectUrl } from "@/lib/auth";
import { SESSION_COOKIE, verifyLoginJwt } from "@/lib/verifyJwt";

import type { NextRequest } from "next/server";

// ログインしていなくても開けるもの
// - 提出の受け口：ウォレットのサーバーから呼ばれる（VC の署名とバッジの検証で守る）
// - ログアウト：cookie が切れていても、ログアウトの送り先へ移れるように
const PUBLIC_PATHS = ["/api/v1/submission_badge", "/logout"];

/**
 * 画面と API の前で、ログインしているか（session_cookie の JWT が正しいか）だけを確かめる。
 * 誰が何を使えるか（職員か、など）は、各画面の getServerSideProps と API の入口（lib/auth.ts）で判定する。
 *
 * proxy は守りの 1 つ目にすぎない。matcher で除くパス（/_next/ や、ドットを含むパス）は proxy を通らないので、
 * 画面と API を足すときは、必ず requireStaffPage・withStaffApi（またはそれに当たる確認）を通すこと。
 */
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PATHS.includes(pathname)) {
    return NextResponse.next();
  }

  const user = await verifyLoginJwt(req.cookies.get(SESSION_COOKIE)?.value);
  if (user) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: { errorMessage: "ログインしていません" } }, { status: 401 });
  }
  return NextResponse.redirect(new URL(loginRedirectUrl(), req.url));
}

export const config = {
  // Next.js の配信ファイルと、拡張子の付いた public のファイル（favicon など）は除く
  matcher: ["/((?!_next/|.*\\..*).*)"],
};
