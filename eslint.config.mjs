import js from "@eslint/js";
import next from "eslint-config-next";
import prettier from "eslint-config-prettier/flat";
import importPlugin from "eslint-plugin-import";
import unusedImports from "eslint-plugin-unused-imports";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

// Next.js 16 で next lint がなくなったので、ESLint の flat config にした。
// ルールは前の .eslintrc.json のものを引き継いでいる。
export default defineConfig([
  globalIgnores([".next/**", "node_modules/**", "next-env.d.ts", "postgresql/**"]),
  ...next,
  {
    files: ["**/*.{js,jsx,ts,tsx}"],
    extends: [js.configs.recommended, tseslint.configs.base],
    plugins: { import: importPlugin, "unused-imports": unusedImports, "@typescript-eslint": tseslint.plugin },
    languageOptions: {
      globals: { ...globals.browser, ...globals.node, ...globals.jest },
    },
    rules: {
      // catch の引数は対象にしない（typescript-eslint v8 で既定が変わったため、前と同じ判定にそろえる）
      "@typescript-eslint/no-unused-vars": ["error", { caughtErrors: "none" }],
      "no-unused-vars": "off",
      "no-undef": "off",
      "no-irregular-whitespace": "error",
      "unused-imports/no-unused-imports": "warn",
      "no-useless-escape": "warn",
      // eslint-config-next 16 で増えた React Compiler 向けのルール。今の画面は、描画中に状態の変数を書き換える・
      // effect の中で setState する作りが多く、直すと動きが変わりうる。基盤の更新では警告にとどめ、画面の作りを直すときに扱う
      "react-hooks/immutability": "warn",
      "react-hooks/set-state-in-effect": "warn",
      "import/order": [
        "warn",
        {
          groups: ["builtin", "external", "internal", ["parent", "sibling"], "object", "type", "index"],
          "newlines-between": "always",
          pathGroupsExcludedImportTypes: ["builtin"],
          alphabetize: { order: "asc", caseInsensitive: true },
          pathGroups: [
            { pattern: "@/components/common", group: "internal", position: "before" },
            { pattern: "@/components/hooks", group: "internal", position: "before" },
          ],
        },
      ],
    },
  },
  prettier,
]);
