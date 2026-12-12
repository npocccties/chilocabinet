import axios from "axios";

import { classifyVerifierReport, requestVerifier } from "./openBadgeVerifier";

jest.mock("@/lib/logger", () => ({
  loggerError: jest.fn(),
  loggerWarn: jest.fn(),
  loggerInfo: jest.fn(),
  loggerDebug: jest.fn(),
}));
jest.mock("axios");

const mockAxiosPost = axios.post as jest.Mock;

// openbadges-validator-core のレポート（IMS の検証サイトで Moodle の授与を検証した結果を、架空の値にしたもの）
const ASSERTION_ID = "https://lms.example.org/badges/json/assertion.php?b=0123456789abcdef0123456789abcdef01234567";
const BADGE_ID = "https://lms.example.org/badges/json/badge.php?id=2&obversion=v2p0";
const idMismatchWarning = {
  name: "REPORT_MESSAGE",
  success: false,
  result: `Node fetched from source https://lms.example.org/badges/assertion.php?b=0123 declared its id as ${ASSERTION_ID}`,
  messageLevel: "WARNING",
};

describe("classifyVerifierReport", () => {
  test("エラーがなければ valid", () => {
    expect(classifyVerifierReport({ valid: true, messages: [] })).toEqual({ status: "valid" });
  });

  test("旧い URL からの転送で id が変わった警告があっても、valid: true なら valid", () => {
    expect(classifyVerifierReport({ valid: true, messages: [idMismatchWarning] })).toEqual({ status: "valid" });
  });

  test("valid: false で WARNING しかないときは、エラー 0 件の invalid（今の動き）", () => {
    // 検証サービスが警告だけで valid: false を返すことは想定していない。今の分類の結果を固めておく
    expect(classifyVerifierReport({ valid: false, messages: [idMismatchWarning] })).toEqual({
      status: "invalid",
      reason: "verifier reported 0 error(s): ",
    });
  });

  test("バッジが無効で中身を取れなかったときのエラーは invalid（再試行しない）", () => {
    const report = {
      valid: false,
      messages: [
        idMismatchWarning,
        {
          name: "DETECT_AND_VALIDATE_NODE_CLASS",
          success: false,
          result: "<class 'NotImplementedError'> ['NotImplementedError: Chosen OBClass None not implemented yet.\\n']",
          messageLevel: "ERROR",
          node_id: BADGE_ID,
        },
      ],
    };

    expect(classifyVerifierReport(report)).toEqual({
      status: "invalid",
      reason: "verifier reported 1 error(s): DETECT_AND_VALIDATE_NODE_CLASS",
    });
  });

  test("取得の一時的な失敗だけなら unavailable", () => {
    const report = {
      valid: false,
      messages: [{ name: "FETCH_HTTP_NODE", result: "TemporaryFetchError: HTTP 503", messageLevel: "ERROR" }],
    };

    expect(classifyVerifierReport(report).status).toBe("unavailable");
  });

  test("取得先が許可リストにないときは invalid", () => {
    const report = {
      valid: false,
      // 取得の失敗の語（Timeout）を含んでいても、許可リストの外なら一時的な失敗として扱わない
      messages: [
        { name: "FETCH_HTTP_NODE", result: "FetchNotAllowedError: lms.example.org (Timeout)", messageLevel: "ERROR" },
      ],
    };

    expect(classifyVerifierReport(report).status).toBe("invalid");
  });

  test("取得の一時的な失敗と、バッジ自体のエラーが混ざっていれば invalid", () => {
    const report = {
      valid: false,
      messages: [
        { name: "FETCH_HTTP_NODE", result: "TemporaryFetchError: HTTP 503", messageLevel: "ERROR" },
        { name: "VALIDATE_PROPERTY", result: "Required property badge not present", messageLevel: "ERROR" },
      ],
    };

    expect(classifyVerifierReport(report)).toEqual({
      status: "invalid",
      reason: "verifier reported 2 error(s): FETCH_HTTP_NODE, VALIDATE_PROPERTY",
    });
  });

  test("取得の一時的な失敗と、それに連鎖した前提のエラーだけなら unavailable", () => {
    const report = {
      valid: false,
      messages: [
        { name: "FETCH_HTTP_NODE", result: "TemporaryFetchError: HTTP 503", messageLevel: "ERROR" },
        { name: "VALIDATE_EXTENSION_NODE", result: "Task could not run due to unmet prerequisites.", messageLevel: "ERROR" },
      ],
    };

    expect(classifyVerifierReport(report).status).toBe("unavailable");
  });

  test("前提のエラーだけ（取得の失敗がない）なら invalid（今の動き）", () => {
    // コードのコメントでは前提のエラーを「単独ではバッジ不正の根拠にしない」としているが、
    // 取得の失敗を伴わないときは invalid になる。今の分類の結果を固めておく
    const report = {
      valid: false,
      messages: [
        { name: "VALIDATE_EXTENSION_NODE", result: "Task could not run due to unmet prerequisites.", messageLevel: "ERROR" },
      ],
    };

    expect(classifyVerifierReport(report).status).toBe("invalid");
  });

  test("valid が真偽値でなければ unavailable", () => {
    expect(classifyVerifierReport({ valid: "true", messages: [] }).status).toBe("unavailable");
  });

  test("レポートの形が想定外なら unavailable", () => {
    expect(classifyVerifierReport(undefined).status).toBe("unavailable");
  });
});

describe("requestVerifier", () => {
  const VERIFIER_URL = "http://verifier.example.org/";
  const metadata = { id: ASSERTION_ID };
  const httpError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { response: { status } });

  beforeEach(() => {
    jest.resetAllMocks();
  });

  test("授与の JSON を文字列にして送り、返ってきたレポートを分類する", async () => {
    mockAxiosPost.mockResolvedValue({ data: { report: { valid: true, messages: [] } } });

    await expect(requestVerifier(VERIFIER_URL, metadata)).resolves.toEqual({ status: "valid" });
    expect(mockAxiosPost).toHaveBeenCalledWith(
      VERIFIER_URL,
      { data: JSON.stringify(metadata) },
      expect.objectContaining({ headers: { Accept: "application/json" } }),
    );
  });

  test.each([408, 429])("検証サービスが %i を返したら unavailable（再試行の対象）", async (status) => {
    mockAxiosPost.mockRejectedValue(httpError(status));

    await expect(requestVerifier(VERIFIER_URL, metadata)).resolves.toEqual({
      status: "unavailable",
      reason: `verifier request failed: HTTP ${status}`,
    });
  });

  test.each([400, 404, 422])("検証サービスが %i を返したら invalid", async (status) => {
    mockAxiosPost.mockRejectedValue(httpError(status));

    await expect(requestVerifier(VERIFIER_URL, metadata)).resolves.toEqual({
      status: "invalid",
      reason: `verifier rejected the request: HTTP ${status}`,
    });
  });

  test("検証サービスが 5xx を返したら unavailable", async () => {
    mockAxiosPost.mockRejectedValue(httpError(503));

    await expect(requestVerifier(VERIFIER_URL, metadata)).resolves.toEqual({
      status: "unavailable",
      reason: "verifier request failed: HTTP 503",
    });
  });

  test("検証サービスにつながらなければ unavailable", async () => {
    mockAxiosPost.mockRejectedValue(new Error("connect ECONNREFUSED"));

    await expect(requestVerifier(VERIFIER_URL, metadata)).resolves.toEqual({
      status: "unavailable",
      reason: "verifier request failed: connect ECONNREFUSED",
    });
  });
});
