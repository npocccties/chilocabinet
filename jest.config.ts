import nextJest from "next/jest";

const createJestConfig = nextJest({
  dir: "./",
});

/** @type {import('jest').Config} */
const customJestConfig = {
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/$1" },
  testMatch: ["**/?(*.)+(spec|test).[jt]s?(x)"],
  // テストは API（サーバー側）だけなので、ブラウザの環境はいらない
  testEnvironment: "node",
  // ビルドの出力（standalone の package.json など）を読まない
  modulePathIgnorePatterns: ["<rootDir>/.next/"],
};

export default createJestConfig(customJestConfig);
