import ts from "typescript-eslint";
export default [
  { ignores: ["**/.wxt/**", "**/.output/**"] },
  ...ts.configs.recommended,
];
