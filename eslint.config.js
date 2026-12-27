import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["build/**", "public/easyui/**", "tests/support/e2e/.output/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.ts"],
    languageOptions: { globals: { ...globals.node } },
    rules: {
      "no-console": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      eqeqeq: ["error", "smart"],
    },
  },
  {
    files: ["public/*.js"],
    languageOptions: { sourceType: "script", globals: { ...globals.browser, $: "readonly" } },
  },
  // Titik masuk: error sebelum logger siap hanya bisa ke console.
  { files: ["src/server.ts"], rules: { "no-console": "off" } }
);
