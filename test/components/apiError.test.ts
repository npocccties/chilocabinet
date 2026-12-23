import { errorMessageOf, writeFailureOf } from "@/components/apiError";

const httpError = (status: number, data?: unknown) =>
  Object.assign(new Error("x"), { isAxiosError: true, response: { status, data } });

describe("errorMessageOf（API の失敗から画面に出す文を取り出す）", () => {
  test("API が返した文があれば、それを出す", () => {
    expect(errorMessageOf(httpError(503, { error: { errorMessage: "時間内に終わりませんでした" } }))).toBe("時間内に終わりませんでした");
  });

  test("プログラム向けの文（msg）は出さず、番号だけを出す", () => {
    expect(errorMessageOf(httpError(400, { msg: "ERROR: param is invalid" }))).toBe("うまくいきませんでした（400）");
  });

  test("ログインが切れていれば、読み込み直すよう伝える", () => {
    expect(errorMessageOf(httpError(401, { error: { errorMessage: "ログインしていません" } }))).toContain("読み込み直してください");
  });

  test.each([
    ["nginx の時間切れ（504）", httpError(504, "<html></html>")],
    ["応答がまったく返らない", Object.assign(new Error("timeout"), { isAxiosError: true, code: "ECONNABORTED" })],
  ])("%s ときは、失敗とは言い切らず、結果を確かめるよう伝える", (_label, err) => {
    expect(errorMessageOf(err)).toBe("時間内に応答がありませんでした。画面を読み込み直して、結果を確かめてください");
  });

  test("サーバーに届かない", () => {
    expect(errorMessageOf(Object.assign(new Error("Network Error"), { isAxiosError: true }))).toBe("サーバーにつながりませんでした");
  });
});

describe("writeFailureOf（書き込みに失敗したときの文）", () => {
  test("サーバーが断ったときは、できなかったことと理由を出す", () => {
    expect(writeFailureOf("全て削除できませんでした", httpError(503, { error: { errorMessage: "時間内に終わりませんでした" } }))).toBe(
      "全て削除できませんでした。時間内に終わりませんでした。",
    );
  });

  test.each([
    ["nginx の時間切れ（504）", httpError(504, "<html></html>")],
    ["送ったあとで通信が切れた", Object.assign(new Error("Network Error"), { isAxiosError: true })],
  ])("%s ときは、できなかったとは言い切らず、結果を確かめるよう伝える", (_label, err) => {
    const message = writeFailureOf("全て削除できませんでした", err);
    expect(message).not.toContain("できませんでした");
    expect(message).toContain("結果を確かめてください");
  });
});
