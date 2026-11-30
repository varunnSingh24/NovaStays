import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // React Three Fiber frame loops mutate uniforms, objects and shared scene
    // state outside React's render cycle by design (useFrame). The compiler-
    // oriented rules can't tell that apart from render-time mutation.
    files: ["src/experience/canvas/**"],
    rules: { "react-hooks/immutability": "off", "react-hooks/refs": "off" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "src/generated/**",
    // Local browser-test harness (plain Node scripts).
    "e2e/**",
  ]),
]);

export default eslintConfig;
