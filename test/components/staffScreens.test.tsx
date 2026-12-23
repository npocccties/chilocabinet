/**
 * @jest-environment jsdom
 */
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import React from "react";

import { Header } from "@/components/Header";
import { BadgeList } from "@/components/pages/BadgeList";
import { BadgeUserList } from "@/components/pages/BadgeUserList";
import { TopPage } from "@/components/pages/TopPage";
import { UserList } from "@/components/pages/UserList";
import { saveSubmitterCsv } from "@/components/submitterCsv";
import { AppPage } from "@/share/store/appState/main";
import { TenantScreen, httpError, renderScreen, renderTenantScreen } from "@/test/helpers/screen";

jest.mock("next/router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/components/submitterCsv", () => ({ saveSubmitterCsv: jest.fn() }));

const get = jest.spyOn(axios, "get");
const put = jest.spyOn(axios, "put");
const post = jest.spyOn(axios, "post");

const TIMEOUT_MESSAGE = "時間内に終わりませんでした";
const timeoutError = () => httpError(503, { error: { errorMessage: TIMEOUT_MESSAGE } });

const badge = {
  badgeClassId: "https://lms.example.org/badges/1",
  badgeKey: "key1",
  badgeName: "テストバッジ",
  badgeIssuerName: "発行者",
  _count: { userID: 1 },
};
const submitter = {
  userID: "u1@example.org",
  userName: "テスト 学習者",
  userEMail: "u1@example.org",
  submittedAt: "2026-12-01T00:00:00.000Z",
  downloadedAt: null,
};

beforeEach(() => {
  for (const mock of [get, put, post]) mock.mockReset();
  jest.mocked(saveSubmitterCsv).mockReset();
  // 画面の部品が、開発のために出すログを止める
  jest.spyOn(console, "log").mockImplementation(() => {});
});

describe("読み込みの失敗と、やり直し", () => {
  test.each([
    ["学習者の設定", AppPage.UserList, <UserList key="u" />, { userID: [{ userID: "u1@example.org", userName: "テスト 学習者" }], userIDNotApp: [] }, "テスト 学習者"],
    ["バッジ提出状況の確認", AppPage.BadgeList, <BadgeList key="b" />, { list: [badge] }, "テストバッジ"],
    [
      "提出者一覧",
      AppPage.BadgeUserList,
      <BadgeUserList key="s" />,
      { badgeName: "テストバッジ", badgeClassId: badge.badgeClassId, list: [submitter], listNotApp: [] },
      "テスト 学習者",
    ],
    ["トップ", AppPage.TopPage, <TopPage key="t" />, { groups: [{ heading: "単位連携", links: [{ label: "リンク", url: "https://links.example.org/" }] }] }, "単位連携"],
  ])("%s：理由と「もう一度読み込む」を出し、押すと読み直して中身を出す", async (_label, page, ui, data, expected) => {
    get.mockRejectedValueOnce(timeoutError()).mockResolvedValue({ data });
    renderTenantScreen(page, ui, "key1");

    await screen.findByText(new RegExp(TIMEOUT_MESSAGE));
    expect(screen.queryByText(expected)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));

    expect(await screen.findByText(expected)).toBeTruthy();
    expect(screen.queryByText(new RegExp(TIMEOUT_MESSAGE))).toBeNull();
    expect(get).toHaveBeenCalledTimes(2);
  });
});

describe("0 件のとき", () => {
  test("バッジがなければ、表を出さずにそのことを伝える。「全て削除」は、学習者を消すために残す", async () => {
    get.mockResolvedValue({ data: { list: [] } });
    renderTenantScreen(AppPage.BadgeList, <BadgeList />);

    expect(await screen.findByText("まだ提出されたバッジはありません")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("button", { name: "全て削除" })).toBeTruthy();
  });

  test("登録のない ID がなければ、そのことと、戻るボタンを出す", async () => {
    get.mockResolvedValue({ data: { userID: [], userIDNotApp: [] } });
    renderTenantScreen(AppPage.UserListNotApp, <UserList />);

    expect(await screen.findByText("学習者として登録されていないIDからの提出はありません")).toBeTruthy();
    expect(screen.getByRole("button", { name: "学習者の設定に戻る" })).toBeTruthy();
  });
});

test("学習者の登録に失敗したら、API が返した理由をダイアログに出す", async () => {
  get.mockResolvedValue({ data: { userID: [], userIDNotApp: [] } });
  put.mockRejectedValue(timeoutError());
  renderTenantScreen(AppPage.UserList, <UserList />);

  const file = Object.assign(new File(["x"], "a.csv", { type: "text/csv" }), { text: async () => "u1@example.org,テスト\r\n" });
  fireEvent.change(await screen.findByLabelText("学習者のCSVファイル"), { target: { files: [file] } });
  fireEvent.click(screen.getByRole("button", { name: "学習者リストアップロード" }));
  fireEvent.click(await screen.findByRole("button", { name: "OK" }));

  expect(await screen.findByText(new RegExp(`学習者の登録を更新できませんでした。${TIMEOUT_MESSAGE}`))).toBeTruthy();
});

