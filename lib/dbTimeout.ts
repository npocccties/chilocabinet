// DB の待ちの打ち切り。nginx が応答を待つ時間（既定 60 秒）より先に、なるべくアプリが応答を返せるようにする
// （上限は問い合わせ 1 つごとなので、長い問い合わせが続くと、合わせて 60 秒を超えることはある）。
// Prisma のトランザクションの timeout は、DB で待っている最中の問い合わせを止めない（終わってから失敗にする）ので、
// 接続の設定（lock_timeout・statement_timeout）で、DB の側で止める。止められた書き込みは、何も保存しない

/**
 * ほかの書き込みや完全に削除が持つロックを待つ時間の上限。待つ間は DB の接続を 1 つ使うので、短くする。
 * PostgreSQL はロックごとに数えるので、同じ行をほかにも待っている人がいると、合わせて 20 秒以上待つことがある
 */
export const LOCK_TIMEOUT_MS = 10_000;

/** 1 つの問い合わせにかける時間の上限（ロックの待ちを含む） */
export const STATEMENT_TIMEOUT_MS = 45_000;

/**
 * トランザクション全体の時間の既定の上限。過ぎたら、次の問い合わせをせずに取り消す（実行中の問い合わせは止めない）。
 * Prisma の既定は 5 秒で、提出の多いテナントの「全て削除」や CSV の書き出しが打ち切られるので、延ばす
 */
export const TRANSACTION_TIMEOUT_MS = 50_000;

/** 時間切れのときに画面に出す文 */
export const DB_TIMEOUT_MESSAGE = "時間内に終わりませんでした。しばらくしてから、もう一度試してください";

// PostgreSQL のエラーの番号：55P03 は lock_timeout、57014 は statement_timeout や、DB の管理者による取り消し
const PG_TIMEOUT_CODES = ["55P03", "57014"];

/** DB の待ちの時間切れか（DB に接続できない・制約に反するなど、ほかの失敗は false） */
export const isDbTimeout = (err: unknown): boolean => {
  if (!(err instanceof Error)) {
    return false;
  }
  const { code, meta } = err as Error & { code?: unknown; meta?: { driverAdapterError?: { cause?: { originalCode?: string } } } };
  return (
    // Prisma のトランザクションの時間切れ（まれな、ほかのトランザクションの失敗も含む。どれも保存されない）
    code === "P2028" ||
    PG_TIMEOUT_CODES.includes(meta?.driverAdapterError?.cause?.originalCode ?? "") ||
    // 接続の空き待ちの時間切れ（pg のプールは、番号のないエラーを投げる）
    err.message === "timeout exceeded when trying to connect"
  );
};
