import { type ESLint, Linter, RuleTester } from "eslint";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolve } from "node:path";
import tseslint from "typescript-eslint";
import config, { framestack, plugin } from "../dist/index.js";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester();
/** For rules that read TypeScript syntax: type imports, annotations, satisfies. */
const typescript = new RuleTester({
  languageOptions: { parser: tseslint.parser as Linter.Parser },
});
const rules = plugin.rules!;
/** A plugin for a custom layout: sources in web/, routes in web/routes/, imported as @/. */
const web = framestack({ root: "web", app: "routes", alias: "@/" }).rules!;
/** An absolute path in the project the rules lint. */
const at = (path: string) => resolve(process.cwd(), path);
const code = `export {};`;

/** framestack's own filenames options: one word per name. */
const oneWord = [{ maxWords: 1 }];

describe("framestack()", () => {
  it("names the plugin and exposes every rule", () => {
    const created = framestack();

    assert.equal(created.meta?.name, "@opentyped/framestack-eslint");
    assert.deepEqual(Object.keys(created.rules!).sort(), [
      "absolute-imports",
      "client-boundary",
      "env-access",
      "filenames",
      "import-scope",
      "layers",
      "no-convention-imports",
      "route-exports",
    ]);
    assert.deepEqual(Object.keys(plugin.rules!), Object.keys(created.rules!));
  });

  it("defaults to src/, src/app/, and ~/", () => {
    const linter = new Linter({ cwd: process.cwd() });
    const lint = (created: ESLint.Plugin, path: string, source: string) =>
      linter
        .verify(
          source,
          [
            {
              files: ["**/*.ts"],
              plugins: { framestack: created },
              rules: {
                "framestack/import-scope": "error",
                "framestack/absolute-imports": "error",
              },
            },
          ],
          at(path),
        )
        .map((m) => m.message);

    for (const created of [framestack(), framestack({}), plugin]) {
      assert.deepEqual(lint(created, "src/lib/db.ts", `import "~/app/a";`), [
        "Code outside src/app cannot import from src/app.",
      ]);
      assert.deepEqual(lint(created, "src/lib/db.ts", `import "../env";`), [
        "Import '../env' through ~/ instead of ../.",
      ]);
    }

    // Each layout field has its own default.
    assert.deepEqual(
      lint(
        framestack({ app: "routes" }),
        "src/lib/db.ts",
        `import "~/routes/a"; import "~/app/a";`,
      ),
      ["Code outside src/routes cannot import from src/routes."],
    );
  });
});

tester.run("filenames", rules.filenames as never, {
  valid: [
    ...[
      "src/index.ts",
      "src/lib/db.ts",
      "src/lib/db.test.ts",
      "src/models/main.d.ts",
      "src/app/page.tsx",
    ].map((path) => ({ code, filename: at(path), options: oneWord })),
    // Folders are not checked: route folders are URL segments, named anything.
    ...[
      "src/app/user-settings/page.tsx",
      "src/app/[userId]/page.tsx",
      "src/app/(Shop Cart)/page.tsx",
      "src/Lib/db.ts",
    ].map((path) => ({ code, filename: at(path), options: oneWord })),
    // Outside the source root nothing is checked.
    ...["vite.config.ts", "scripts/Generate-Types.ts", "lib/AuthUser.ts"].map(
      (path) => ({ code, filename: at(path), options: oneWord }),
    ),
    // With no word limit, any snake_case name passes.
    ...[
      "src/lib/db_test.ts",
      "src/models/auth_user_role.ts",
      "src/c3.d.ts",
    ].map((path) => ({ code, filename: at(path) })),
    // Dot suffixes don't count as words.
    {
      code,
      filename: at("src/auth_user.test.tsx"),
      options: [{ maxWords: 2 }],
    },
  ],
  invalid: [
    ...[
      "src/app/TodoForm.tsx",
      "src/lib/date-utils.ts",
      "src/lib/date_utils.ts",
      "src/lib/db_test.ts",
      "src/lib/db.Test.ts",
      "src/lib/db.test-x.ts",
      "src/app/user-settings/todo-form.tsx",
    ].map((path) => ({
      code,
      filename: at(path),
      options: oneWord,
      errors: [{ messageId: "file" }],
    })),
    // snake_case holds with no word limit too.
    ...[
      "src/models/AuthUser.ts",
      "src/models/auth__user.ts",
      "src/models/auth_user_.ts",
      "src/models/auth_1.ts",
      "src/scripts/Generate-Types.ts",
    ].map((path) => ({
      code,
      filename: at(path),
      errors: [{ messageId: "file" }],
    })),
    {
      code,
      filename: at("src/lib/auth_user_role.ts"),
      options: [{ maxWords: 2 }],
      errors: [
        {
          message:
            "File 'auth_user_role.ts' must be snake_case with at most 2 words.",
        },
      ],
    },
  ],
});

