import { setTenantStatus } from "@/lib/adminDb";
import { withSystemAdminApi } from "@/lib/auth";
import { loggerInfo } from "@/lib/logger";
import { isTenantKey } from "@/lib/tenantKey";

// テナントを使う／使わないにする（システム管理者）。本文 { status: "active" | "inactive" }
// 使わないテナントは、職員の画面・API・提出の受け口のどれからも使えなくなる（データは残る）
export default withSystemAdminApi(["PUT"], async (req, res, adminEppn) => {
  const key = typeof req.query.key === "string" ? req.query.key : "";
  // キーの形に合わないものは、DB を引かずに 404（URL の値をそのままログに出さないためでもある）
  if (!isTenantKey(key)) {
    return res.status(404).json({ error: { errorMessage: "テナントが見つかりません" } });
  }
  const status = req.body?.status;
  if (status !== "active" && status !== "inactive") {
    return res.status(400).json({ error: { errorMessage: "status は active か inactive にしてください" } });
  }
  if (!(await setTenantStatus(key, status))) {
    return res.status(404).json({ error: { errorMessage: "テナントが見つかりません" } });
  }
  loggerInfo(`admin: set tenant status key=${key} status=${status} eppn=${adminEppn}`);
  return res.status(200).json({ key, status });
});
