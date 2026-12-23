import {
  checkStaffFields,
  checkTenantFields,
  checkTenantUpdate,
  checkTopLinkGroups,
  isEppn,
  forLog,
  isStaffEppnToRemove,
} from "@/lib/adminInput";
import { isNewTenantKey, isTenantKey, RESERVED_TENANT_KEYS } from "@/lib/tenantKey";

describe("isEppn（職員の eppn の形）", () => {
  test("「ID@スコープ」の形を通す", () => {
    expect(isEppn("staff1@example.org")).toBe(true);
  });

  test("256 文字ちょうどまで通し、257 文字は通さない", () => {
    const at256 = `${"a".repeat(256 - "@example.org".length)}@example.org`;
    expect(at256).toHaveLength(256);
    expect(isEppn(at256)).toBe(true);
    expect(isEppn(`a${at256}`)).toBe(false);
  });

  test.each([
    ["NUL", "staff\u0000@example.org"],
    ["ESC", "staff\u001b[31m@example.org"],
    ["タブ", "staff\t@example.org"],
    ["改行", "staff@example.org\nforged"],
    ["@ が 2 つ", "a@b@example.org"],
    ["@ の後ろが空", "staff@"],
  ])("%s を含むものは通さない", (_label, value) => {
    expect(isEppn(value)).toBe(false);
  });

  test("checkStaffFields も、制御文字を含む eppn を断る", () => {
    expect(checkStaffFields({ eppn: "staff\u0000@example.org" })).toHaveProperty("message");
  });
});

describe("isNewTenantKey（新しいテナントのキー）", () => {
  test("形に合い、予約していないキーを通す", () => {
    expect(isNewTenantKey("univ-a")).toBe(true);
  });

  test.each(RESERVED_TENANT_KEYS.filter((key) => isTenantKey(key)))("予約した語 %s は通さない", (key) => {
    expect(isNewTenantKey(key)).toBe(false);
  });

  test("形に合わないキーは通さない", () => {
    expect(isNewTenantKey("ab")).toBe(false);
    expect(isNewTenantKey("Univ-a")).toBe(false);
  });
});

describe("checkTenantFields と checkStaffFields（名前・タイトル・メモの制御文字）", () => {
  test.each([
    ["テナント名の NUL", { tenant_name: "A\u0000大学" }],
    ["テナント名の改行", { tenant_name: "A\n大学" }],
    ["タイトルのタブ", { tenant_name: "A 大学", userlist_title: "2027\t年度" }],
  ])("%s は断る", (_label, body) => {
    expect(checkTenantFields(body)).toHaveProperty("message");
  });

  test("メモの NUL は断る", () => {
    expect(checkStaffFields({ eppn: "staff1@example.org", memo: "教務\u0000課" })).toHaveProperty("message");
  });

  test("ふつうの名前・タイトル・メモは通す", () => {
    expect(checkTenantFields({ tenant_name: "A 大学", userlist_title: "2027 年度" })).toEqual({
      value: { name: "A 大学", userlistTitle: "2027 年度" },
    });
    expect(checkStaffFields({ eppn: "staff1@example.org", memo: "教務課" })).toEqual({
      value: { eppn: "staff1@example.org", memo: "教務課" },
    });
  });
});

describe("見えない文字（名前・タイトル・メモ）", () => {
  test.each([
    ["ゼロ幅の空白だけのテナント名", { tenant_name: "\u200b" }],
    ["向きを変える記号を含むテナント名", { tenant_name: "A\u202e大学" }],
    ["行の区切りを含むタイトル", { tenant_name: "A 大学", userlist_title: "2027\u2028年度" }],
  ])("%s は断る", (_label, body) => {
    expect(checkTenantFields(body)).toHaveProperty("message");
  });

  test("空白だけのテナント名は、空として断る", () => {
    expect(checkTenantFields({ tenant_name: "\u3000 " })).toEqual({ message: "テナント名を入力してください" });
  });

  test("メモのゼロ幅の空白は断る", () => {
    expect(checkStaffFields({ eppn: "staff1@example.org", memo: "教務\u200b課" })).toHaveProperty("message");
  });
});

describe("checkTenantFields の学習者一覧のタイトル", () => {
  test("送らなければ空（テナントを作るとき）", () => {
    expect(checkTenantFields({ tenant_name: "A 大学" })).toEqual({ value: { name: "A 大学", userlistTitle: "" } });
  });

  test("文字でなければ断る", () => {
    expect(checkTenantFields({ tenant_name: "A 大学", userlist_title: 2027 })).toHaveProperty("message");
  });
});

