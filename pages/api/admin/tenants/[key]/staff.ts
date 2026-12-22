import { addStaff, removeStaff } from "@/lib/adminDb";
import { checkStaffFields, isStaffEppnToRemove } from "@/lib/adminInput";
import { withSystemAdminApi } from "@/lib/auth";
import { loggerInfo } from "@/lib/logger";
import { isTenantKey } from "@/lib/tenantKey";

const NOT_FOUND = { error: { errorMessage: "テナントが見つかりません" } };

// テナントの職員（システム管理者）。同じ eppn を複数のテナントに足してよい
// POST：職員を足す。本文 { eppn, memo }
// DELETE：職員を消す。本文 { eppn }。eppn は登録されている値のまま送る（形は確かめない）
export default withSystemAdminApi(["POST", "DELETE"], async (req, res, adminEppn) => {
  const key = typeof req.query.key === "string" ? req.query.key : "";
  // キーの形に合わないものは、DB を引かずに 404（URL の値をそのままログに出さないためでもある）
  if (!isTenantKey(key)) {
    return res.status(404).json(NOT_FOUND);
  }

  if (req.method === "POST") {
    const fields = checkStaffFields(req.body);
    if ("message" in fields) {
      return res.status(400).json({ error: { errorMessage: fields.message } });
    }
    const result = await addStaff(key, fields.value);
    if (result === "not_found") {
      return res.status(404).json(NOT_FOUND);
    }
    if (result === "duplicate") {
      return res.status(409).json({ error: { errorMessage: "この eppn は、すでにこのテナントの職員です" } });
    }
    loggerInfo(`admin: add staff key=${key} staff=${fields.value.eppn} eppn=${adminEppn}`);
    return res.status(201).json({ eppn: fields.value.eppn });
  }

  const eppn: unknown = req.body?.eppn;
  if (!isStaffEppnToRemove(eppn)) {
    return res.status(400).json({ error: { errorMessage: "消す eppn を指定してください" } });
  }
  if ((await removeStaff(key, eppn)) === "not_found") {
    return res.status(404).json({ error: { errorMessage: "このテナントの職員に、その eppn はありません" } });
  }
  loggerInfo(`admin: remove staff key=${key} staff=${JSON.stringify(eppn)} eppn=${adminEppn}`);
  return res.status(200).json({ eppn });
});
