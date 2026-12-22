import { CONFLICT_MESSAGE, replaceTopLinks } from "@/lib/adminDb";
import { checkTopLinkGroups } from "@/lib/adminInput";
import { withSystemAdminApi } from "@/lib/auth";
import { loggerInfo } from "@/lib/logger";
import { isTenantKey } from "@/lib/tenantKey";

const NOT_FOUND = { error: { errorMessage: "テナントが見つかりません" } };

// トップの追加項目（システム管理者）。読むのは、テナントの GET（/api/admin/tenants/キー）で一緒に返す
// PUT：追加項目を置き換える。本文 { groups: [{ heading, links: [{ label, url }] }], before }。
//      並びの順が表示の順になる。before は変える前に画面に出ていた追加項目。今のものと違えば、ほかの管理者が先に変えたので 409
export default withSystemAdminApi(["PUT"], async (req, res, adminEppn) => {
  const key = typeof req.query.key === "string" ? req.query.key : "";
  // キーの形に合わないものは、DB を引かずに 404（URL の値をそのままログに出さないためでもある）
  if (!isTenantKey(key)) {
    return res.status(404).json(NOT_FOUND);
  }
  const groups = checkTopLinkGroups(req.body?.groups);
  if ("message" in groups) {
    return res.status(400).json({ error: { errorMessage: groups.message } });
  }
  if (!Array.isArray(req.body?.before)) {
    return res.status(400).json({ error: { errorMessage: "変える前の追加項目を送ってください" } });
  }
  const result = await replaceTopLinks(key, { groups: groups.value, before: req.body.before });
  if (result === "not_found") {
    return res.status(404).json(NOT_FOUND);
  }
  if (result === "conflict") {
    return res.status(409).json({ error: { errorMessage: CONFLICT_MESSAGE } });
  }
  const linkCount = groups.value.reduce((sum, group) => sum + group.links.length, 0);
  loggerInfo(`admin: replace top links key=${key} groups=${groups.value.length} links=${linkCount} eppn=${adminEppn}`);
  return res.status(200).json({ key });
});
