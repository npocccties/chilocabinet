import { findTenantForAdmin, purgeTenant, updateTenant } from "@/lib/adminDb";
import { checkTenantFields } from "@/lib/adminInput";
import { withSystemAdminApi } from "@/lib/auth";
import { loggerInfo } from "@/lib/logger";
import { isTenantKey } from "@/lib/tenantKey";

const NOT_FOUND = { error: { errorMessage: "テナントが見つかりません" } };

// テナントの編集（システム管理者）。完全に削除した・存在しないキーは、どれも 404
// GET：テナントの情報と職員の一覧
// PUT：テナント名と学習者一覧のタイトルを変える。本文 { tenant_name, userlist_title }
// DELETE：完全に削除する（使わないテナントだけ）。本文 { tenant_key } にテナントのキーを入れてもらって確かめる
export default withSystemAdminApi(["GET", "PUT", "DELETE"], async (req, res, adminEppn) => {
  const key = typeof req.query.key === "string" ? req.query.key : "";
  // キーの形に合わないものは、DB を引かずに 404（URL の値をそのままログに出さないためでもある）
  if (!isTenantKey(key)) {
    return res.status(404).json(NOT_FOUND);
  }

  if (req.method === "GET") {
    const tenant = await findTenantForAdmin(key);
    return tenant ? res.status(200).json({ tenant }) : res.status(404).json(NOT_FOUND);
  }

  if (req.method === "PUT") {
    const fields = checkTenantFields(req.body);
    if ("message" in fields) {
      return res.status(400).json({ error: { errorMessage: fields.message } });
    }
    if (!(await updateTenant(key, fields.value))) {
      return res.status(404).json(NOT_FOUND);
    }
    loggerInfo(`admin: update tenant key=${key} eppn=${adminEppn}`);
    return res.status(200).json({ key });
  }

  if (req.body?.tenant_key !== key) {
    return res.status(400).json({ error: { errorMessage: "確かめのキーが合いません" } });
  }
  const result = await purgeTenant(key);
  if (result === "not_found") {
    return res.status(404).json(NOT_FOUND);
  }
  if (result === "not_inactive") {
    return res.status(409).json({ error: { errorMessage: "完全に削除できるのは、使わないにしたテナントだけです" } });
  }
  loggerInfo(`admin: purge tenant key=${key} eppn=${adminEppn}`);
  return res.status(200).json({ key });
});