tester.run("filenames with a custom root", web.filenames as never, {
  valid: ["web/lib/db.ts", "web/Lib/db.ts", "src/Lib/DB.ts", "Web.ts"].map(
    (path) => ({ code, filename: at(path) }),
  ),
  invalid: [
    {
      code,
      filename: at("web/lib/DB.ts"),
      errors: [{ messageId: "file", data: { name: "DB.ts", limit: "" } }],
    },
  ],
});

tester.run("no-convention-imports", rules["no-convention-imports"] as never, {
  valid: [
    {
      code: `import "./_components/page";`,
      filename: at("src/app/home/page.tsx"),
    },
    { code: `import "./form";`, filename: at("src/app/page.tsx") },
    { code: `import "../lib/page";`, filename: at("src/app/page.tsx") },
    { code: `import "~/lib/page";`, filename: at("src/app/page.tsx") },
    {
      code: `import "./page";`,
      filename: at("src/app/form.tsx"),
      options: [{ names: ["screen"] }],
    },
  ],
  invalid: [
    ...[
      `import Page from "./page";`,
      `import { loader } from "./home/page.tsx";`,
      `export * from "./layout";`,
      `const m = import("./middleware");`,
      `import { GET } from "./api/route";`,
      `import "~/app/home/page";`,
    ].map((source) => ({
      code: source,
      filename: at("src/app/form.tsx"),
      errors: [{ messageId: "convention" }],
    })),
    {
      code: `import "./home/screen";`,
      filename: at("src/app/form.tsx"),
      options: [{ names: ["screen"] }],
      errors: [
        {
          message:
            "'screen' is a route file loaded by the router; move shared code into a _private folder or outside src/app.",
        },
      ],
    },
  ],
});

tester.run(
  "no-convention-imports with a custom layout",
  web["no-convention-imports"] as never,
  {
    valid: [
      { code: `import "@/app/page";`, filename: at("web/lib/db.ts") },
      { code: `import "~/routes/page";`, filename: at("web/lib/db.ts") },
    ],
    invalid: [
      {
        code: `import "@/routes/home/page";`,
        filename: at("web/lib/db.ts"),
        errors: [
          {
            message:
              "'page' is a route file loaded by the router; move shared code into a _private folder or outside web/routes.",
          },
        ],
      },
    ],
  },
);

tester.run("import-scope", rules["import-scope"] as never, {
  valid: [
    // Deeper code may import shallower code.
    ["src/app/home/_components/b.tsx", "../../a"],
    ["src/app/home/page.tsx", "./_components/b"],
    ["src/app/home/settings/page.tsx", "../_components/b"],
    ["src/app/home/_components/b.tsx", "./c"],
    ["src/app/page.tsx", "./_components/a"],
    ["src/app/home/page.tsx", "~/app/a"],
    // Anything may import src/lib.
    ["src/app/page.tsx", "../lib/db"],
    ["src/app/page.tsx", "~/lib/db"],
  ].map(([filename, source]) => ({
    code: `import x from "${source}";`,
    filename: at(filename!),
  })),
  invalid: [
    // Shallower code may not reach into a deeper route, nor a sibling.
    ["src/app/a.tsx", "./home/_components/b", "deeper"],
    ["src/app/_components/a.tsx", "../home/b", "deeper"],
    ["src/app/about/page.tsx", "../home/_components/b", "deeper"],
    ["src/app/a.tsx", "~/app/home/_components/b", "deeper"],
    ["src/lib/db.ts", "../app/a", "outside"],
    ["src/lib/db.ts", "~/app/a", "outside"],
  ].map(([filename, source, messageId]) => ({
    code: `import x from "${source}";`,
    filename: at(filename!),
    errors: [{ messageId: messageId! }],
  })),
});

