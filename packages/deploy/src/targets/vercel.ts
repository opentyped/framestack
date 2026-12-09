import { cpSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

import type { Target } from "../index.js";

/**
 * Vercel's Build Output API (v3) in `.vercel/output`: browser files on the CDN,
 * and the Express app as one Node function that answers everything else.
 * Set the project's build command to `vite build`, framework preset "Other".
 */
export function vercel(): Target {
  return {
    name: "vercel",
    async write(build) {
      const output = join(build.root, ".vercel/output");
      const func = join(output, "functions/index.func");
      rmSync(output, { recursive: true, force: true });
      cpSync(build.client, join(output, "static"), { recursive: true });

      const app = relative(func, await build.pack(func));

      writeFileSync(
        join(func, "handler.js"),
        handler(app, relative(build.root, build.server)),
      );
      json(join(func, ".vc-config.json"), {
        // The Node version that built the app runs it.
        runtime: `nodejs${process.versions.node.split(".")[0]}.x`,
        handler: "handler.js",
        launcherType: "Nodejs",
        shouldAddHelpers: false,
        supportsResponseStreaming: true,
      });
      json(join(output, "config.json"), {
        version: 3,
        routes: [
          {
            src: `^/${build.assets}/(.*)$`,
            headers: { "cache-control": "public, max-age=31536000, immutable" },
            continue: true,
          },
          { handle: "filesystem" },
          { src: "^/(.*)$", dest: "/index" },
        ],
      });

      return `${relative(process.cwd(), output)} (Build Output API)`;
    },
  };
}

/**
 * Vercel calls an exported request handler instead of running a server. Load
 * the app unchanged, from its own folder so relative paths such as `.env`
 * resolve: the request listener it passes to `listen()` is caught and
 * exported, and no port is opened. A default-exported handler works too.
 */
function handler(app: string, server: string) {
  const entry = JSON.stringify(`./${join(app, server)}`);

  return `import { Server } from "node:http";
import { fileURLToPath } from "node:url";

process.env.NODE_ENV ??= "production";
process.chdir(fileURLToPath(new URL(${JSON.stringify(`./${app}`)}, import.meta.url)));

const listen = Server.prototype.listen;
let listener;

Server.prototype.listen = function () {
  listener = this.listeners("request")[0];
  return this;
};

const app = await import(${entry}).finally(() => {
  Server.prototype.listen = listen;
});
const handler = listener ?? app.default;

if (typeof handler !== "function") {
  throw new Error("${server} must call listen() or export a request handler");
}

export default handler;
`;
}

function json(file: string, value: unknown) {
  writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
}
