import type { Rule } from "eslint";

import { type Layout, onImport } from "../paths.js";

interface Options {
  /** `parent` reports `../` imports; `all` reports `./` imports too. */
  relative?: "parent" | "all";
}

/** Require imports through the layout's alias instead of relative paths. */
export const absoluteImports = (layout: Layout): Rule.RuleModule => ({
  meta: {
    type: "suggestion",
    docs: {
      description: "Import through the alias instead of a relative path",
    },
    messages: {
      relative: "Import '{{source}}' through {{alias}} instead of {{prefix}}.",
    },
    schema: [
      {
        type: "object",
        properties: { relative: { enum: ["parent", "all"] } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const { relative = "parent" }: Options = context.options[0] ?? {};
    const prefixes = relative === "all" ? ["../", "./"] : ["../"];

    return onImport((node, source) => {
      const prefix = prefixes.find((item) => source.startsWith(item));

      if (prefix !== undefined) {
        context.report({
          node,
          messageId: "relative",
          data: { source, alias: layout.alias, prefix },
        });
      }
    });
  },
});
