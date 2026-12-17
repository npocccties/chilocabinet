// ログインまわりの送り先（proxy からも読むので、DB の部品を読み込まない小さな部品にしておく）

// 未ログインのときの送り先（学認・Orthros の SP がログインさせ、session_cookie を付けて戻す）
export const loginRedirectUrl = (): string => process.env.get_session_redirect_url || "/redirect";
