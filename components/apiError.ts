import axios from "axios";

// 読み込みで応答を待つ時間の上限。サーバーの手前の nginx が打ち切る時間（既定 60 秒）より少し長くし、
// 応答がまったく返らないとき（通信が切れたときなど）にだけ働くようにする
export const LOAD_TIMEOUT_MS = 65_000;

const NO_ANSWER_MESSAGE = "時間内に応答がありませんでした。画面を読み込み直して、結果を確かめてください";

/** API の失敗から、画面に出す文を取り出す（プログラム向けの文は出さない） */
export const errorMessageOf = (err: unknown): string => {
  if (axios.isAxiosError(err)) {
    if (err.response?.status === 401) {
      return "ログインの期限が切れています。画面を読み込み直してください";
    }
    // 応答を待ちきれなかった。サーバーでは処理が終わっていることもあるので、失敗したとは言い切らない
    if (err.response?.status === 504 || err.code === "ECONNABORTED") {
      return NO_ANSWER_MESSAGE;
    }
    const message = (err.response?.data as { error?: { errorMessage?: string } } | undefined)?.error?.errorMessage;
    if (message) {
      return message;
    }
    if (err.response) {
      return `うまくいきませんでした（${err.response.status}）`;
    }
  }
  return "サーバーにつながりませんでした";
};

// サーバーに届いたか、処理が終わったかが分からない失敗（応答を待ちきれなかった、送ったあとで通信が切れたなど）
const isOutcomeUnknown = (err: unknown): boolean =>
  axios.isAxiosError(err) && (err.response === undefined || err.response.status === 504);

/**
 * 登録・削除などの書き込みに失敗したときに、画面に出す文。
 * サーバーでは処理が終わっているかもしれないときは、「できませんでした」と言い切らず、結果を確かめるよう伝える
 */
export const writeFailureOf = (failed: string, err: unknown): string =>
  isOutcomeUnknown(err)
    ? "サーバーからの応答がなく、結果が分かりません。画面を読み込み直して、結果を確かめてください。"
    : `${failed}。${errorMessageOf(err)}。`;
