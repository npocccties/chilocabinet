import { exportSPKI, generateKeyPair, SignJWT } from "jose";

// テスト用のログインの鍵。学認・Orthros の SP の代わりに、テストの中で JWT に署名する
type KeyPair = Awaited<ReturnType<typeof generateKeyPair>>;
let keyPair: KeyPair | undefined;

const getKeyPair = async (): Promise<KeyPair> => {
  if (!keyPair) {
    keyPair = await generateKeyPair("RS256", { extractable: true });
  }
  return keyPair;
};

// 環境変数 orthros_login_key_base64 に入れる形（PEM の SPKI を base64 にしたもの）
export const loginPublicKeyBase64 = async (): Promise<string> => {
  const { publicKey } = await getKeyPair();
  return Buffer.from(await exportSPKI(publicKey), "utf8").toString("base64");
};

type LoginClaims = { eppn?: unknown; displayName?: unknown };

// ログインの JWT を作る（expiresIn は jose の書き方。期限切れを作るときは過去の時刻を渡す）
export const signLoginJwt = async (
  claims: LoginClaims,
  options: { expiresIn?: string | number; privateKey?: CryptoKey } = {},
): Promise<string> => {
  const { privateKey } = await getKeyPair();
  return new SignJWT(claims as Record<string, unknown>)
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuedAt()
    .setExpirationTime(options.expiresIn ?? "1h")
    .sign(options.privateKey ?? privateKey);
};

// 期限（exp）のない JWT
export const signLoginJwtWithoutExp = async (claims: LoginClaims): Promise<string> => {
  const { privateKey } = await getKeyPair();
  return new SignJWT(claims as Record<string, unknown>)
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuedAt()
    .sign(privateKey);
};

// 署名のない JWT（alg: none）
export const unsignedLoginJwt = (claims: LoginClaims): string => {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${encode({ alg: "none", typ: "JWT" })}.${encode({ ...claims, exp })}.`;
};

// 公開鍵（PEM）を共通鍵にして HS256 で署名した JWT（アルゴリズムの取り違えを狙う攻撃）
export const hs256LoginJwtWithPublicKey = async (claims: LoginClaims): Promise<string> => {
  const pem = Buffer.from(await loginPublicKeyBase64(), "base64");
  return new SignJWT(claims as Record<string, unknown>)
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setExpirationTime("1h")
    .sign(new Uint8Array(pem));
};

// 別の鍵で署名した JWT（署名の誤りを試す）
export const signLoginJwtWithOtherKey = async (claims: LoginClaims): Promise<string> => {
  const other = await generateKeyPair("RS256");
  return signLoginJwt(claims, { privateKey: other.privateKey });
};