tester.run("import-scope with a custom layout", web["import-scope"] as never, {
  valid: [
    // src/app is an ordinary folder once the layout says otherwise.
    { code: `import x from "~/app/home/b";`, filename: at("web/lib/db.ts") },
    {
      code: `import x from "@/routes/a";`,
      filename: at("web/routes/home/a.ts"),
    },
  ],
  invalid: [
    {
      code: `import x from "@/routes/home/b";`,
      filename: at("web/routes/a.tsx"),
      errors: [{ messageId: "deeper" }],
    },
    {
      code: `import x from "@/routes/a";`,
      filename: at("web/lib/db.ts"),
      errors: [
        { message: "Code outside web/routes cannot import from web/routes." },
      ],
    },
  ],
});

tester.run("absolute-imports", rules["absolute-imports"] as never, {
  valid: [
    ...[`import "~/lib/db";`, `import "./style.css";`, `import "express";`].map(
      (source) => ({ code: source, filename: at("src/app/page.tsx") }),
    ),
    ...[`import "~/lib/db";`, `import "express";`].map((source) => ({
      code: source,
      filename: at("src/app/page.tsx"),
      options: [{ relative: "all" }],
    })),
  ],
  invalid: [
    {
      code: `import { env } from "../env";`,
      filename: at("src/lib/db.ts"),
      errors: [{ message: "Import '../env' through ~/ instead of ../." }],
    },
    {
      code: `export * from "../env";`,
      filename: at("src/lib/db.ts"),
      options: [{ relative: "parent" }],
      errors: [{ message: "Import '../env' through ~/ instead of ../." }],
    },
    {
      code: `import "./form"; const m = import("../env");`,
      filename: at("src/app/page.tsx"),
      options: [{ relative: "all" }],
      errors: [
        { message: "Import './form' through ~/ instead of ./." },
        { message: "Import '../env' through ~/ instead of ../." },
      ],
    },
  ],
});

tester.run(
  "absolute-imports with a custom alias",
  web["absolute-imports"] as never,
  {
    valid: [{ code: `import "@/lib/db";`, filename: at("web/lib/a.ts") }],
    invalid: [
      {
        code: `import "../env";`,
        filename: at("web/lib/db.ts"),
        errors: [{ message: "Import '../env' through @/ instead of ../." }],
      },
    ],
  },
);

/** A use-client module inside the route directory. */
const clientFile = at("src/app/home/_components/form.tsx");
const client = (source: string) => `"use client";\n${source}`;

