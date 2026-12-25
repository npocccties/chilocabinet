import nextJest from "next/jest";

const createJestConfig = nextJest({
  dir: "./",
});

/** @type {import('jest').Config} */
const customJestConfig = {
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/$1" },
  // テストは pages の外（test/ など）に置く。pages の下に置くと、Next.js がそのファイルも画面や API のルートとしてビルドする
  testMatch: ["**/?(*.)+(spec|test).[jt]s?(x)"],
  // 既定は API（サーバー側）のテストの環境。画面のテストは、ファイルの先頭の @jest-environment jsdom でブラウザの環境にする
  testEnvironment: "node",
  // ビルドの出力（standalone の package.json など）を読まない
  modulePathIgnorePatterns: ["<rootDir>/.next/"],
};

// jose は ESM だけで配られているので、変換の対象にする（next/jest の既定は node_modules を変換しない）
const jestConfig = async () => {
  const config = await createJestConfig(customJestConfig)();
  return {
    ...config,
    transformIgnorePatterns: ["/node_modules/(?!jose/)", "^.+\\.module\\.(css|sass|scss)$"],
  };
};

export default jestConfig;
