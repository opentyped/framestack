import type { Rule } from "eslint";
import { basename } from "node:path";

import {
  appPath,
  directories,
  inside,
  type Layout,
  onImport,
  resolveImport,
  segments,
  stem,
} from "../paths.js";

interface Options {
  /** Stems of route convention files; the router loads them, nothing imports them. */
  names?: string[];
}

const defaultNames = [
  "page",
  "layout",
  "middleware",
  "route",
  "routes",
  "loading",
  "error",
];

/** Forbid importing page, layout, middleware, and other route files. */
export const noConventionImports = (layout: Layout): Rule.RuleModule => ({
  meta: {
    type: "problem",
    docs: { description: "Route convention files are never imported" },
    messages: {
      convention:
        "'{{name}}' is a route file loaded by the router; move shared code into a _private folder or outside {{directory}}.",
    },
    schema: [
      {
        type: "object",
        properties: { names: { type: "array", items: { type: "string" } } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const { names = defaultNames }: Options = context.options[0] ?? {};
    const { app } = directories(context, layout);
    const conventions = new Set(names);

    return onImport((node, source) => {
      const target = resolveImport(context, source, layout);

      if (target === undefined) {
        return;
      }

      const path = inside(app, target);
      const name = stem(basename(target));

      // Files inside _private folders are ordinary modules, whatever their name.
      if (
        path !== undefined &&
        conventions.has(name) &&
        !segments(path).some((part) => part.startsWith("_"))
      ) {
        context.report({
          node,
          messageId: "convention",
          data: { name, directory: appPath(layout) },
        });
      }
    });
  },
});