typescript.run("client-boundary", rules["client-boundary"] as never, {
  valid: [
    ...[
      `import { useState } from "react";`,
      `import { Link } from "react-router";`,
      `import "./button";`,
      `import { client } from "~/app/_lib/client";`,
      `import "../../style.css";`,
      `const m = import("./chart");`,
      // Types are erased before the browser build.
      `import type { Db } from "~/lib/db";`,
      `import { type Db } from "~/lib/db";`,
      `export type { Db } from "~/lib/db";`,
      `import type { RequestContext } from "express/rsc/context";`,
      // Only Express modules are server code; other route files are components.
      `import Page from "../page";`,
      `import "./route_list";`,
    ].map((source) => ({ code: client(source), filename: clientFile })),
    // Server components may import anything.
    ...[
      `import { db } from "~/lib/db";`,
      `import { useLocals } from "express/rsc/context";`,
      `import "node:fs";`,
      // A directive must come before any other statement.
      `import "react"; "use client"; import "~/lib/db";`,
    ].map((source) => ({ code: source, filename: at("src/app/page.tsx") })),
  ],
  invalid: [
    ...[
      `import { db } from "~/lib/db";`,
      `import { db } from "../../../lib/db";`,
      `export { db } from "~/lib/db";`,
      `export * from "~/models/todo";`,
      `const m = import("~/lib/db");`,
      `import "~/style.css";`,
    ].map((source) => ({
      code: client(source),
      filename: clientFile,
      errors: [{ messageId: "outside" }],
    })),
    ...[
      `import { GET } from "../../api/route";`,
      `import "../middleware.ts";`,
      `import "./routes";`,
      `import "~/app/routes.tsx";`,
      `import "./_private/route.js";`,
    ].map((source) => ({
      code: client(source),
      filename: clientFile,
      errors: [{ messageId: "express" }],
    })),
    ...[
      `import { readFile } from "node:fs";`,
      `import path from "path";`,
      `import "fs/promises";`,
      `const m = import("node:crypto");`,
    ].map((source) => ({
      code: client(source),
      filename: clientFile,
      errors: [{ messageId: "server" }],
    })),
    {
      code: `"use strict";\n"use client";\nimport { db } from "~/lib/db";`,
      filename: clientFile,
      errors: [
        {
          message:
            "'~/lib/db' is outside src/app and cannot be imported by browser code.",
        },
      ],
    },
    {
      code: client(`import "../route";`),
      filename: clientFile,
      errors: [
        {
          message:
            "'../route' is an Express module and cannot be imported by browser code.",
        },
      ],
    },
    {
      code: client(`import { useLocals } from "express/rsc/context";`),
      filename: clientFile,
      errors: [
        {
          message:
            "'express/rsc/context' is server code and cannot be imported by browser code.",
        },
      ],
    },
  ],
});

typescript.run(
  "client-boundary with a custom layout",
  web["client-boundary"] as never,
  {
    valid: [
      {
        code: client(`import "@/routes/_lib/a";`),
        filename: at("web/routes/form.tsx"),
      },
    ],
    invalid: [
      {
        code: client(`import "@/lib/db"; import "~/app/a";`),
        filename: at("web/routes/form.tsx"),
        errors: [
          {
            message:
              "'@/lib/db' is outside web/routes and cannot be imported by browser code.",
          },
        ],
      },
    ],
  },
);

const page = `export default function Page() { return null; }\n`;
const handler = `const h = (_req: unknown, _res: unknown) => {};\n`;

