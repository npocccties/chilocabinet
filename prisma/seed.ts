import { faker } from "@faker-js/faker";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

import { UserIDs_Test_1, SubmittedBadges_Test_1 } from "./testdata/testdata_1";

// seed は最初に表の全件を消すので、接続先が決まっていなければ止め、どこを消すかを表示してから進める。
// （pg は接続先が渡されないと PGHOST などや localhost に黙ってつなぐため）
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL が設定されていません。seed は表の全件を消すので、接続先を確かめてから実行してください。");
}
let target: URL;
try {
  target = new URL(databaseUrl);
} catch {
  throw new Error("DATABASE_URL を URL として読めません。パスワードに記号（@ # / など）があるときは、URL エンコードしてください。");
}
console.log(`seed の対象（全件を消してから入れ直す）: ${target.hostname}:${target.port || "5432"}${target.pathname}`);

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl, connectionTimeoutMillis: 10_000 }) });

// テスト用のテナント（架空のキー・名前）。職員は環境変数 SEED_STAFF_EPPN があれば、その eppn を登録する
const SEED_TENANT_KEY = "test-tenant";

async function main() {
  // テナントに関わる表を、外部キーの順に全部消す
  await prisma.$transaction([
    prisma.topLinks.deleteMany({}),
    prisma.topLinkGroups.deleteMany({}),
    prisma.staff.deleteMany({}),
    prisma.submittedBadges.deleteMany({}),
    prisma.users.deleteMany({}),
    prisma.tenants.deleteMany({}),
  ]);

  const tenant = await prisma.tenants.create({
    data: { tenantKey: SEED_TENANT_KEY, tenantName: "テスト用のテナント", userlistTitle: "テスト用" },
  });

  const staffEppn = process.env.SEED_STAFF_EPPN?.trim();
  if (staffEppn) {
    await prisma.staff.create({ data: { tenantId: tenant.tenantId, eppn: staffEppn, memo: "seed" } });
  }

  await prisma.topLinkGroups.create({
    data: {
      tenantId: tenant.tenantId,
      heading: "単位連携",
      sortOrder: 1,
      links: { create: [{ label: "単位連携キャビネット", url: "https://example.org/", sortOrder: 1 }] },
    },
  });

  await prisma.users.createMany({
    data: UserIDs_Test_1.map((user) => ({ ...user, tenantId: tenant.tenantId })),
  });

  await prisma.submittedBadges.createMany({
    data: SubmittedBadges_Test_1.map((badge) => ({ ...badge, tenantId: tenant.tenantId })),
  });

  console.log(`seed: テナント ${SEED_TENANT_KEY}（/t/${SEED_TENANT_KEY}）を作りました${staffEppn ? `。職員：${staffEppn}` : ""}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
