import { submitterCsvText } from "@/components/submitterCsv";

const form = {
  indicatorCode: "指標",
  trainingFlags: ["対面", "その他"],
  trainingAttribute: "希望研修",
  startDate: "2026/12/01",
  endDate: "2026/12/31",
  trainingThemes: ["情報教育関係"],
  encoding: "UTF-8",
};

const record = { userID: "u1@example.org", badgeName: "テストバッジ", badgeDescription: null, badgeIssuerName: "発行者" };

test("見出しの 2 行と、提出者ごとの 17 列の行を出す", () => {
  const lines = submitterCsvText([record, { ...record, userID: "u2@example.org" }], form).split("\r\n");

  expect(lines).toHaveLength(4);
  expect(lines[0].split(",")).toHaveLength(17);
  expect(lines[1].split(",")).toHaveLength(17);
  expect(lines[2]).toBe(",u1@example.org,テストバッジ,,,発行者,指標,対面::その他,希望研修,2026/12/01,2026/12/31,情報教育関係,,,,,");
  expect(lines[3]).toContain("u2@example.org");
});

test("カンマ・引用符・改行を含む値は、1 つの列に収める", () => {
  const line = submitterCsvText([{ ...record, badgeName: 'A,"B"', badgeDescription: "1 行目\n2 行目" }], form).split("\r\n")[2];

  expect(line).toContain('"A,""B"""');
  expect(line).toContain("1 行目\\n2 行目");
});

test("見出しの 2 行は、取り込む側の決まった形のまま変えない", () => {
  const [names, codes] = submitterCsvText([record], form).split("\r\n");

  expect(names).toBe(
    "ID,受講者ログインID,研修名,研修概要,研修コード,研修実施・運営者,指標一般コード,研修フラグ,研修属性コード,開始日,終了日,研修テーマ,育成指標(教員向け),育成指標(校長向け),キャリアステージ,受講した気づき・所感,削除",
  );
  expect(codes).toBe(
    "id,login_id,training_name,content,training_cd,operation_company_name,job_self_cd,training_flg,training_type_cd,date_from,date_to,training_themes,training_plans1,training_plans2,career_state_types,impressions_memo,del_flg",
  );
});
