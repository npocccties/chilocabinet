import Encoding from "encoding-japanese";

import type { CsvExportFormData } from "@/components/Data";

export type SubmitterRecord = {
  userID: string | null;
  badgeName: string | null;
  badgeDescription: string | null;
  badgeIssuerName: string | null;
};

const HEADER =
  "ID,受講者ログインID,研修名,研修概要,研修コード,研修実施・運営者,指標一般コード,研修フラグ,研修属性コード,開始日,終了日,研修テーマ,育成指標(教員向け),育成指標(校長向け),キャリアステージ,受講した気づき・所感,削除\r\n" +
  "id,login_id,training_name,content,training_cd,operation_company_name,job_self_cd,training_flg,training_type_cd,date_from,date_to,training_themes,training_plans1,training_plans2,career_state_types,impressions_memo,del_flg\r\n";

const cell = (value: unknown): string =>
  value == null
    ? ""
    : String(value)
        .replace(/\r/g, "\\r")
        .replace(/\n/g, "\\n")
        .replace(/\t/g, "\\t")
        .replace(/"/g, '""')
        .replace(/(.*[,"'`\\].*)/, '"$1"');

/** 提出者の CSV の中身（見出しの 2 行と、提出者ごとの行） */
export const submitterCsvText = (records: SubmitterRecord[], form: CsvExportFormData): string =>
  HEADER +
  records
    .map((record) =>
      [
        "",
        cell(record.userID),
        cell(record.badgeName),
        cell(record.badgeDescription),
        "",
        cell(record.badgeIssuerName),
        cell(form.indicatorCode),
        cell(form.trainingFlags.join("::")),
        cell(form.trainingAttribute),
        cell(form.startDate),
        cell(form.endDate),
        cell(form.trainingThemes.join("::")),
        "",
        "",
        "",
        "",
        "",
      ].join(","),
    )
    .join("\r\n");

/** 提出者の CSV をファイルとして保存する。作れなかったら false を返す（サーバーの失敗と取り違えないよう、例外を外に出さない） */
export const saveSubmitterCsv = (records: SubmitterRecord[], form: CsvExportFormData): boolean => {
  try {
    const text = submitterCsvText(records, form);
    const blob =
      form.encoding === "Shift-JIS"
        ? new Blob([new Uint8Array(Encoding.convert(text, { to: "SJIS", from: "UNICODE", type: "arraybuffer" }))], {
            type: "text/csv;charset=shift-jis",
          })
        : new Blob([new Uint8Array([0xef, 0xbb, 0xbf]), text], { type: "text/csv;" });

    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.download = "バッジ提出者一覧.csv";
    link.href = url;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  } catch (err) {
    console.log("ERROR: CSV のファイルを保存できませんでした");
    console.log(err);
    return false;
  }
};
