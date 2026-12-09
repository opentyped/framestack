# @opentyped/framestack-eslint

ESLint config and rules for [framestack](https://github.com/opentyped/framestack) apps: TypeScript, sorted imports, Prettier, and the conventions framestack's router relies on.

```sh
npm install -D eslint prettier @opentyped/framestack-eslint
```

## Use the preset

For an app with framestack's layout (`src/`, routes in `src/app/`, `~/` importing from `src/`):

```js
// eslint.config.js
import framestack from "@opentyped/framestack-eslint";
import { defineConfig } from "eslint/config";

export default defineConfig([
  ...framestack,
  // Your own rules and overrides go here.
]);
```

The preset lints `src/**` with:

| Config object                 | What it does                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------- |
| `framestack/ignores`          | Skips `dist/`, `*.d.ts`, and generated `src/types/`                                                     |
| `framestack/typescript`       | JS and TypeScript recommended rules, sorted imports, Express-friendly `no-namespace` and unused `_next` |
| `framestack/filenames`        | snake_case file names, one word each; folders are not checked                                           |
| `framestack/filenames/models` | snake_case file names without a word limit in `src/models/` (named after SQL tables)                    |
| `framestack/imports`          | `absolute-imports`, `no-convention-imports`, `import-scope`, `client-boundary`, `route-exports`         |
| `framestack/env`              | `env-access` everywhere except `src/env.ts`                                                             |
| Prettier                      | Formatting                                                                                              |

Turn a rule off or change its options in a later object, the usual ESLint way:

```js
export default defineConfig([
  ...framestack,
  {
    files: ["src/**/*.ts"],
    rules: { "framestack/absolute-imports": ["error", { relative: "all" }] },
  },
]);
```

## Use the rules with your own layout

`framestack()` returns the plugin for one project layout. Set the layout once; rule options only change behavior, and `files` / `ignores` decide where each rule runs.

```js
framestack({
  root: "src", // source root, relative to where ESLint runs
  app: "app", // route directory, relative to root
  alias: "~/", // import prefix that resolves to root
});
```

All three are optional; the values above are the defaults. `plugin` is exported too: it is `framestack()` with the defaults.

### A monorepo

Run ESLint from the repository root and give each package its own plugin name:

```js
// eslint.config.js
import { framestack } from "@opentyped/framestack-eslint";
import { defineConfig } from "eslint/config";

export default defineConfig([
  {
    // Everywhere: no ../ imports.
    files: ["**/*.{ts,tsx}"],
    plugins: { framestack: framestack() },
    rules: { "framestack/absolute-imports": "error" },
  },
  {
    // packages/web is a framestack app.
    files: ["packages/web/src/**/*.{ts,tsx}"],
    ignores: ["packages/web/src/types/**"],
    plugins: { web: framestack({ root: "packages/web/src" }) },
    rules: {
      "web/filenames": ["error", { maxWords: 1 }],
      "web/no-convention-imports": "error",
      "web/import-scope": "error",
      "web/client-boundary": "error",
      "web/route-exports": "error",
    },
  },
  {
    files: ["packages/web/src/**/*.{ts,tsx}"],
    ignores: ["packages/web/src/env.ts"],
    plugins: { web: framestack({ root: "packages/web/src" }) },
    rules: { "web/env-access": "error" },
  },
]);
```

Errors read `web/import-scope`, so you see which package's rules fired. ESLint refuses two different plugin objects under one name for the same file ("Cannot redefine plugin"), so create each plugin once and reuse it:

```js
const web = framestack({ root: "packages/web/src" });
// plugins: { web } in every object for packages/web
```

## Rules

### `absolute-imports`

Import through the alias instead of climbing with `../`.

```ts
import { db } from "../lib/db"; // ✗
import { db } from "~/lib/db"; // ✓
```

Options: `{ relative: "parent" | "all" }`, default `"parent"`. `"all"` also reports `./` imports.

### `filenames`

File names below `root` are snake*case: lowercase words joined by `*`. Dot suffixes (`.test`, `.d`, `.tsx`) don't count as words. Folders are not checked, so route folders can be any URL segment (`src/app/sign-up/`).

```
src/lib/date_format.ts   ✓ (2 words)
src/lib/dateFormat.ts    ✗
src/lib/date-format.ts   ✗
```

Options: `{ maxWords: number }`, the words allowed per file name; no limit by default.

### `no-convention-imports`

Route files are loaded by the router, never imported. Move shared code into a `_private` folder (`src/app/todos/_components/`) or outside the route directory.

```ts
import Page from "~/app/todos/page"; // ✗
import Form from "~/app/todos/_components/form"; // ✓
```

Options: `{ names: string[] }`, the route file names. Default: `page`, `layout`, `middleware`, `route`, `routes`, `loading`, `error`.

### `import-scope`

Inside the route directory, a file imports only from its own route or an ancestor route, never from a sibling or a deeper route. Code outside the route directory cannot import from it.

```ts
// src/app/todos/[id]/page.tsx
import { Form } from "~/app/todos/_components/form"; // ✓ ancestor
import { Chart } from "~/app/stats/_components/chart"; // ✗ sibling route

// src/lib/db.ts
import { Form } from "~/app/todos/_components/form"; // ✗ outside the route directory
```

### `client-boundary`

A `"use client"` file runs in the browser, so it can import only from the route directory and packages. Reported:

- project files outside the route directory (`~/lib/db`, `~/models/todo`);
- `route.ts`, `routes.tsx` and `middleware.ts` (Express modules);
- `express/rsc/context` and Node built-ins (`node:fs`, `crypto`).

Type-only imports are fine. The rule checks the file's own imports; the build still checks everything those files import.

### `route-exports`

Route files export only what the router reads:

| File                                        | Allowed exports                                                                          |
| ------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `page.tsx`, `layout.tsx`                    | `default` (required), `loader`, `metadata`, `middlewares`                                |
| `loading.tsx`, `error.tsx`, `middleware.ts` | `default` (required)                                                                     |
| `route.ts`, `routes.tsx`                    | `GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS` (at least one), `middlewares` |

```ts
// src/app/api/todos/route.ts
export const GET: RequestHandler = …; // ✓
export const get: RequestHandler = …; // ✗ "Export 'get' as GET"
export const helper = …; // ✗ not read by the router
```

A `"use client"` page or layout cannot export `loader`, `metadata` or `middlewares`, because those run on the server.

### `env-access`

No `process.env` outside the env module. Parse and validate the environment once (for example with zod in `src/env.ts`) and import it everywhere else. Choose the allowed file with `ignores`:

```js
{
  files: ["src/**/*.ts"],
  ignores: ["src/env.ts"],
  plugins: { framestack: plugin },
  rules: { "framestack/env-access": "error" },
}
```

### `layers`

Folders as layers with allowed dependencies. A file may import its own layer and the layers it `allow`s; files in no layer and packages are unrestricted. Not in the preset: the layers are your app's decision.

```js
{
  files: ["src/**/*.{ts,tsx}"],
  plugins: { framestack: plugin },
  rules: {
    "framestack/layers": ["error", {
      layers: [
        { name: "app", directory: "app", allow: ["models", "lib"] },
        { name: "models", directory: "models", allow: ["lib"] },
        { name: "lib", directory: "lib" },
      ],
    }],
  },
}
```

`directory` is relative to the layout's `root`. A file belongs to the most specific layer that contains it.
