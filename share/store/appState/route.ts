// いま画面に出しているテナントの画面の URL（テナントのキー・画面・値）。テナントの画面の枠（TenantPage）が、URL を移るたびに書き換える。
// 通信の応答が届いたときに、頼んだときの URL と今の URL が同じかを確かめ、違えば（ブラウザの戻る・進むで別の画面や別のテナントへ移っていれば）
// 応答を画面の状態に書かない。前の画面・前のテナントのデータで、今の画面を上書きしないため。
let currentRoute: string | null = null;

export const setCurrentRoute = (route: string | null): void => {
  currentRoute = route;
};

export const isCurrentRoute = (route: string | null | undefined): boolean => route != null && route === currentRoute;
