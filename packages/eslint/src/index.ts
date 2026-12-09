import js from "@eslint/js";
import type { ESLint, Linter } from "eslint";
import prettier from "eslint-plugin-prettier/recommended";
import sort from "eslint-plugin-simple-import-sort";
import tseslint from "typescript-eslint";

import type { Layout } from "./paths.js";
import { absoluteImports } from "./rules/absolute.js";
import { clientBoundary } from "./rules/client.js";
import { noConventionImports } from "./rules/conventions.js";
import { envAccess } from "./rules/env.js";
import { routeExports } from "./rules/exports.js";
import { filenames } from "./rules/filenames.js";
import { layers } from "./rules/layers.js";
import { importScope } from "./rules/scope.js";

export type { Layout };

/**
 * framestack's rules for one project layout; enable them with your own `files`
 * globs and options. Register each plugin object once: ESLint rejects two
 * different objects under one plugin name for the same file.
 */
export function framestack(layout: Partial<Layout> = {}): ESLint.Plugin {
  const resolved: Layout = {
    root: layout.root ?? "src",
    app: layout.app ?? "app",
    alias: layout.alias ?? "~/",
  };

  return {
    meta: { name: "@opentyped/framestack-eslint" },
    rules: {
      "absolute-imports": absoluteImports(resolved),
      "client-boundary": clientBoundary(resolved),
      "env-access": envAccess,
      filenames: filenames(resolved),
      "import-scope": importScope(resolved),
      layers: layers(resolved),
      "no-convention-imports": noConventionImports(resolved),
      "route-exports": routeExports(resolved),
    },
  };
}

/** framestack's rules for the default layout: `src/`, `src/app/`, and `~/`. */
export const plugin: ESLint.Plugin = framestack();

/** framestack's source files. */
const sources = "src/**/*.{js,jsx,ts,tsx}";

/** The full framestack config, like eslint-config-next: spread it into eslint.config.js. */
const config: Linter.Config[] = [
  { name: "framestack/ignores", ignores: ["dist/", "**/*.d.ts", "src/types/"] },
  js.configs.recommended,
  ...(tseslint.configs.recommended as Linter.Config[]),
  {
    name: "framestack/typescript",
    plugins: { "simple-import-sort": sort },
    rules: {
      "simple-import-sort/imports": "error",
      "simple-import-sort/exports": "error",
      // `declare global { namespace Express { … } }` is how Express is typed.
      "@typescript-eslint/no-namespace": ["error", { allowDeclarations: true }],
      // Express error handlers need all four parameters; `_next` marks it unused.
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_" },
      ],
    },
  },
  {
    // One snake_case word per file name below src/; folders are not checked.
    name: "framestack/filenames",
    files: [sources],
    ignores: ["src/types/**", "src/models/**"],
    plugins: { framestack: plugin },
    rules: { "framestack/filenames": ["error", { maxWords: 1 }] },
  },
  {
    // Model files are named after their SQL table, e.g. `auth_user.ts`.
    name: "framestack/filenames/models",
    files: ["src/models/**"],
    plugins: { framestack: plugin },
    rules: { "framestack/filenames": "error" },
  },
  {
    // ~/ imports, route files, the browser boundary, and import direction in src/.
    name: "framestack/imports",
    files: [sources],
    ignores: ["src/types/**"],
    plugins: { framestack: plugin },
    rules: {
      "framestack/absolute-imports": "error",
      "framestack/no-convention-imports": "error",
      "framestack/import-scope": "error",
      "framestack/client-boundary": "error",
      "framestack/route-exports": "error",
    },
  },
  {
    // src/env.ts parses process.env once; everything else imports it.
    name: "framestack/env",
    files: [sources],
    ignores: ["src/types/**", "src/env.ts"],
    plugins: { framestack: plugin },
    rules: { "framestack/env-access": "error" },
  },
  prettier,
];

export default config;