typescript.run("route-exports", rules["route-exports"] as never, {
  valid: [
    ...[
      ["src/app/page.tsx", page],
      [
        "src/app/todos/[id]/page.tsx",
        `export async function loader() { return null; }
         export const metadata = { title: "Todo" };
         export const middlewares = [];
         export type Props = { id: string };
         export interface Shape { id: string }
         type Local = string;
         export { type Local };
         export default function Todo() { return null; }`,
      ],
      ["src/app/layout.tsx", `export { Layout as default } from "./shell";`],
      ["src/app/loading.tsx", `"use client";\n${page}`],
      ["src/app/error.tsx", `"use client";\n${page}`],
      ["src/app/(admin)/middleware.ts", `${handler}export default h;`],
      [
        "src/app/api/todos/route.ts",
        `${handler}export const middlewares = [h];
         export const GET = h, POST = h;
         export { h as DELETE };
         export function PUT() {}`,
      ],
      [
        "src/app/feed/routes.tsx",
        `export { HEAD, OPTIONS, PATCH } from "./x";`,
      ],
      // Files the router doesn't load are ordinary modules.
      ["src/app/_components/page.tsx", `export const helper = 1;`],
      ["src/app/home/_lib/route.ts", `export const get = 1;`],
      ["src/app/form.tsx", `export const loader = 1;`],
      ["src/app/page.ts", `export const helper = 1;`],
      ["src/app/route.tsx", `export const get = 1;`],
      ["src/lib/page.tsx", `export const helper = 1;`],
      // OpenAPI requirements are left to the oapi build.
      ["src/app/api/route.ts", `export function GET() {}\nGET.openapi = {};`],
    ].map(([path, source]) => ({ code: source!, filename: at(path!) })),
  ],
  invalid: [
    {
      code: `${page}export const action = 1;`,
      filename: at("src/app/page.tsx"),
      errors: [
        {
          message:
            "'action' is not read by the router; page.tsx exports only default, middlewares, loader, metadata.",
        },
      ],
    },
    {
      code: `${page}export const GET = 1; export { page as helpers };`,
      filename: at("src/app/layout.tsx"),
      errors: [{ messageId: "unknown" }, { messageId: "unknown" }],
    },
    {
      code: `${page}export function loader() {}`,
      filename: at("src/app/loading.tsx"),
      errors: [{ messageId: "unknown" }],
    },
    {
      code: `${handler}export default h;\nexport const config = {};`,
      filename: at("src/app/middleware.ts"),
      errors: [
        {
          message:
            "'config' is not read by the router; middleware.ts exports only default.",
        },
      ],
    },
    {
      code: `${handler}export const GET = h; export const helper = h;`,
      filename: at("src/app/api/route.ts"),
      errors: [
        {
          message:
            "'helper' is not read by the router; route.ts exports only GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS, middlewares.",
        },
      ],
    },
    {
      code: `${handler}export const get = h; export { h as Post };`,
      filename: at("src/app/api/routes.tsx"),
      // Reported at the start of the file, so first.
      errors: [
        { message: "routes.tsx must export an HTTP method." },
        {
          message:
            "Export 'get' as GET; the router reads only uppercase HTTP methods.",
        },
        { messageId: "case", data: { name: "Post", method: "POST" } },
      ],
    },
    {
      code: `export const loader = () => null;`,
      filename: at("src/app/page.tsx"),
      errors: [{ message: "page.tsx must export a default export." }],
    },
    {
      code: `${handler}export const middlewares = [h];`,
      filename: at("src/app/api/route.ts"),
      errors: [{ messageId: "missing" }],
    },
    {
      code: `export * from "./handlers";\nexport { GET } from "./handlers";`,
      filename: at("src/app/api/route.ts"),
      errors: [
        {
          message:
            "Route files export each name directly: no `export *` or destructuring.",
        },
      ],
    },
    {
      code: `const handlers = {};\nexport const { GET } = handlers;`,
      filename: at("src/app/api/route.ts"),
      errors: [{ messageId: "missing" }, { messageId: "unnamed" }],
    },
    {
      code: `"use client";\n${page}export const metadata = {}; export const loader = 1;`,
      filename: at("src/app/page.tsx"),
      errors: [
        {
          message:
            "'metadata' runs on the server and cannot be exported from a \"use client\" module.",
        },
        { messageId: "client", data: { name: "loader" } },
      ],
    },
  ],
});

/** Feature code in app/, shared code in lib/ with a nested lib/db/, and models/. */
const layered = [
  {
    layers: [
      { name: "app", directory: "app", allow: ["lib", "models"] },
      { name: "lib", directory: "lib", allow: ["models"] },
      { name: "db", directory: "lib/db" },
      { name: "models", directory: "models" },
    ],
  },
];

tester.run("layers", rules.layers as never, {
  valid: [
    ["src/app/page.tsx", "~/lib/http"],
    ["src/app/page.tsx", "../models/todo"],
    ["src/app/page.tsx", "./_components/form"],
    ["src/app/page.tsx", "~/env"],
    ["src/app/page.tsx", "react"],
    ["src/lib/http.ts", "~/models/todo"],
    ["src/lib/db/index.ts", "./pool"],
    // Files in no layer are unrestricted.
    ["src/env.ts", "~/app/page"],
    ["src/index.ts", "~/lib/db/pool"],
  ].map(([filename, source]) => ({
    code: `import x from "${source}";`,
    filename: at(filename!),
    options: layered,
  })),
  invalid: [
    ["src/models/todo.ts", "~/lib/http", "models", "lib"],
    ["src/models/todo.ts", "../lib/http", "models", "lib"],
    ["src/lib/http.ts", "~/app/page", "lib", "app"],
    // The longest matching directory wins: lib/db is its own layer.
    ["src/app/page.tsx", "~/lib/db/pool", "app", "db"],
    ["src/lib/db/pool.ts", "~/lib/http", "db", "lib"],
  ].map(([filename, source, from, to]) => ({
    code: `import x from "${source}";`,
    filename: at(filename!),
    options: layered,
    errors: [{ message: `'${from}' may not import from '${to}'.` }],
  })),
});

