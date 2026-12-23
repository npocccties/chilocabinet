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
