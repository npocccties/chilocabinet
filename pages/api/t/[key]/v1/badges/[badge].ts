import { withTenantApi } from "@/lib/auth";
import { findBadgeClassIdByKey, listBadgeSubmitters } from "@/lib/tenantDb";

// バッジごとの提出者（同じ人は最新の提出だけ）。学習者として登録されている人と、いない人に分ける
export default withTenantApi(["GET"], async (req, res, tenant) => {
  const badgeKey = typeof req.query.badge === "string" ? req.query.badge : "";
  const badgeClassId = await findBadgeClassIdByKey(tenant.tenantId, badgeKey);
  if (!badgeClassId) {
    return res.status(404).json({ msg: "ERROR: Missing badge specified." });
  }

  const rows = await listBadgeSubmitters(tenant.tenantId, badgeClassId);
  const toIso = (date: Date | null) => (date == null ? null : date.toISOString());
  return res.status(200).json({
    badgeName: rows[0]?.badgeName ?? null,
    badgeClassId,
    list: rows
      .filter((row) => row.userIDInfo != null)
      .map((row) => ({
        userID: row.userID,
        userName: row.userIDInfo?.userName,
        userEMail: row.userEMail,
        submittedAt: toIso(row.submittedAt),
        downloadedAt: toIso(row.downloadedAt),
      })),
    listNotApp: rows
      .filter((row) => row.userIDInfo == null)
      .map((row) => ({ userID: row.userID, userEMail: row.userEMail, submittedAt: toIso(row.submittedAt) })),
    msg: null,
  });
});
