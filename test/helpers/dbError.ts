/** Prisma が投げる DB の失敗と同じ形のエラー（code は Prisma の番号、pgCode は PostgreSQL の番号） */
export const dbError = (code: string, pgCode?: string): Error =>
  Object.assign(new Error("db error"), {
    code,
    meta: pgCode ? { driverAdapterError: { cause: { originalCode: pgCode } } } : {},
  });
