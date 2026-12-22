import axios from "axios";

// システム管理者の画面から呼ぶ API。GET 以外は JSON で送る（API は application/json 以外を 415 で断る）
export const adminApi = axios.create({ headers: { "Content-Type": "application/json" } });

export const adminTenantUrl = (key: string, path = ""): string =>
  `/api/admin/tenants/${encodeURIComponent(key)}${path ? `/${path}` : ""}`;

/** API の誤りの応答から、画面に出す文を取り出す */
export const errorMessageOf = (err: unknown): string => {
  if (axios.isAxiosError(err)) {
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
