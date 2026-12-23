/**
 * @jest-environment jsdom
 */
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import React from "react";

import { adminApi } from "@/components/admin/adminApi";
import EditTenant from "@/pages/admin/tenants/[key]";
import { httpError, renderScreen } from "@/test/helpers/screen";

jest.mock("next/router", () => ({ useRouter: () => ({ push: jest.fn(), query: { key: "univ-a" } }) }));
// 画面のファイルが読み込むサーバー側の処理は、ここでは使わない
jest.mock("@/lib/auth", () => ({ requireSystemAdminPage: jest.fn() }));

const get = jest.spyOn(adminApi, "get");
const put = jest.spyOn(adminApi, "put");
const post = jest.spyOn(adminApi, "post");
const del = jest.spyOn(adminApi, "delete");

const tenant = { key: "univ-a", name: "A 大学", userlistTitle: "", status: "inactive", staff: [], topLinks: [] };
const loaded = (change = {}) => ({ data: { tenant: { ...tenant, ...change } } });

const open = async () => {
  renderScreen(<EditTenant loginUser={{ displayName: "テスト 管理者" }} hasStaffTenants={false} />);
  return (await screen.findByLabelText(/テナント名/)) as HTMLInputElement;
};

beforeEach(() => {
  for (const mock of [get, put, post, del]) mock.mockReset();
});

test("保存を断られ、読み直しにも失敗したら、画面の内容が古いかもしれないことを伝える", async () => {
  get.mockResolvedValueOnce(loaded()).mockRejectedValue(httpError(500, { error: { errorMessage: "サーバーで問題が起きました" } }));
  put.mockRejectedValue(httpError(409, { error: { errorMessage: "ほかの管理者が先に変えていました" } }));
  const name = await open();

  fireEvent.submit(name.closest("form")!);

  expect(
    await screen.findByText(/ほかの管理者が先に変えていました。最新の内容も読み直せませんでした（サーバーで問題が起きました）。画面を読み込み直してください/),
  ).toBeTruthy();
});

test("保存の失敗のあとの読み直しが、ほかの読み直しに追い越されても、最新の内容が届くまで入力を止めておく", async () => {
  const waiting: ((value: unknown) => void)[] = [];
  get.mockResolvedValueOnce(loaded()).mockImplementation(() => new Promise((resolve) => waiting.push(resolve)));
  put.mockRejectedValue(httpError(409, { error: { errorMessage: "ほかの管理者が先に変えていました" } }));
  post.mockResolvedValue({ data: {} });
  const name = await open();

  fireEvent.submit(name.closest("form")!);
  await waitFor(() => expect(waiting).toHaveLength(1));
  // 読み直しを待つ間に、職員を足す（もう 1 つの読み直しが始まる）
  fireEvent.change(screen.getByLabelText(/eppn/), { target: { value: "staff2@example.org" } });
  fireEvent.submit(screen.getByLabelText(/eppn/).closest("form")!);
  await waitFor(() => expect(waiting).toHaveLength(2));

  // 古いほうの読み直しだけが終わっても、まだ入力できない
  await act(async () => waiting[0](loaded({ name: "古い名前" })));
  expect(name.disabled).toBe(true);

  await act(async () => waiting[1](loaded({ name: "新しい名前" })));
  await waitFor(() => expect(name.disabled).toBe(false));
  expect(name.value).toBe("新しい名前");
});

test.each([
  ["時間切れなら、画面から消せないことがあると伝える", 503, true],
  ["ほかの失敗なら、伝えない", 500, false],
])("完全に削除の失敗：%s", async (_label, status, guided) => {
  get.mockResolvedValue(loaded());
  del.mockRejectedValue(httpError(status, { error: { errorMessage: "失敗の理由" } }));
  await open();

  fireEvent.click(screen.getByRole("button", { name: "完全に削除" }));
  fireEvent.change(await screen.findByLabelText("確かめのため、キーを入力してください"), { target: { value: "univ-a" } });
  fireEvent.click(screen.getByRole("button", { name: "完全に削除する" }));

  await screen.findByText(/失敗の理由/);
  expect(screen.queryByText(/運用の手順書の方法で消してください/) !== null).toBe(guided);
});

test("完全に削除が nginx の時間切れ（504）になったら、結果を確かめることと、画面から消せないことがあると伝える", async () => {
  get.mockResolvedValue(loaded());
  del.mockRejectedValue(httpError(504, "<html></html>"));
  await open();

  fireEvent.click(screen.getByRole("button", { name: "完全に削除" }));
  fireEvent.change(await screen.findByLabelText("確かめのため、キーを入力してください"), { target: { value: "univ-a" } });
  fireEvent.click(screen.getByRole("button", { name: "完全に削除する" }));

  expect(await screen.findByText(/結果を確かめてください。.*運用の手順書の方法で消してください/)).toBeTruthy();
});
