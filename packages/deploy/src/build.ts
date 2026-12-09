import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

import { nodeFileTrace } from "@vercel/nft";
import type { ResolvedConfig } from "vite";

/** A finished framestack build: where its server, browser files, and app live. */
export class Build {
  constructor(
    /** The app root: package.json lives here. */
    readonly root: string,
    /** Vite's build.outDir, holding every environment's output. */
    readonly output: string,
    /** The Node module that starts the Express server. */
    readonly server: string,
    /** Browser files, served as they are. */
    readonly client: string,
    /** The client folder holding content-hashed files, safe to cache forever. */
    readonly assets: string,
    /** Extra app files the server reads at runtime, relative to the root. */
    readonly include: string[],
  ) {}

  /** Read the folders vite-express-rsc configured. */
  static from(config: ResolvedConfig, include: string[]) {
    const root = config.root;

    return new Build(
      root,
      resolve(root, config.build.outDir),
      resolve(root, config.environments.ssr.build.outDir, "index.js"),
      resolve(root, config.environments.client.build.outDir),
      config.build.assetsDir,
      include,
    );
  }

  /**
   * Copy everything the server needs into a folder that runs on its own: the
   * build, package.json, the included files, and only the node_modules files
   * the server imports. Paths keep their layout below the closest folder that
   * holds all of them, so workspace packages hoisted above the app still
   * resolve. Returns where the app root landed inside the folder.
   */
  async pack(directory: string) {
    const { fileList } = await nodeFileTrace([this.server], { base: "/" });
    const files = [
      ...[...fileList].map((file) => resolve("/", file)),
      join(this.root, "package.json"),
      ...this.include
        .map((file) => join(this.root, file))
        .filter((file) => existsSync(file)),
      // Route modules are imported by computed paths the trace cannot follow.
      this.output,
    ];
    const base = ancestor([this.root, ...files]);

    for (const file of files) {
      const target = join(directory, relative(base, file));

      mkdirSync(dirname(target), { recursive: true });
      cpSync(file, target, { recursive: true, dereference: true });
    }

    return join(directory, relative(base, this.root));
  }
}

/** The deepest folder containing every path. */
function ancestor(paths: string[]) {
  return paths.reduce((base, path) => {
    let outside = relative(base, path);

    while (outside === ".." || outside.startsWith(".." + sep)) {
      base = dirname(base);
      outside = relative(base, path);
    }

    return base;
  });
}
