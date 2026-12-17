import { importSPKI, jwtVerify } from "jose";

import { loggerError } from "@/lib/logger";

// ログインした人。学認・Orthros の SP が出す JWT（cookie の session_cookie）から取り出す
export type LoginUser = {
  eppn: string;
  displayName: string;
};

export const SESSION_COOKIE = "session_cookie";

/**
 * ログインの JWT を確かめ、ログインした人を返す。
 * 署名（RS256、公開鍵は環境変数 orthros_login_key_base64 の base64 の SPKI）・期限・eppn のどれかが
 * 正しくなければ null を返す。JWT の中身（氏名など）はログに出さない。
 */
export const verifyLoginJwt = async (token: string | undefined): Promise<LoginUser | null> => {
  if (!token) return null;

  const keyBase64 = process.env.orthros_login_key_base64;
  if (!keyBase64) {
    loggerError("ログインの公開鍵（orthros_login_key_base64）が設定されていません");
    return null;
  }

  try {
    const publicKey = await importSPKI(Buffer.from(keyBase64, "base64").toString("utf8"), "RS256");
    const { payload } = await jwtVerify(token, publicKey, { algorithms: ["RS256"] });
    const eppn = typeof payload.eppn === "string" ? payload.eppn.trim() : "";
    if (!eppn) return null;
    const displayName = typeof payload.displayName === "string" ? payload.displayName : "";
    return { eppn, displayName };
  } catch {
    return null;
  }
};