describe("layers config", () => {
  it("rejects an allow that names no layer", () => {
    const linter = new Linter({ cwd: process.cwd() });

    assert.throws(
      () =>
        linter.verify(
          code,
          [
            {
              files: ["**/*.ts"],
              plugins: { framestack: plugin },
              rules: {
                "framestack/layers": [
                  "error",
                  {
                    layers: [
                      { name: "app", directory: "app", allow: ["libs"] },
                      { name: "lib", directory: "lib" },
                    ],
                  },
                ],
              },
            },
          ],
          at("src/app/page.ts"),
        ),
      /layer 'app' allows unknown layer 'libs'/,
    );
  });
});

tester.run("env-access", rules["env-access"] as never, {
  valid: [
    `const port = import.meta.env.PORT;`,
    `import { env } from "~/env"; const port = env.PORT;`,
    `const dir = process.cwd();`,
    `const { cwd } = process;`,
    `const port = processes.env.PORT;`,
  ].map((source) => ({ code: source, filename: at("src/lib/db.ts") })),
  invalid: [
    `const port = process.env.PORT;`,
    `const port = process.env["PORT"];`,
    `const port = process["env"].PORT;`,
    `const { PORT } = process.env;`,
    `const { env } = process;`,
    `const all = { ...process.env };`,
  ].map((source) => ({
    code: source,
    filename: at("src/lib/db.ts"),
    errors: [
      {
        message:
          "Read configuration from the env module instead of process.env.",
      },
    ],
  })),
});

describe("rule scope", () => {
  it("applies a rule only to the files its config object names", () => {
    const linter = new Linter({ cwd: process.cwd() });
    const configs: Linter.Config[] = [
      { files: ["**/*.ts"] },
      {
        files: ["src/lib/**"],
        ignores: ["src/lib/env.ts"],
        plugins: { framestack: plugin },
        rules: {
          "framestack/filenames": "error",
          "framestack/env-access": "error",
        },
      },
    ];
    const lint = (path: string) =>
      linter.verify(`process.env.X;`, configs, at(path)).map((m) => m.ruleId);

    assert.deepEqual(lint("src/lib/AuthUser.ts"), [
      "framestack/filenames",
      "framestack/env-access",
    ]);
    assert.deepEqual(lint("src/lib/env.ts"), []);
    assert.deepEqual(lint("src/AuthUser.ts"), []);
  });

  it("runs one plugin per layout in a monorepo", () => {
    const linter = new Linter({ cwd: process.cwd() });
    const configs: Linter.Config[] = [
      {
        files: ["**/*.{ts,tsx}"],
        plugins: { framestack: framestack() },
        rules: { "framestack/absolute-imports": "error" },
      },
      {
        files: ["packages/web/src/**/*.{ts,tsx}"],
        plugins: { web: framestack({ root: "packages/web/src" }) },
        rules: {
          "web/no-convention-imports": "error",
          "web/import-scope": "error",
          "web/filenames": ["error", { maxWords: 1 }],
        },
      },
    ];
    const lint = (path: string, source = code) =>
      linter
        .verify(source, configs, at(path))
        .map((m) => `${m.ruleId}: ${m.message}`);

    assert.deepEqual(lint("packages/web/src/lib/db.ts", `import "~/app/a";`), [
      "web/import-scope: Code outside packages/web/src/app cannot import from packages/web/src/app.",
    ]);
    assert.deepEqual(
      lint("packages/web/src/lib/db.ts", `import "../app/page";`),
      [
        "framestack/absolute-imports: Import '../app/page' through ~/ instead of ../.",
        "web/no-convention-imports: 'page' is a route file loaded by the router; move shared code into a _private folder or outside packages/web/src/app.",
        "web/import-scope: Code outside packages/web/src/app cannot import from packages/web/src/app.",
      ],
    );
    assert.deepEqual(lint("packages/web/src/lib/user_db.ts"), [
      "web/filenames: File 'user_db.ts' must be snake_case with at most 1 word.",
    ]);
    assert.deepEqual(
      lint("packages/api/src/lib/user_db.ts", `import "../app/page";`),
      [
        "framestack/absolute-imports: Import '../app/page' through ~/ instead of ../.",
      ],
    );
  });
});

