import { createTenant, listTenantsForAdmin } from "@/lib/adminDb";
import { checkTenantFields } from "@/lib/adminInput";
import { withSystemAdminApi } from "@/lib/auth";
import { loggerInfo } from "@/lib/logger";
import { isNewTenantKey } from "@/lib/tenantKey";

// テナントの一覧と追加（システム管理者）
// GET：テナントの一覧（完全に削除したものは出さない）
// POST：テナントを作る。本文 { tenant_key, tenant_name, userlist_title }。キーはあとから変えられない
export default withSystemAdminApi(["GET", "POST"], async (req, res, adminEppn) => {
  if (req.method === "GET") {
    return res.status(200).json({ tenants: await listTenantsForAdmin() });
  }

  const key = typeof req.body?.tenant_key === "string" ? req.body.tenant_key.trim() : "";
  if (!isNewTenantKey(key)) {
    return res.status(400).json({
      error: { errorMessage: "キーは英小文字・数字・ハイフンの 3〜32 文字で、先頭は英小文字にしてください（admin などの予約した語は使えません）" },
    });
  }
  const fields = checkTenantFields(req.body);
  if ("message" in fields) {
    return res.status(400).json({ error: { errorMessage: fields.message } });
  }
  if (!(await createTenant({ key, ...fields.value }))) {
    // 完全に削除したテナントのキーも、予約しているので使えない
    return res.status(409).json({ error: { errorMessage: "このキーは使われています（完全に削除したテナントのキーも使えません）" } });
  }
  loggerInfo(`admin: create tenant key=${key} eppn=${adminEppn}`);
  return res.status(201).json({ key });
});
