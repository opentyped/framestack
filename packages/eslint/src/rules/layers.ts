import type { Rule } from "eslint";
import { resolve } from "node:path";

import {
  directories,
  inside,
  type Layout,
  onImport,
  resolveImport,
} from "../paths.js";

interface Layer {
  name: string;
  /** Relative to the source root. */
  directory: string;
  /** Names of other layers this one may import. */
  allow?: string[];
}

interface Options {
  layers?: Layer[];
}

/**
 * A file in a layer may import its own layer and the layers it allows. Files
 * outside every layer, and packages, are unrestricted.
 */
export const layers = (layout: Layout): Rule.RuleModule => ({
  meta: {
    type: "problem",
    docs: { description: "Import only from allowed layers" },
    messages: { layer: "'{{from}}' may not import from '{{to}}'." },
    schema: [
      {
        type: "object",
        properties: {
          layers: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                directory: { type: "string" },
                allow: { type: "array", items: { type: "string" } },
              },
              required: ["name", "directory"],
              additionalProperties: false,
            },
          },
        },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const { layers = [] }: Options = context.options[0] ?? {};
    const names = new Set(layers.map((layer) => layer.name));

    for (const { name, allow = [] } of layers) {
      const unknown = allow.find((other) => !names.has(other));

      if (unknown !== undefined) {
        throw new Error(
          `framestack layers: layer '${name}' allows unknown layer '${unknown}'.`,
        );
      }
    }

    const { root } = directories(context, layout);
    // Longest directory first, so a nested layer wins over its parent.
    const resolved = layers
      .map((layer) => ({ ...layer, path: resolve(root, layer.directory) }))
      .sort((a, b) => b.path.length - a.path.length);
    const layerOf = (file: string) =>
      resolved.find((layer) => inside(layer.path, file) !== undefined);
    const from = layerOf(context.filename);

    if (from === undefined) {
      return {};
    }

    return onImport((node, source) => {
      const target = resolveImport(context, source, layout);
      const to = target === undefined ? undefined : layerOf(target);

      if (to !== undefined && to !== from && !from.allow?.includes(to.name)) {
        context.report({
          node,
          messageId: "layer",
          data: { from: from.name, to: to.name },
        });
      }
    });
  },
});
