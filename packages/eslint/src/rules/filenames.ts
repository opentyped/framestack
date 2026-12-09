import type { Rule } from "eslint";
import { basename, isAbsolute } from "node:path";

import { directories, inside, type Layout } from "../paths.js";

interface Options {
  /** The most words a file name may have; unlimited when omitted. */
  maxWords?: number;
}

const snake = /^[a-z][a-z0-9]*(_[a-z][a-z0-9]*)*$/;
// Dot suffixes after the name: `.test`, `.d`, `.tsx`.
const suffix = /^[a-z0-9]+$/;

/** Require snake_case file names, with at most `maxWords` words, below the source root. Folders are not checked. */
export const filenames = (layout: Layout): Rule.RuleModule => ({
  meta: {
    type: "suggestion",
    docs: { description: "Use snake_case file names" },
    messages: { file: "File '{{name}}' must be snake_case{{limit}}." },
    schema: [
      {
        type: "object",
        properties: { maxWords: { type: "integer", minimum: 1 } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const { maxWords }: Options = context.options[0] ?? {};
    const limit =
      maxWords === undefined
        ? ""
        : ` with at most ${maxWords} word${maxWords === 1 ? "" : "s"}`;

    return {
      Program(node) {
        // Code linted without a file name, e.g. from stdin, has no name to check.
        if (
          !isAbsolute(context.filename) ||
          inside(directories(context, layout).root, context.filename) ===
            undefined
        ) {
          return;
        }

        const name = basename(context.filename);
        const [base, ...suffixes] = name.split(".");

        if (
          !snake.test(base!) ||
          (maxWords !== undefined && base!.split("_").length > maxWords) ||
          !suffixes.every((part) => suffix.test(part))
        ) {
          context.report({ node, messageId: "file", data: { name, limit } });
        }
      },
    };
  },
});
