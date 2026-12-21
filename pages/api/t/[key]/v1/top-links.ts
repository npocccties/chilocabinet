import { withTenantApi } from "@/lib/auth";
import { listTopLinks } from "@/lib/tenantDb";

// トップの追加項目（見出しと、その中のリンク）。職員の画面は読むだけ（設定はシステム管理者の画面で行う）
export default withTenantApi(["GET"], async (_req, res, tenant) => {
  return res.status(200).json({ groups: await listTopLinks(tenant.tenantId) });
});
