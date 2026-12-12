import { classifyVerifierReport } from "./openBadgeVerifier";

jest.mock("@/lib/logger", () => ({
  loggerError: jest.fn(),
  loggerWarn: jest.fn(),
  loggerInfo: jest.fn(),
  loggerDebug: jest.fn(),
}));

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

  test("旧い URL からの転送で id が変わった警告だけなら valid", () => {
    expect(classifyVerifierReport({ valid: true, messages: [idMismatchWarning] })).toEqual({ status: "valid" });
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
      messages: [{ name: "FETCH_HTTP_NODE", result: "FetchNotAllowedError: lms.example.org", messageLevel: "ERROR" }],
    };

    expect(classifyVerifierReport(report).status).toBe("invalid");
  });

  test("レポートの形が想定外なら unavailable", () => {
    expect(classifyVerifierReport(undefined).status).toBe("unavailable");
  });
});
