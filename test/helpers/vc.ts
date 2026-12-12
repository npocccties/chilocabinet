import { PassThrough } from "stream";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const pngitxt = require("png-itxt");

// 1x1 の透明な PNG（テスト用）
const BLANK_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+p5qgoAAAAABJRU5ErkJggg==";

/**
 * Open Badge のメタデータを iTXt（keyword: openbadges）に埋め込んだ PNG を、base64 で返す。
 * ウォレットが VC の credentialSubject.photo に入れる画像と同じ形。
 */
export const bakeOpenBadgePng = (metadata: unknown): Promise<string> =>
  new Promise((resolve, reject) => {
    const input = new PassThrough();
    const chunks: Buffer[] = [];
    input
      .pipe(pngitxt.set({ keyword: "openbadges", value: JSON.stringify(metadata) }))
      .on("data", (chunk: Buffer) => chunks.push(chunk))
      .on("end", () => resolve(Buffer.concat(chunks).toString("base64")))
      .on("error", reject);
    input.end(Buffer.from(BLANK_PNG_BASE64, "base64"));
  });

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

/**
 * 署名の部分はダミーの VC の JWT を作る（署名の検証はテスト側でモックする）。
 */
export const buildVcJwt = ({ email, photo, exp }: { email: string; photo: string; exp: number }) => {
  const header = { alg: "ES256K", typ: "JWT", kid: "did:web:wallet.example.org#key-1" };
  const payload = {
    iat: exp - 3600,
    exp,
    vc: { credentialSubject: { email, photo } },
  };
  return `${base64url(header)}.${base64url(payload)}.dummy-signature`;
};
