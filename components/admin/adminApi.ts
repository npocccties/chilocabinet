import axios from "axios";

// システム管理者の画面から呼ぶ API。GET 以外は JSON で送る（API は application/json 以外を 415 で断る）
export const adminApi = axios.create({ headers: { "Content-Type": "application/json" } });

export const adminTenantUrl = (key: string, path = ""): string =>
  `/api/admin/tenants/${encodeURIComponent(key)}${path ? `/${path}` : ""}`;
