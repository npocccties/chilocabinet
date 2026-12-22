import { withTenantApi } from "@/lib/auth";
import { listLearners, replaceLearners } from "@/lib/tenantDb";

// 学習者の設定
// GET：学習者の一覧と、提出はあるが学習者として登録されていない ID の一覧
// PUT：学習者を置き換える（本文 { upload: [{ id, name }, …] }。そのテナントの学習者だけを置き換える）
export default withTenantApi(["GET", "PUT"], async (req, res, tenant) => {
  if (req.method === "GET") {
    const { learners, unregistered } = await listLearners(tenant.tenantId);
    return res.status(200).json({ success: true, userID: learners, userIDNotApp: unregistered });
  }

  const result = parseUpload(req.body?.upload);
  if ("error" in result) {
    return res.status(400).json({ success: false, msg: result.error });
  }
  if (!(await replaceLearners(tenant.tenantId, result.rows))) {
    // 入口で確かめたあとに、テナントが使わない・完全に削除になった。入口で断るときと同じ応答にする
    return res.status(403).json({ error: { errorMessage: "使う権限がありません" } });
  }
  return res.status(200).json({ success: true, msg: "success" });
});

const MAX_ID_LENGTH = 254;
const MAX_NAME_LENGTH = 256;

const parseUpload = (
  value: unknown,
): { rows: { userID: string; userName: string }[] } | { error: string } => {
  let upload = value;
  if (typeof upload === "string") {
    try {
      upload = JSON.parse(upload);
    } catch {
      return { error: "ERROR: Upload data type is invalid." };
    }
  }
  if (!Array.isArray(upload)) return { error: "ERROR: Upload data type is invalid." };
  if (upload.length === 0) return { error: "ERROR: Upload data array size is 0." };

  const rows: { userID: string; userName: string }[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < upload.length; i++) {
    const item = upload[i] as { id?: unknown; name?: unknown } | null;
    const id = typeof item?.id === "string" ? item.id : "";
    const name = typeof item?.name === "string" ? item.name : "";
    if (id === "") return { error: `ERROR: param 'id' is none, index = ${i}` };
    if (name === "") return { error: `ERROR: param 'name' is none, index = ${i}` };
    if (id.length > MAX_ID_LENGTH) return { error: `ERROR: id string length over, max ${MAX_ID_LENGTH}, index = ${i}` };
    if (name.length > MAX_NAME_LENGTH) return { error: `ERROR: name string length over, max ${MAX_NAME_LENGTH}, index = ${i}` };
    if (seen.has(id)) return { error: `ERROR: param 'id' is duplicated, index = ${i}` };
    seen.add(id);
    rows.push({ userID: id, userName: name });
  }
  return { rows };
};
