import type { Rule } from "eslint";
import type { Node } from "estree";

/** A non-computed or string-literal key: `env` in `process.env` and `process["env"]`. */
function keyOf(key: Node, computed: boolean): unknown {
  return computed || key.type !== "Identifier"
    ? (key as { value?: unknown }).value
    : key.name;
}

const isProcess = (node: Node | null | undefined) =>
  node?.type === "Identifier" && node.name === "process";

/** Read configuration from one env module; enable this everywhere else. */
export const envAccess: Rule.RuleModule = {
  meta: {
    type: "suggestion",
    docs: { description: "Read configuration from the env module" },
    messages: {
      env: "Read configuration from the env module instead of process.env.",
    },
    schema: [],
  },
  create(context) {
    return {
      MemberExpression(node) {
        if (
          isProcess(node.object) &&
          keyOf(node.property, node.computed) === "env"
        ) {
          context.report({ node, messageId: "env" });
        }
      },
      // `const { env } = process`
      VariableDeclarator(node) {
        if (
          isProcess(node.init) &&
          node.id.type === "ObjectPattern" &&
          node.id.properties.some(
            (property) =>
              property.type === "Property" &&
              keyOf(property.key, property.computed) === "env",
          )
        ) {
          context.report({ node: node.id, messageId: "env" });
        }
      },
    };
  },
};
