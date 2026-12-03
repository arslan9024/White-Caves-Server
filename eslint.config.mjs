import { defineConfig, globalIgnores } from "eslint/config";

const eslintConfig = defineConfig([
  {
    files: ["server/**/*.ts"],
    rules: {
      "no-unused-vars": "off",
    },
  },
  globalIgnores([
    "dist/**",
    "node_modules/**",
    "coverage/**",
    "server/services/whatsapp/linda-core/imported/**",
  ]),
]);

export default eslintConfig;
