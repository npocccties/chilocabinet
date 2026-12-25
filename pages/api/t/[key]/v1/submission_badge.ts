import { loggerWarn } from "@/lib/logger";
import { handleSubmissionBadge } from "@/lib/submissionBadge";
import { findTenantByKey } from "@/lib/tenantDb";
import { isTenantKey } from "@/lib/tenantKey";

import type { NextApiRequest, NextApiResponse } from "next";

// 提出の受け口（ウォレットのサーバーから呼ばれる。ログインは要らず、VC の署名とバッジの検証で守る）。
// ウォレットの提出先の URL を https://キャビネット/t/テナントのキー にすると、ここに届く。
// 使わない・削除したテナントや、存在しないキーへの提出は、どれも同じ応答（400・理由コード 100）で断る。
// ウォレットは理由コード 100 を「その他のエラー」として扱う。使わないキーと存在しないキーは同じ応答なので、区別できない（使うテナントのキーかどうかは、ほかの応答から分かる。ウォレットが使う口なので避けられない）
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ reason_code: 100, reason_msg: "Error, method not allowed." });
  }
  const tenantKey = typeof req.query.key === "string" ? req.query.key : "";
  // キーの形に合わないものは、DB を引かずに断る（ログインなしで呼べる口なので、無駄な問い合わせをさせない）
  const tenant = isTenantKey(tenantKey) ? await findTenantByKey(tenantKey) : null;
  if (!tenant || tenant.status !== "active") {
    // 送られてきたキーは、ログを偽装されたり膨らまされたりしないよう、キーに使える文字だけを 32 文字まで出す
    const safeKey = tenantKey.replace(/[^a-z0-9-]/g, "?").slice(0, 32);
    loggerWarn(`API submission_badge: rejected, tenant not accepting. key=${safeKey}`);
    return res.status(400).json({ reason_code: 100, reason_msg: "Error, submission is not accepted." });
  }
  return handleSubmissionBadge(req, res, tenant);
}
