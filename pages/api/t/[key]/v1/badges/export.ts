import { withTenantApi } from "@/lib/auth";
import { exportBadgeSubmitters, findBadgeClassIdsByKeys } from "@/lib/tenantDb";

// CSV に書き出す提出者。本文 { badge_keys: [バッジの短い名前, …] }。書き出したバッジの提出に、書き出した日時を付ける
export default withTenantApi(["POST"], async (req, res, tenant) => {
  // 書き出すと日時が付くので、ほかのサイトのフォームから送られないよう、JSON の送信だけを受ける
  const contentType = (req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return res.status(415).json({ exportData: null, msg: "ERROR: Content-Type must be application/json." });
  }
  const badgeKeys: unknown = req.body?.badge_keys;
  if (!Array.isArray(badgeKeys) || badgeKeys.length === 0 || !badgeKeys.every((key) => typeof key === "string")) {
    return res.status(400).json({ exportData: null, msg: "ERROR: param badge_keys is invalid." });
  }

  const found = await findBadgeClassIdsByKeys(tenant.tenantId, badgeKeys as string[]);
  const badgeClassIds: string[] = [];
  for (const badgeKey of badgeKeys as string[]) {
    const badgeClassId = found.get(badgeKey);
    if (!badgeClassId) {
      return res.status(404).json({ exportData: null, msg: "ERROR: Missing badge specified." });
    }
    if (!badgeClassIds.includes(badgeClassId)) badgeClassIds.push(badgeClassId);
  }

  const rows = await exportBadgeSubmitters(tenant.tenantId, badgeClassIds);
  return res.status(200).json({
    exportData: rows.map((row) => ({ ...row, badgeIssuedOn: formatDateTime(row.badgeIssuedOn) })),
    msg: null,
  });
});

// CSV に書く発行日時の形（yyyy/MM/dd HH:mm:ss。今の CSV と同じ）
const formatDateTime = (date: Date | null): string | null => {
  if (date == null) return null;
  const pad = (value: number) => value.toString().padStart(2, "0");
  return (
    `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
};
