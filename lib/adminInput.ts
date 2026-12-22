// システム管理者の画面から送られてくる値の確かめ。どれも前後の空白を除いてから確かめる。
// 返すのは、確かめた値か、画面に出す誤りの文

type Checked<T> = { value: T } | { message: string };

const MAX_TEXT = 256;

const textOf = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

// 改行・タブ・NUL などの制御文字（DB が NUL を受け付けず、ログや画面の表示も崩れるため、名前やメモには入れさせない）
const CONTROL_CHARS = /\p{Cc}/u;

/** テナント名（必須）と学習者一覧のタイトル（空でよい） */
export const checkTenantFields = (body: unknown): Checked<{ name: string; userlistTitle: string }> => {
  const input = (body ?? {}) as Record<string, unknown>;
  const name = textOf(input.tenant_name);
  const userlistTitle = textOf(input.userlist_title);
  if (name === "") {
    return { message: "テナント名を入力してください" };
  }
  if (CONTROL_CHARS.test(name) || CONTROL_CHARS.test(userlistTitle)) {
    return { message: "テナント名と学習者一覧のタイトルに、改行などの制御文字は使えません" };
  }
  if (name.length > MAX_TEXT || userlistTitle.length > MAX_TEXT) {
    return { message: `テナント名と学習者一覧のタイトルは ${MAX_TEXT} 文字までです` };
  }
  return { value: { name, userlistTitle } };
};

// eppn の形は軽く確かめる（空白と制御文字を含まず、@ の前後に文字がある）。学認・Orthros の eppn は「ID@スコープ」の形
const EPPN_PATTERN = /^[^\s@\p{C}]+@[^\s@\p{C}]+$/u;

/** eppn の形か（空白と制御文字を含まず、@ の前後に文字があり、256 文字まで）。ログに出すので、改行や制御文字を含むものは通さない */
export const isEppn = (value: string): boolean => EPPN_PATTERN.test(value) && value.length <= MAX_TEXT;

/** 職員の eppn（必須）とメモ（空でよい） */
export const checkStaffFields = (body: unknown): Checked<{ eppn: string; memo: string }> => {
  const input = (body ?? {}) as Record<string, unknown>;
  const eppn = textOf(input.eppn);
  const memo = textOf(input.memo);
  if (!isEppn(eppn)) {
    return { message: "eppn は「ID@スコープ」の形で入力してください" };
  }
  if (CONTROL_CHARS.test(memo)) {
    return { message: "メモに、改行などの制御文字は使えません" };
  }
  if (memo.length > MAX_TEXT) {
    return { message: `メモは ${MAX_TEXT} 文字までです` };
  }
  return { value: { eppn, memo } };
};