describe("preset", () => {
  const linter = new Linter({ cwd: process.cwd() });
  /** The framestack rules the preset reports for a file. */
  const lint = (path: string, source = `export default {};\n`) =>
    linter
      .verify(source, config, at(path))
      .map((m) => m.ruleId)
      .filter((id) => id?.startsWith("framestack/"));

  it("registers one plugin object everywhere", () => {
    const plugins = config.flatMap((item) =>
      item.plugins?.framestack ? [item.plugins.framestack] : [],
    );

    assert.ok(plugins.length > 1);
    assert.ok(plugins.every((item) => item === plugin));
    // So a config may register `plugin` again next to the preset.
    assert.deepEqual(
      linter
        .verify(
          code,
          [...config, { plugins: { framestack: plugin } }],
          at("src/lib/db.ts"),
        )
        .filter((m) => m.fatal),
      [],
    );
  });

  it("accepts a framestack layout", () => {
    for (const path of [
      "src/index.ts",
      "src/env.ts",
      "src/lib/db.ts",
      "src/lib/db.test.ts",
      "src/app/page.tsx",
      "src/app/(shop)/cart/page.tsx",
      "src/app/todos/[id]/page.tsx",
      "src/app/docs/[...slug]/page.tsx",
      "src/app/_components/form.tsx",
      "src/models/todo.ts",
      "src/models/auth_user_role.ts",
      "src/types/Generated_Types.ts",
      "vite.config.ts",
      "scripts/Generate-Types.ts",
    ]) {
      assert.deepEqual(lint(path), [], path);
    }

    for (const [path, source] of [
      ["src/app/page.tsx", `import "~/lib/db";\nexport default {};\n`],
      ["src/app/todos/page.tsx", `import "./_components/page";\n${page}`],
      // Folder names are free: route folders are URL segments.
      ["src/app/sign-up/page.tsx", page],
      ["src/env.ts", `export const port = process.env.PORT;\n`],
      ["src/types/env.ts", `export const port = process.env.PORT;\n`],
      ["vite.config.ts", `export const port = process.env.PORT;\n`],
      [
        "src/app/_components/form.tsx",
        `"use client";\nimport { client } from "~/app/_lib/client";\nexport default client;\n`,
      ],
      // OpenAPI requirements are left to the oapi build.
      ["src/app/api/route.ts", `export function GET() {}\nGET.openapi = {};\n`],
    ]) {
      assert.deepEqual(lint(path!, source), [], source);
    }
  });

  it("rejects what framestack rejects", () => {
    for (const [path, rule] of [
      ["src/app/TodoForm.tsx", "filenames"],
      ["src/lib/date_utils.ts", "filenames"],
      ["src/models/AuthUser.ts", "filenames"],
    ]) {
      assert.deepEqual(lint(path!), [`framestack/${rule}`], path);
    }

    for (const [path, source, rule] of [
      ["src/lib/db.ts", `import "../env";\n`, "absolute-imports"],
      ["src/app/form.tsx", `import "./page";\n`, "no-convention-imports"],
      ["src/app/a.tsx", `import "./home/_components/b";\n`, "import-scope"],
      ["src/lib/db.ts", `import "~/app/a";\n`, "import-scope"],
      [
        "src/app/_components/form.tsx",
        `"use client";\nimport "~/lib/db";\n`,
        "client-boundary",
      ],
      [
        "src/app/page.tsx",
        `${page}export const action = 1;\n`,
        "route-exports",
      ],
      [
        "src/lib/db.ts",
        `export const port = process.env.PORT;\n`,
        "env-access",
      ],
    ]) {
      assert.deepEqual(lint(path!, source), [`framestack/${rule}`], source);
    }
  });
});