describe("checkTenantUpdate（テナント名と学習者一覧のタイトルの変更）", () => {
  const before = { tenant_name: "A 大学", userlist_title: "2027 年度" };

  test("前後の空白を除いた新しい値と、変える前の値（そのまま）を返す", () => {
    expect(checkTenantUpdate({ tenant_name: " A 大学（新） ", userlist_title: "", before })).toEqual({
      value: { name: "A 大学（新）", userlistTitle: "", before: { name: "A 大学", userlistTitle: "2027 年度" } },
    });
  });

  test.each([
    ["タイトルがない", { tenant_name: "A 大学", before }],
    ["テナント名がない", { userlist_title: "", before }],
    ["変える前の値がない", { tenant_name: "A 大学", userlist_title: "" }],
    ["変える前のタイトルがない", { tenant_name: "A 大学", userlist_title: "", before: { tenant_name: "A 大学" } }],
    ["新しいテナント名に見えない文字", { tenant_name: "\u200b", userlist_title: "", before }],
    ["変える前のテナント名に NUL", { tenant_name: "A 大学", userlist_title: "", before: { ...before, tenant_name: "A\u0000" } }],
    ["変える前のタイトルに NUL", { tenant_name: "A 大学", userlist_title: "", before: { ...before, userlist_title: "\u0000" } }],
  ])("%s なら断る", (_label, body) => {
    expect(checkTenantUpdate(body)).toHaveProperty("message");
  });
});

describe("isStaffEppnToRemove（職員から外す eppn）", () => {
  test("形の確かめに合わない値も、そのまま通す", () => {
    expect(isStaffEppnToRemove("old staff")).toBe(true);
    expect(isStaffEppnToRemove(" staff1@example.org")).toBe(true);
  });

  test.each([
    ["空", ""],
    ["文字でない", null],
    ["257 文字", "a".repeat(257)],
  ])("%s は通さない", (_label, value) => {
    expect(isStaffEppnToRemove(value)).toBe(false);
  });

  test("NUL を含む値は通さない（DB に入らないので、DB に渡さずに断る）", () => {
    expect(isStaffEppnToRemove("staff\u0000@example.org")).toBe(false);
  });

  test("改行や見えない書式の文字を含む値も、そのまま通す（SQL で入れた eppn を外せるように）", () => {
    expect(isStaffEppnToRemove("staff1@example.org\nforged")).toBe(true);
    expect(isStaffEppnToRemove("staff\u202e@example.org")).toBe(true);
  });
});

