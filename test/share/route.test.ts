import { isCurrentRoute, setCurrentRoute } from "@/share/store/appState/route";

// 通信の応答を画面に書くかの判定。頼んだときの画面の URL が、今の画面の URL と同じときだけ書く
describe("isCurrentRoute", () => {
  afterEach(() => setCurrentRoute(null));

  test("頼んだときと同じ画面なら、書いてよい", () => {
    setCurrentRoute("univ-a|BadgeList|");
    expect(isCurrentRoute("univ-a|BadgeList|")).toBe(true);
  });

  test("別のテナントや別の画面へ移っていたら、書かない", () => {
    setCurrentRoute("univ-b|BadgeList|");
    expect(isCurrentRoute("univ-a|BadgeList|")).toBe(false);
    expect(isCurrentRoute("univ-b|UserList|")).toBe(false);
  });

  test("テナントの画面を離れていたら（記録がなければ）、書かない", () => {
    setCurrentRoute(null);
    expect(isCurrentRoute("univ-a|BadgeList|")).toBe(false);
    expect(isCurrentRoute(null)).toBe(false);
    expect(isCurrentRoute(undefined)).toBe(false);
  });
});
