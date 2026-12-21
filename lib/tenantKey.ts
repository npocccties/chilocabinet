// テナントのキーの形（英小文字・数字・ハイフンの 3〜32 文字、先頭は英小文字）。DB の表の制約（sql/create_table.sql）と同じ
export const TENANT_KEY_PATTERN = /^[a-z][a-z0-9-]{2,31}$/;

export const isTenantKey = (value: string): boolean => TENANT_KEY_PATTERN.test(value);
