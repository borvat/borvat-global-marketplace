// Same pinned development tools as the marketplace. No network install.
import { createRequire } from "node:module";
const fromMarket = createRequire(
  new URL("../marketplace/package.json", import.meta.url),
);
const js = fromMarket("@eslint/js");
const hooks = fromMarket("eslint-plugin-react-hooks");
const globals = fromMarket("globals");
const parser = fromMarket("@typescript-eslint/parser");
export default [
  { ignores: ["dist/**"] },
  {
    files: ["src/**/*.{js,mjs,jsx}", "scripts/*.mjs", "tests/*.mjs"],
    languageOptions: {
      ecmaVersion: "latest",
      parser,
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      ...js.configs.recommended.rules,
      "no-unused-vars": ["error", { args: "all", argsIgnorePattern: "^_" }],
    },
  },
  {
    files: ["src/**/*.{js,mjs,jsx}"],
    plugins: { "react-hooks": hooks },
    rules: {
      ...hooks.configs.recommended.rules,
      "no-restricted-globals": [
        "error",
        "fetch",
        "XMLHttpRequest",
        "WebSocket",
        "EventSource",
        "localStorage",
      ],
    },
  },
];