describe("checkTopLinkGroups（トップの追加項目）", () => {
  const link = { label: "キャビネット", url: "https://cabinet.example.org/" };

  test("前後の空白を除き、並びの順のまま返す（余分な項目は落とす）", () => {
    expect(
      checkTopLinkGroups([
        { heading: " 単位連携 ", links: [{ ...link, url: " https://cabinet.example.org/ ", extra: 1 }], sortOrder: 9 },
        { heading: "お知らせ", links: [{ label: "ポータル", url: "HTTP://portal.example.org/a?b=c#d" }] },
      ]),
    ).toEqual({
      value: [
        { heading: "単位連携", links: [link] },
        { heading: "お知らせ", links: [{ label: "ポータル", url: "HTTP://portal.example.org/a?b=c#d" }] },
      ],
    });
  });

  test("空の並びは通す", () => {
    expect(checkTopLinkGroups([])).toEqual({ value: [] });
  });

  test("URL に日本語などの ASCII でない文字があれば断り、パーセントエンコードした形は通す", () => {
    const withUrl = (url: string) => [{ heading: "単位連携", links: [{ label: "手引き", url }] }];
    expect(checkTopLinkGroups(withUrl("https://cabinet.example.org/手引き"))).toHaveProperty("message");
    expect(checkTopLinkGroups(withUrl("https://キャビネット.example.org/"))).toHaveProperty("message");
    expect(checkTopLinkGroups(withUrl("https://cabinet.example.org/%E6%89%8B%E5%BC%95%E3%81%8D"))).toHaveProperty("value");
  });

  test.each([
    ["並びでない", { heading: "a" }],
    ["見出しが空", [{ heading: " ", links: [link] }]],
    ["見出しに見えない文字", [{ heading: "単位\u200b", links: [link] }]],
    ["見出しが 257 文字", [{ heading: "a".repeat(257), links: [link] }]],
    ["リンクがない", [{ heading: "単位連携", links: [] }]],
    ["リンクのテキストが空", [{ heading: "単位連携", links: [{ ...link, label: "" }] }]],
    ["リンクのテキストに改行", [{ heading: "単位連携", links: [{ ...link, label: "a\nb" }] }]],
    ["URL が javascript:", [{ heading: "単位連携", links: [{ ...link, url: "javascript:alert(1)" }] }]],
    ["URL が data:", [{ heading: "単位連携", links: [{ ...link, url: "data:text/html,x" }] }]],
    ["URL が相対", [{ heading: "単位連携", links: [{ ...link, url: "/t/univ-a" }] }]],
    ["URL にホストがない", [{ heading: "単位連携", links: [{ ...link, url: "https://" }] }]],
    ["URL に空白", [{ heading: "単位連携", links: [{ ...link, url: "https://cabinet.example.org/a b" }] }]],
    ["URL が 2049 文字", [{ heading: "単位連携", links: [{ ...link, url: `https://cabinet.example.org/${"a".repeat(2021)}` }] }]],
    ["見出しが 11 個", Array.from({ length: 11 }, () => ({ heading: "a", links: [link] }))],
    ["リンクが 11 個", [{ heading: "単位連携", links: Array.from({ length: 11 }, () => link) }]],
  ])("%s なら断る", (_label, value) => {
    expect(checkTopLinkGroups(value)).toHaveProperty("message");
  });

  test("見出し 10 個、リンク 10 個、URL 2048 文字までは通す", () => {
    const longUrl = `https://cabinet.example.org/${"a".repeat(2020)}`;
    expect(longUrl).toHaveLength(2048);
    const groups = Array.from({ length: 10 }, () => ({
      heading: "a",
      links: Array.from({ length: 10 }, () => ({ label: "b", url: longUrl })),
    }));
    expect(checkTopLinkGroups(groups)).toHaveProperty("value");
  });

  test("上限いっぱいの追加項目でも、保存の本文（新しい内容と変える前の内容）が 1MB（Next と nginx の既定の上限）に収まる", () => {
    // 文字数の上限いっぱいの見出し・テキスト（UTF-8 で 3 バイトの文字）と URL
    const groups = Array.from({ length: 10 }, () => ({
      heading: "あ".repeat(256),
      links: Array.from({ length: 10 }, () => ({ label: "あ".repeat(256), url: `https://cabinet.example.org/${"a".repeat(2020)}` })),
    }));
    expect(checkTopLinkGroups(groups)).toHaveProperty("value");
    const body = JSON.stringify({ groups, before: groups });
    expect(Buffer.byteLength(body, "utf8")).toBeLessThan(1024 * 1024);
  });
});

describe("見える文字のない名前・見出し・リンクのテキスト", () => {
  test.each([
    ["ハングルの埋め字", "\u3164"],
    ["ハングルの初声の埋め字", "\u115f"],
    ["結合書記素ジョイナー", "\u034f"],
    ["異体字セレクタ", "\ufe0f"],
    ["点字の空白", "\u2800"],
  ])("%s だけのテナント名・見出し・リンクのテキストは、空として断る", (_label, invisible) => {
    expect(checkTenantFields({ tenant_name: invisible })).toEqual({ message: "テナント名を入力してください" });
    expect(checkTopLinkGroups([{ heading: invisible, links: [{ label: "a", url: "https://a.example.org/" }] }])).toHaveProperty("message");
    expect(checkTopLinkGroups([{ heading: "a", links: [{ label: invisible, url: "https://a.example.org/" }] }])).toHaveProperty("message");
  });

  test("見える文字があれば、見えない文字が混じっていても通す（\\p{Cf} などは別に断る）", () => {
    expect(checkTenantFields({ tenant_name: "A\u3164大学" })).toHaveProperty("value");
  });
});

describe("forLog（利用者が送った値をログに出す形）", () => {
  test("JSON の文字列にし、改行・向きを変える記号・行の区切り・DEL・C1 制御文字・ゼロ幅の空白も \\uXXXX にする", () => {
    expect(forLog("a\nb\u202ec\u2028d\u007fe\u0085f\u200bg")).toBe(
      String.raw`"a\nb\u202ec\u2028d\u007fe\u0085f\u200bg"`,
    );
  });

  test("番号が 5 桁以上の見えない文字は、続きの文字と区別できる \\u{…} の形にする", () => {
    expect(forLog("a\u{e0001}1")).toBe(String.raw`"a\u{e0001}1"`);
  });

  test("ふつうの文字（日本語を含む）と引用符は、JSON の文字列として出す", () => {
    expect(forLog('staff1@example.org "教務"')).toBe(String.raw`"staff1@example.org \"教務\""`);
  });
});
