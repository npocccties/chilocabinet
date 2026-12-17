import { importSPKI, jwtVerify } from "jose";

import { loggerError, loggerWarn } from "@/lib/logger";

// ログインした人。学認・Orthros の SP が出す JWT（cookie の session_cookie）から取り出す
export type LoginUser = {
  eppn: string;
  displayName: string;
};

export const SESSION_COOKIE = "session_cookie";

// 鍵の設定の誤りは、リクエストのたびにログに出すと溢れるので、起動してから 1 回だけ出す
let keyErrorLogged = false;
const logKeyErrorOnce = (message: string) => {
  if (keyErrorLogged) return;
  keyErrorLogged = true;
  loggerError(message);
};

// 公開鍵は、環境変数の値ごとに 1 回だけ読み込む（リクエストのたびに読み直さない）
let cachedKey: { source: string; key: Promise<CryptoKey> } | undefined;

const publicKeyOf = (keyBase64: string): Promise<CryptoKey> => {
  if (!cachedKey || cachedKey.source !== keyBase64) {
    const key = importSPKI(Buffer.from(keyBase64, "base64").toString("utf8"), "RS256");
    // 読み込みに失敗した鍵は覚えておかない（設定を直したら読み直せるように）
    key.catch(() => {
      if (cachedKey?.key === key) cachedKey = undefined;
    });
    cachedKey = { source: keyBase64, key };
  }
  return cachedKey.key;
};

/**
 * ログインの JWT を確かめ、ログインした人を返す。
 * 署名（RS256 だけ。公開鍵は環境変数 orthros_login_key_base64 の base64 の SPKI）・期限（入っていれば）・
 * eppn のどれかが正しくなければ null を返す。JWT の中身（氏名など）はログに出さない。
 */
export const verifyLoginJwt = async (token: string | undefined): Promise<LoginUser | null> => {
  if (!token) return null;

  const keyBase64 = process.env.orthros_login_key_base64;
  if (!keyBase64) {
    logKeyErrorOnce("ログインの公開鍵（orthros_login_key_base64）が設定されていません");
    return null;
  }

  let publicKey: CryptoKey;
  try {
    publicKey = await publicKeyOf(keyBase64);
  } catch {
    logKeyErrorOnce("ログインの公開鍵（orthros_login_key_base64）を読み込めません。PEM の SPKI を base64 にした値か確かめてください");
    return null;
  }

  try {
    // 期限（exp）は、入っていれば確かめる（切れていれば断る）。
    // 学認・Orthros の SP が今出す JWT には期限がないので、ポータル・ウォレットと同じく、期限のない JWT も受け付ける。
    // SP が期限を入れるようになったら、requiredClaims: ["exp"] を足して必須に戻す（3 つのアプリをそろえて）
    const { payload } = await jwtVerify(token, publicKey, { algorithms: ["RS256"] });
    const eppn = typeof payload.eppn === "string" ? payload.eppn.trim() : "";
    if (!eppn) {
      loggerWarn("ログインの JWT に eppn がありません");
      return null;
    }
    const displayName = typeof payload.displayName === "string" ? payload.displayName : "";
    return { eppn, displayName };
  } catch (err) {
    // 断った理由だけを残す（jose の誤りの種類と文。JWT の中身の値は含まれない）
    const code = (err as { code?: string })?.code ?? "unknown";
    loggerWarn(`ログインの JWT を受け付けませんでした: ${code} ${(err as Error)?.message ?? ""}`);
    return null;
  }
};
