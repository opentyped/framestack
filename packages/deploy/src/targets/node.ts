import { rmSync } from "node:fs";
import { relative, resolve } from "node:path";

import type { Target } from "../index.js";

/**
 * A standalone folder that runs with `node dist/index.js` from the app's place
 * inside it, with no `npm install`: copy it into a container or onto a server.
 */
export function node(options: { directory?: string } = {}): Target {
  return {
    name: "node",
    async write(build) {
      const directory = resolve(build.root, options.directory ?? ".output");

      rmSync(directory, { recursive: true, force: true });

      const app = await build.pack(directory);

      return `cd ${relative(process.cwd(), app) || "."} && node ${relative(build.root, build.output)}/index.js`;
    },
  };
}
