import { withTenantApi } from "@/lib/auth";
import { clearTenantData, summarizeBadges } from "@/lib/tenantDb";

// バッジ提出状況の確認
// GET：提出されたバッジの集計（バッジごとの提出数と、学習者として登録された提出者の数。badgeKey は提出者の一覧の URL に使う）
// DELETE：そのテナントの学習者と提出されたバッジを全部消す。本文 { tenant_key } にテナントのキーを入れてもらって確かめる
export default withTenantApi(["GET", "DELETE"], async (req, res, tenant) => {
  if (req.method === "GET") {
    return res.status(200).json({ list: await summarizeBadges(tenant.tenantId), msg: null });
  }

  if (req.body?.tenant_key !== tenant.tenantKey) {
    return res.status(400).json({ msg: "ERROR: tenant_key does not match." });
  }
  await clearTenantData(tenant.tenantId);
  return res.status(200).json({ msg: null });
});
