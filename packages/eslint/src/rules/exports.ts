import type { Rule } from "eslint";
import type { Node, Program } from "estree";
import { basename } from "node:path";

import { directories, inside, type Layout, segments } from "../paths.js";
import { isClient } from "./client.js";

/** The name `exportsOf` gives exports it can't name: `export *` and destructuring. */
const unnamed = "*";

const nameOf = (node: Node) =>
  node.type === "Identifier"
    ? node.name
    : String((node as { value?: unknown }).value);
// TypeScript's `export type`, which estree doesn't model.
const isType = (node: object) =>
  (node as { exportKind?: string }).exportKind === "type";

/** A module's exported value names, as vite-express-rsc's route scanner reads them. */
function exportsOf(program: Program): { name: string; node: Node }[] {
  return program.body.flatMap((statement): { name: string; node: Node }[] => {
    if (statement.type === "ExportAllDeclaration") {
      return [{ name: unnamed, node: statement }];
    }

    if (statement.type === "ExportDefaultDeclaration") {
      return [{ name: "default", node: statement }];
    }

    if (statement.type !== "ExportNamedDeclaration" || isType(statement)) {
      return [];
    }

    const { declaration, specifiers } = statement;
    const declared =
      declaration?.type === "VariableDeclaration"
        ? declaration.declarations.map(({ id }) => id)
        : declaration?.id
          ? [declaration.id]
          : [];

    return [
      ...specifiers
        .filter((specifier) => !isType(specifier))
        .map(({ exported }) => ({ name: nameOf(exported), node: exported })),
      ...declared.map((id) => ({
        name: id.type === "Identifier" ? id.name : unnamed,
        node: id,
      })),
    ];
  });
}

/** vite-express-rsc's HTTP methods (routes.ts); Express registers exactly these names. */
const methods = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];
const ui = ["default", "middlewares", "loader", "metadata"];
const handlers = [...methods, "middlewares"];

/** The exports the router reads, by convention file name; other names are not routes. */
const conventions: Record<string, string[]> = {
  "page.tsx": ui,
  "layout.tsx": ui,
  "loading.tsx": ["default"],
  "error.tsx": ["default"],
  "middleware.ts": ["default"],
  "route.ts": handlers,
  "routes.tsx": handlers,
};

/** Page and layout exports that run on the server, so a use-client module can't have them. */
const server = ["middlewares", "loader", "metadata"];

/**
 * Route convention files export only what vite-express-rsc's router reads:
 * pages and layouts a default component, `middlewares`, `loader`, and
 * `metadata`; loading, error, and middleware files a default; route handler
 * files HTTP methods and `middlewares`.
 */
export const routeExports = (layout: Layout): Rule.RuleModule => ({
  meta: {
    type: "problem",
    docs: { description: "Export only what the router reads from route files" },
    messages: {
      unknown:
        "'{{name}}' is not read by the router; {{file}} exports only {{allowed}}.",
      case: "Export '{{name}}' as {{method}}; the router reads only uppercase HTTP methods.",
      client:
        "'{{name}}' runs on the server and cannot be exported from a \"use client\" module.",
      unnamed:
        "Route files export each name directly: no `export *` or destructuring.",
      missing: "{{file}} must export {{expected}}.",
    },
    schema: [],
  },
  create(context) {
    const path = inside(directories(context, layout).app, context.filename);
    const file = basename(context.filename);
    const allowed = conventions[file];

    // The router skips _private folders, so their files are ordinary modules.
    if (
      path === undefined ||
      allowed === undefined ||
      segments(path).some((part) => part.startsWith("_"))
    ) {
      return {};
    }

    const route = allowed === handlers;

    return {
      Program(program) {
        const found = exportsOf(program);
        const client = !route && isClient(program);

        for (const { name, node } of found) {
          const method = methods.find((item) => item === name.toUpperCase());

          if (name === unnamed) {
            context.report({ node, messageId: "unnamed" });
          } else if (client && server.includes(name)) {
            context.report({ node, messageId: "client", data: { name } });
          } else if (route && method && method !== name) {
            context.report({ node, messageId: "case", data: { name, method } });
          } else if (!allowed.includes(name)) {
            context.report({
              node,
              messageId: "unknown",
              data: { name, file, allowed: allowed.join(", ") },
            });
          }
        }

        const names = found.map((item) => item.name);

        if (
          route
            ? !methods.some((method) => names.includes(method))
            : !names.includes("default")
        ) {
          context.report({
            node: program,
            messageId: "missing",
            data: {
              file,
              expected: route ? "an HTTP method" : "a default export",
            },
          });
        }
      },
    };
  },
});
