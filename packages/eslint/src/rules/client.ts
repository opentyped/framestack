import type { Rule } from "eslint";
import type { Program } from "estree";
import { builtinModules } from "node:module";
import { basename } from "node:path";

import {
  appPath,
  directories,
  inside,
  type Layout,
  onImport,
  resolveImport,
  segments,
} from "../paths.js";

// vite-express-rsc's Express modules; an extensionless or `.js` import may be either.
const express =
  /^(?:middleware|route|routes)(?:\.js)?$|^(?:middleware|route)\.ts$|^routes\.tsx$/;

/** Whether a module's directive prologue holds `"use client"`. */
export function isClient(program: Program): boolean {
  for (const statement of program.body) {
    if (!("directive" in statement)) {
      return false;
    }

    if (statement.directive === "use client") {
      return true;
    }
  }

  return false;
}

/**
 * vite-express-rsc's browser boundary, checked where the build checks it: a
 * `"use client"` module may import packages and files inside the route
 * directory, never other project files, Express modules, request context, or
 * Node built-ins. Only the module's own imports are checked; the build checks
 * the whole browser graph.
 */
export const clientBoundary = (layout: Layout): Rule.RuleModule => ({
  meta: {
    type: "problem",
    docs: {
      description:
        "Keep a use-client module's direct imports inside the browser boundary",
    },
    messages: {
      outside:
        "'{{source}}' is outside {{directory}} and cannot be imported by browser code.",
      express:
        "'{{source}}' is an Express module and cannot be imported by browser code.",
      server:
        "'{{source}}' is server code and cannot be imported by browser code.",
    },
    schema: [],
  },
  create(context) {
    if (!isClient(context.sourceCode.ast)) {
      return {};
    }

    const { app } = directories(context, layout);

    return onImport((node, source, typeOnly) => {
      // Type imports are erased before the browser build sees them.
      if (typeOnly) {
        return;
      }

      const report = (messageId: string) =>
        context.report({
          node,
          messageId,
          data: { source, directory: appPath(layout) },
        });

      if (
        source === "express/rsc/context" ||
        source.startsWith("node:") ||
        builtinModules.includes(source)
      ) {
        report("server");
        return;
      }

      const target = resolveImport(context, source, layout);

      if (target === undefined || segments(target).includes("node_modules")) {
        return;
      }

      if (inside(app, target) === undefined) {
        report("outside");
      } else if (express.test(basename(target))) {
        report("express");
      }
    });
  },
});
