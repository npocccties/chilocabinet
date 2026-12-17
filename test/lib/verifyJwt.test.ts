import { verifyLoginJwt } from "@/lib/verifyJwt";
import {
  hs256LoginJwtWithPublicKey,
  loginPublicKeyBase64,
  signLoginJwt,
  signLoginJwtWithOtherKey,
  signLoginJwtWithoutExp,
  unsignedLoginJwt,
} from "@/test/helpers/login";

jest.mock("@/lib/logger", () => ({
  loggerError: jest.fn(),
  loggerWarn: jest.fn(),
  loggerInfo: jest.fn(),
  loggerDebug: jest.fn(),
}));

const OLD_ENV = process.env;

beforeEach(async () => {
  process.env = { ...OLD_ENV, orthros_login_key_base64: await loginPublicKeyBase64() };
});

afterAll(() => {
  process.env = OLD_ENV;
});

describe("verifyLoginJwt", () => {
  test("正しい JWT から eppn と displayName を取り出す（eppn の前後の空白は除く）", async () => {
    const token = await signLoginJwt({ eppn: " staff1@example.org ", displayName: "テスト 職員" });

    await expect(verifyLoginJwt(token)).resolves.toEqual({ eppn: "staff1@example.org", displayName: "テスト 職員" });
  });

  test("displayName がなくても、eppn があればログインとみなす", async () => {
    const token = await signLoginJwt({ eppn: "staff1@example.org" });

    await expect(verifyLoginJwt(token)).resolves.toEqual({ eppn: "staff1@example.org", displayName: "" });
  });

  test("cookie がない・期限切れ・署名の誤り・壊れた値・eppn がないときは null", async () => {
    await expect(verifyLoginJwt(undefined)).resolves.toBeNull();
    await expect(verifyLoginJwt(await signLoginJwt({ eppn: "staff1@example.org" }, { expiresIn: 0 }))).resolves.toBeNull();
    await expect(verifyLoginJwt(await signLoginJwtWithOtherKey({ eppn: "staff1@example.org" }))).resolves.toBeNull();
    await expect(verifyLoginJwt("not-a-jwt")).resolves.toBeNull();
    await expect(verifyLoginJwt(await signLoginJwt({ displayName: "テスト 職員" }))).resolves.toBeNull();
    await expect(verifyLoginJwt(await signLoginJwt({ eppn: 123 }))).resolves.toBeNull();
  });

  test("期限（exp）のない JWT も受け付ける（学認・Orthros の SP が今出す JWT には期限がないため。ポータル・ウォレットと同じ）", async () => {
    await expect(verifyLoginJwt(await signLoginJwtWithoutExp({ eppn: "staff1@example.org" }))).resolves.toEqual({
      eppn: "staff1@example.org",
      displayName: "",
    });
  });

  test("RS256 以外（署名なしの alg: none、公開鍵を共通鍵にした HS256）は受け付けない", async () => {
    await expect(verifyLoginJwt(unsignedLoginJwt({ eppn: "staff1@example.org" }))).resolves.toBeNull();
    await expect(verifyLoginJwt(await hs256LoginJwtWithPublicKey({ eppn: "staff1@example.org" }))).resolves.toBeNull();
  });

  test("公開鍵の値が壊れていれば null（ログに原因を出す）", async () => {
    const token = await signLoginJwt({ eppn: "staff1@example.org" });
    process.env.orthros_login_key_base64 = Buffer.from("not a key").toString("base64");

    await expect(verifyLoginJwt(token)).resolves.toBeNull();
  });

  test("公開鍵が設定されていなければ null", async () => {
    const token = await signLoginJwt({ eppn: "staff1@example.org" });
    delete process.env.orthros_login_key_base64;

    await expect(verifyLoginJwt(token)).resolves.toBeNull();
  });
});
