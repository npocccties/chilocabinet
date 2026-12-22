// テナントのキーの形（英小文字・数字・ハイフンの 3〜32 文字、先頭は英小文字）。DB の表の制約（sql/create_table.sql）と同じ
export const TENANT_KEY_PATTERN = /^[a-z][a-z0-9-]{2,31}$/;

export const isTenantKey = (value: string): boolean => TENANT_KEY_PATTERN.test(value);

// 新しく作るテナントには使わせないキー。画面や API の URL の名前と紛らわしいもの。
// テナントの画面の URL は /t/キー なのでぶつからないが、new は管理の画面の /admin/tenants/new とぶつかる（そのキーのテナントを編集できなくなる）
export const RESERVED_TENANT_KEYS: readonly string[] = ["admin", "api", "forbidden", "logout", "redirect", "login", "static", "public", "new"];

/** 新しいテナントのキーとして使える形か（形に合い、予約したものでない） */
export const isNewTenantKey = (value: string): boolean => isTenantKey(value) && !RESERVED_TENANT_KEYS.includes(value);
