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

async function main() {

  try{
    const [dbResult1, dbResult2] = await prisma.$transaction([
      prisma.users.deleteMany({}),
      prisma.submittedBadges.deleteMany({}),
    ]);
  }
  catch(e) {
    // no act
  }

  const userlist = UserIDs_Test_1;
  const badgelist = SubmittedBadges_Test_1;

  await prisma.users.createMany({
     data: userlist,
  });

  await prisma.submittedBadges.createMany({
     data: badgelist,
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
