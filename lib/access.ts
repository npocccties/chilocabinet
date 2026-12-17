// 「この人は何を使えるか」の判定。画面・API・proxy のどこからも、ここだけを通して判定する。
//
// 今は、システム管理者と職員の eppn を環境変数から読む（カンマ区切り）。
// テナントを入れたあとは、職員を DB の表から読み、見られるテナントの一覧を返す形に変える
// （CHiLO-Cabinet 改修の仕様の「詳細仕様」の 4）。呼び出す側は、この関数の戻り値だけを見る。

export type Access = {
  eppn: string;
  // テナント・職員・追加項目を管理できる人（テナントのデータは見られない）
  isSystemAdmin: boolean;
  // 学習者の設定・バッジ提出状況の確認ができる人
  isStaff: boolean;
};

const parseEppnList = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");

export const getAccess = async (eppn: string): Promise<Access> => {
  const target = eppn.trim();
  return {
    eppn: target,
    isSystemAdmin: target !== "" && parseEppnList(process.env.system_admin_eppns).includes(target),
    isStaff: target !== "" && parseEppnList(process.env.staff_eppns).includes(target),
  };
};
