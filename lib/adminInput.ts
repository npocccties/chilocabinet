// システム管理者の画面から送られてくる値の確かめ。どれも前後の空白を除いてから確かめる。
// 返すのは、確かめた値か、画面に出す誤りの文

type Checked<T> = { value: T } | { message: string };

const MAX_TEXT = 256;

const textOf = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

// 名前やメモに入れさせない文字：改行・タブ・NUL などの制御文字（DB が NUL を受け付けず、ログや画面の表示も崩れる）と、
// ゼロ幅の空白や文字の向きを変える記号などの見えない書式の文字（見えない文字だけの名前や、表示の向きが入れ替わる名前を作らせない）、
// 行と段落の区切り
const UNUSABLE_CHARS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

/** 名前などに使えない文字を含むか */
export const hasUnusableChars = (value: string): boolean => UNUSABLE_CHARS.test(value);

// 表示しても見えない文字（空白、ハングルの埋め字・異体字セレクタなどの既定で無視される文字、点字の空白）
const INVISIBLE_CHARS = /[\s\p{Default_Ignorable_Code_Point}\u2800]/gu;

/** 見える文字を 1 つ以上含むか（見えない文字だけの名前や見出しを作らせない） */
export const hasVisibleChar = (value: string): boolean => value.replace(INVISIBLE_CHARS, "") !== "";

const UNUSABLE_MESSAGE = "に、改行や見えない文字は使えません";

/** テナント名（必須）と学習者一覧のタイトル（空でよい。送らなければ空） */
export const checkTenantFields = (body: unknown): Checked<{ name: string; userlistTitle: string }> => {
  const input = (body ?? {}) as Record<string, unknown>;
  if (input.userlist_title !== undefined && typeof input.userlist_title !== "string") {
    return { message: "学習者一覧のタイトルは文字で送ってください" };
  }
  const name = textOf(input.tenant_name);
  const userlistTitle = textOf(input.userlist_title);
  if (!hasVisibleChar(name)) {
    return { message: "テナント名を入力してください" };
  }
  if (hasUnusableChars(name) || hasUnusableChars(userlistTitle)) {
    return { message: `テナント名と学習者一覧のタイトル${UNUSABLE_MESSAGE}` };
  }
  if (name.length > MAX_TEXT || userlistTitle.length > MAX_TEXT) {
    return { message: `テナント名と学習者一覧のタイトルは ${MAX_TEXT} 文字までです` };
  }
  return { value: { name, userlistTitle } };
};

/**
 * テナント名と学習者一覧のタイトルの変更。どちらも必ず送ってもらう（送り忘れたタイトルを黙って空にしない）。
 * before には、変える前に画面に出ていた値を入れてもらう。ほかの管理者が先に変えていたら、上書きせずに断るため
 */
export const checkTenantUpdate = (
  body: unknown,
): Checked<{ name: string; userlistTitle: string; before: { name: string; userlistTitle: string } }> => {
  const input = (body ?? {}) as Record<string, unknown>;
  const before = (input.before ?? {}) as Record<string, unknown>;
  if (typeof input.tenant_name !== "string" || typeof input.userlist_title !== "string") {
    return { message: "テナント名と学習者一覧のタイトルを送ってください" };
  }
  if (typeof before.tenant_name !== "string" || typeof before.userlist_title !== "string") {
    return { message: "変える前の内容を送ってください" };
  }
  // DB の条件に使うので、DB に入らない NUL は断る（DB に渡すと 500 になる）
  if (before.tenant_name.includes("\u0000") || before.userlist_title.includes("\u0000")) {
    return { message: "変える前の内容が正しくありません" };
  }
  const fields = checkTenantFields(input);
  if ("message" in fields) {
    return fields;
  }
  return { value: { ...fields.value, before: { name: before.tenant_name, userlistTitle: before.userlist_title } } };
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
  if (hasUnusableChars(memo)) {
    return { message: `メモ${UNUSABLE_MESSAGE}` };
  }
  if (memo.length > MAX_TEXT) {
    return { message: `メモは ${MAX_TEXT} 文字までです` };
  }
  return { value: { eppn, memo } };
};

/**
 * 職員から外す eppn。登録されている値と同じものを、前後の空白も除かずに受ける
 * （SQL で入れた、今の形の確かめに合わない eppn や、タブ・改行などが混じった eppn も外せるように、形も文字も確かめない）。
 * ログには JSON の文字列として出す（改行などでログの行を崩させない）
 */
