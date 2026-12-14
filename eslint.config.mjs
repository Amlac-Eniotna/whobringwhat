import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const eslintConfig = [
  {
    // Ignore all files in lib/generated directory, and public/op1.js: a
    // byte-for-byte copy of the minified @openpanel/web tracker, pinned by
    // app/api/op/[...op]/route.test.ts.
    ignores: ["lib/generated/**/*", "public/op1.js"],
  },
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      // App entièrement en français : les apostrophes/guillemets typographiques
      // sont omniprésents dans les textes. Inutile d'échapper chaque entité JSX.
      "react/no-unescaped-entities": "off",
    },
  },
];

export default eslintConfig;
