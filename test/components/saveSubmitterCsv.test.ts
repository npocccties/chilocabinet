/**
 * @jest-environment jsdom
 */
import Encoding from "encoding-japanese";

import { saveSubmitterCsv, submitterCsvText } from "@/components/submitterCsv";

const form = (encoding: string) => ({
  indicatorCode: "指標",
  trainingFlags: ["対面"],
  trainingAttribute: "希望研修",
  startDate: "2026/12/01",
  endDate: "2026/12/31",
  trainingThemes: ["情報教育関係"],
  encoding,
});
const records = [{ userID: "u1@example.org", badgeName: "テストバッジ", badgeDescription: "説明", badgeIssuerName: "発行者" }];

const createObjectURL = jest.fn<string, [Blob]>(() => "blob:test");

const savedBytes = (): Promise<Uint8Array> =>
  new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.readAsArrayBuffer(createObjectURL.mock.calls[0][0]);
  });

beforeEach(() => {
  createObjectURL.mockClear();
  window.URL.createObjectURL = createObjectURL as unknown as typeof URL.createObjectURL;
  jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
});

test("UTF-8 は、先頭に BOM を付けて保存する", async () => {
  expect(saveSubmitterCsv(records, form("UTF-8"))).toBe(true);

  const bytes = await savedBytes();
  expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(Buffer.from(bytes.slice(3)).toString("utf8")).toBe(submitterCsvText(records, form("UTF-8")));
});

test("Shift-JIS は、BOM を付けずに文字コードを変えて保存する", async () => {
  expect(saveSubmitterCsv(records, form("Shift-JIS"))).toBe(true);

  const text = Encoding.convert(await savedBytes(), { to: "UNICODE", from: "SJIS", type: "string" });
  expect(text).toBe(submitterCsvText(records, form("Shift-JIS")));
});

test("ファイルを作れなければ、例外を出さずに false を返す", () => {
  createObjectURL.mockImplementationOnce(() => {
    throw new Error("no space");
  });

  expect(saveSubmitterCsv(records, form("UTF-8"))).toBe(false);
});