export const isStaffEppnToRemove = (value: unknown): value is string =>
  // NUL は DB に入らない（入っていることはない）ので断る（DB に渡すと 500 になる）
  typeof value === "string" && value !== "" && value.length <= MAX_TEXT && !value.includes("\u0000");

// ログに出すときに \uXXXX に置き換える文字：制御文字・見えない書式の文字（文字の向きを変える記号など）・行と段落の区切り
const LOG_UNSAFE_CHARS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

/**
 * 利用者が送った値を、ログの 1 行に安全に出せる形にする。JSON の文字列にしたうえで、JSON では置き換わらない
 * 文字の向きを変える記号・行の区切り・DEL なども \uXXXX（5 桁以上は \u{XXXXX}）にする（ログの行を割らせず、表示の順も入れ替えさせない）
 */
export const forLog = (value: string): string =>
  JSON.stringify(value).replace(LOG_UNSAFE_CHARS, (c) => {
    const hex = c.codePointAt(0)!.toString(16);
    return hex.length > 4 ? `\\u{${hex}}` : `\\u${hex.padStart(4, "0")}`;
  });

//<---- トップの追加項目 ---->

export type TopLinkGroupInput = { heading: string; links: { label: string; url: string }[] };

// 保存では新しい内容と変える前の内容の両方を送るので、上限いっぱいでも本文が 1MB（Next と nginx の既定の上限）に収まる数にする
const MAX_GROUPS = 10;
const MAX_LINKS = 10;
const MAX_URL = 2048;

// URL は http:// か https:// で始まるもの（javascript: などを置かせない）。
// 空白と制御文字を含まない ASCII の文字だけにする（日本語などはパーセントエンコードしてもらう）。
// 文字数の上限がそのままバイト数の上限になり、上限いっぱいでも保存の本文が 1MB に収まる
const isLinkUrl = (value: string): boolean => {
  if (value.length > MAX_URL || !/^https?:\/\//i.test(value) || /[^\x21-\x7e]/.test(value)) {
    return false;
  }
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname !== "";
  } catch {
    return false;
  }
};

/** 追加項目の並び（見出しと、その中のリンク）。並びの順が、そのまま表示の順になる */
export const checkTopLinkGroups = (value: unknown): Checked<TopLinkGroupInput[]> => {
  if (!Array.isArray(value)) {
    return { message: "追加項目を送ってください" };
  }
  if (value.length > MAX_GROUPS) {
    return { message: `見出しは ${MAX_GROUPS} 個までです` };
  }
  const groups: TopLinkGroupInput[] = [];
  for (const [i, rawGroup] of value.entries()) {
    const group = (rawGroup ?? {}) as Record<string, unknown>;
    const where = `${i + 1} 番目の見出し`;
    const heading = textOf(group.heading);
    if (!hasVisibleChar(heading)) {
      return { message: `${where}を入力してください` };
    }
    if (hasUnusableChars(heading) || heading.length > MAX_TEXT) {
      return { message: `${where}は、改行や見えない文字を含まない ${MAX_TEXT} 文字までにしてください` };
    }
    if (!Array.isArray(group.links) || group.links.length === 0) {
      return { message: `見出し「${heading}」に、リンクを 1 つ以上入れてください` };
    }
    if (group.links.length > MAX_LINKS) {
      return { message: `見出し「${heading}」のリンクは ${MAX_LINKS} 個までです` };
    }
    const links: TopLinkGroupInput["links"] = [];
    for (const [j, rawLink] of group.links.entries()) {
      const link = (rawLink ?? {}) as Record<string, unknown>;
      const linkWhere = `見出し「${heading}」の ${j + 1} 番目のリンク`;
      const label = textOf(link.label);
      const url = textOf(link.url);
      if (!hasVisibleChar(label)) {
        return { message: `${linkWhere}のテキストを入力してください` };
      }
      if (hasUnusableChars(label) || label.length > MAX_TEXT) {
        return { message: `${linkWhere}のテキストは、改行や見えない文字を含まない ${MAX_TEXT} 文字までにしてください` };
      }
      if (!isLinkUrl(url)) {
        return {
          message: `${linkWhere}の URL は、https:// か http:// で始まる形で、日本語などはパーセントエンコードして入力してください`,
        };
      }
      links.push({ label, url });
    }
    groups.push({ heading, links });
  }
  return { value: groups };
};