// 表とダイアログを一緒に出す画面では、役割（role）で探すと 1 回に 1 秒ほどかかるので、表示の文字で探す
test("CSV の書き出しを待つ間に別の画面へ移っても、書き出した日時が付いた分のファイルは保存する", async () => {
  get.mockResolvedValue({ data: { badgeName: "テストバッジ", badgeClassId: badge.badgeClassId, list: [submitter], listNotApp: [] } });
  let respond: (value: unknown) => void = () => {};
  post.mockReturnValue(new Promise((resolve) => (respond = resolve)));
  const view = renderTenantScreen(AppPage.BadgeUserList, <BadgeUserList />, "key1");

  fireEvent.click(await screen.findByText("CSVダウンロード"));
  fireEvent.click(await screen.findByLabelText("対面"));
  fireEvent.click(screen.getByLabelText("情報教育関係"));
  fireEvent.click(screen.getByText("OK"));
  await waitFor(() => expect(post).toHaveBeenCalled());

  view.unmount();
  const records = [{ userID: "u1@example.org", badgeName: "テストバッジ" }];
  await act(async () => respond({ data: { exportData: records } }));

  expect(saveSubmitterCsv).toHaveBeenCalledWith(records, expect.objectContaining({ trainingThemes: ["情報教育関係"] }));
});

test("CSV の終了日が開始日より前なら、終了日の欄に誤りを出し、書き出さない", async () => {
  get.mockResolvedValue({ data: { badgeName: "テストバッジ", badgeClassId: badge.badgeClassId, list: [submitter], listNotApp: [] } });
  renderTenantScreen(AppPage.BadgeUserList, <BadgeUserList />, "key1");

  fireEvent.click(await screen.findByText("CSVダウンロード"));
  fireEvent.change(await screen.findByLabelText("開始日"), { target: { value: "2026-12-10" } });
  fireEvent.change(screen.getByLabelText("終了日"), { target: { value: "2026-12-01" } });
  fireEvent.click(screen.getByText("OK"));

  const message = await screen.findByText("終了日は開始日以降にしてください");
  expect(message.parentElement?.contains(screen.getByLabelText("終了日"))).toBe(true);
  expect(post).not.toHaveBeenCalled();
});

test("別の画面へ移ると、前の画面の遅れた応答は捨て、移った先の一覧を読み込んで出す", async () => {
  // Next.js の画面の移動と同じく、前の画面の枠をなくして、次の画面の枠を新しく作る
  const Site: React.FC = () => {
    const [moved, setMoved] = React.useState(false);
    return (
      <>
        <button onClick={() => setMoved(true)}>移る</button>
        {moved ? (
          <TenantScreen key="badges" page={AppPage.BadgeList}>
            <BadgeList />
          </TenantScreen>
        ) : (
          <TenantScreen key="learners" page={AppPage.UserList}>
            <UserList />
          </TenantScreen>
        )}
      </>
    );
  };
  let respondLearners: (value: unknown) => void = () => {};
  get.mockReturnValueOnce(new Promise((resolve) => (respondLearners = resolve))).mockResolvedValue({ data: { list: [badge] } });
  renderScreen(<Site />);
  await waitFor(() => expect(get).toHaveBeenCalledTimes(1));

  fireEvent.click(screen.getByRole("button", { name: "移る" }));
  await act(async () => respondLearners({ data: { userID: [{ userID: "u1@example.org", userName: "テスト 学習者" }], userIDNotApp: [] } }));

  expect(await screen.findByText("テストバッジ")).toBeTruthy();
  expect(screen.queryByText("テスト 学習者")).toBeNull();
  expect(get).toHaveBeenCalledTimes(2);
});

// ブラウザの戻る・進むで、URL だけが変わる移動（画面の中のリンクは、ダイアログや読み込みの間は押せない）
const MoveSite: React.FC<{ from: React.ReactNode; to: React.ReactNode }> = ({ from, to }) => {
  const [moved, setMoved] = React.useState(false);
  return (
    <>
      <button onClick={() => setMoved(true)}>移る</button>
      {moved ? to : from}
    </>
  );
};

test("ダイアログを開いたまま別の画面へ移ると、前の画面のダイアログは残らない", async () => {
  get.mockResolvedValueOnce({ data: { list: [badge] } }).mockResolvedValue({ data: { userID: [], userIDNotApp: [] } });
  renderScreen(
    <MoveSite
      from={<TenantScreen key="badges" page={AppPage.BadgeList}><BadgeList /></TenantScreen>}
      to={<TenantScreen key="learners" page={AppPage.UserList}><UserList /></TenantScreen>}
    />,
  );
  fireEvent.click(await screen.findByText("全て削除"));
  expect(await screen.findByText("登録情報の全削除")).toBeTruthy();

  fireEvent.click(screen.getByText("移る"));

  expect(await screen.findByText("学習者が登録されていません")).toBeTruthy();
  expect(screen.queryByText("登録情報の全削除")).toBeNull();
});

test("読み込みの途中でテナントの画面を離れても、上部のバーのリンクは押せる", async () => {
  get.mockReturnValue(new Promise(() => {}));
  renderScreen(
    <MoveSite
      from={<TenantScreen key="learners" page={AppPage.UserList}><UserList /></TenantScreen>}
      to={<Header onOpen={() => {}} isSystemAdmin />}
    />,
  );
  await waitFor(() => expect(get).toHaveBeenCalled());

  fireEvent.click(screen.getByText("移る"));

  expect(screen.getByText("管理画面へ").closest("a")?.getAttribute("href")).toBe("/admin");
});
