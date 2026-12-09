import type { Plugin, ResolvedConfig } from "vite";

import { Build } from "./build.js";

/** Where a build is deployed: turns the finished build into the host's layout. */
export interface Target {
  name: string;
  /** Write the host's layout; resolves with how to run or upload it. */
  write(build: Build): Promise<string>;
}

export interface Options {
  /**
   * App files the server reads at runtime, relative to the root. Defaults to
   * `.env`, the committed defaults; `.env.local` holds secrets and never ships.
   */
  include?: string[];
}

/**
 * Package the build for a host once every environment is built.
 *
 * ```ts
 * plugins: [expressRsc({ directory: "./src/app" }), deploy(vercel())]
 * ```
 */
export function deploy(target: Target, options: Options = {}): Plugin {
  let config: ResolvedConfig;

  return {
    name: `framestack:deploy:${target.name}`,
    apply: "build",
    configResolved(resolved) {
      config = resolved;
    },
    buildApp: {
      order: "post",
      async handler() {
        const build = Build.from(config, options.include ?? [".env"]);

        config.logger.info(`${target.name}: ${await target.write(build)}`);
      },
    },
  };
}

export { Build } from "./build.js";
export { node } from "./targets/node.js";
export { vercel } from "./targets/vercel.js";
