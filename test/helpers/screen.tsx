import { ChakraProvider } from "@chakra-ui/react";
import { render } from "@testing-library/react";
import { Provider } from "jotai";
import React from "react";

import { TenantPage } from "@/components/TenantPage";

// 画面の部品のテスト（ファイルの先頭に @jest-environment jsdom を書く）で使う道具

// jsdom にない API。表とダイアログの部品が使う
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
  onchange: null,
})) as typeof window.matchMedia;
window.scrollTo = () => {};
Element.prototype.scrollTo ??= () => {};

export const renderScreen = (ui: React.ReactElement) =>
  render(
    <ChakraProvider>
      <Provider>{ui}</Provider>
    </ChakraProvider>,
  );

/** 職員の画面を、テナントの画面の枠に入れたもの（枠が、画面を開いたときの読み込みを始める） */
export const TenantScreen: React.FC<{ page: string; param?: string | null; children: React.ReactNode }> = ({ page, param = null, children }) => (
  <TenantPage
    loginUser={{ displayName: "テスト 職員" }}
    tenant={{ key: "univ-a", name: "A 大学", userlistTitle: "" }}
    tenantCount={1}
    isSystemAdmin={false}
    page={page}
    header={page}
    param={param}
  >
    {children}
  </TenantPage>
);

export const renderTenantScreen = (page: string, children: React.ReactNode, param: string | null = null) =>
  renderScreen(
    <TenantScreen page={page} param={param}>
      {children}
    </TenantScreen>,
  );

/** axios が投げる、応答のある失敗と同じ形のエラー */
export const httpError = (status: number, data: unknown = {}): Error =>
  Object.assign(new Error(`status ${status}`), { isAxiosError: true, response: { status, data } });
