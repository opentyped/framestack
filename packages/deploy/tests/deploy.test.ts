import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, relative, resolve } from "node:path";
import { after, before, test } from "node:test";

import { expressRsc } from "@opentyped/vite-express-rsc";
import { createBuilder } from "vite";

import { deploy, node, vercel } from "../dist/index.js";

// Inside the workspace, so the app resolves its hoisted node_modules, as an
// app in a monorepo does.
const workspace = resolve(import.meta.dirname, "../../..");
const app = resolve(import.meta.dirname, "../.fixture");

/** The smallest framestack app: one page, an Express entry that listens. */
const sources = {
  "package.json": '{ "type": "module" }\n',
  ".env": "GREETING=hello from .env\n",
  ".env.local": "SECRET=never shipped\n",
  "src/index.ts": `import { existsSync } from "node:fs";
import express from "express";
import app from "express/rsc/bundle";

if (existsSync(".env")) process.loadEnvFile(".env");

const server = express();
server.use(app);
const listener = server.listen(Number(process.env.PORT), () =>
  console.log("listening " + listener.address().port),
);
`,
  "src/app/layout.tsx": `import { Outlet } from "react-router";

export default function Layout() {
  return <html lang="en"><head /><body><Outlet /></body></html>;
}
`,
  "src/app/page.tsx": `export default function Page() {
  return <h1>{process.env.GREETING}</h1>;
}
`,
};

/** Start a Node script and resolve with the port it reports on its first line. */
async function start(cwd: string, args: string[], line = /^listening (\d+)/m) {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, PORT: "0", NODE_ENV: "production" },
  });
  let errors = "";
  let output = "";
  const port = await new Promise<number>((done, fail) => {
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk;

      const match = line.exec(output);

      if (match) done(Number(match[1]));
    });
    child.stderr.on("data", (chunk: Buffer) => (errors += chunk));
    child.on("exit", (code) => fail(new Error(`exited ${code}: ${errors}`)));
  });

  return { port, output: () => output, stop: () => child.kill() };
}

before(async () => {
  rmSync(app, { recursive: true, force: true });

  for (const [file, source] of Object.entries(sources)) {
    mkdirSync(join(app, file, ".."), { recursive: true });
    writeFileSync(join(app, file), source);
  }

  const builder = await createBuilder({
    root: app,
    configFile: false,
    logLevel: "silent",
    plugins: [
      expressRsc({ directory: "./src/app" }),
      deploy(vercel()),
      deploy(node()),
    ],
  });

  await builder.buildApp();
});

after(() => rmSync(app, { recursive: true, force: true }));

test("vercel writes static files, one traced function, and routes", () => {
  const output = join(app, ".vercel/output");
  const func = join(output, "functions/index.func");
  const config = JSON.parse(readFileSync(join(output, "config.json"), "utf8"));
  const vc = JSON.parse(readFileSync(join(func, ".vc-config.json"), "utf8"));

  assert.ok(existsSync(join(output, "static/assets")));
  assert.equal(vc.handler, "handler.js");
  assert.match(vc.runtime, /^nodejs\d+\.x$/);
  assert.deepEqual(config.routes.slice(1), [
    { handle: "filesystem" },
    { src: "^/(.*)$", dest: "/index" },
  ]);
  const packed = join(func, relative(workspace, app));

  assert.ok(existsSync(join(packed, "dist/ssr/index.js")));
  assert.ok(existsSync(join(packed, ".env")));
  assert.ok(!existsSync(join(packed, ".env.local")));
  // Only what the server imports: the build tools stay behind.
  assert.ok(existsSync(join(func, "node_modules/express")));
  assert.ok(!existsSync(join(func, "node_modules/vite")));
});

test("the vercel function serves the app without opening its port", async () => {
  const func = join(app, ".vercel/output/functions/index.func");
  const server = await start(
    func,
    [
      "--input-type=module",
      "-e",
      `import http from "node:http";
import handler from "./handler.js";
const server = http.createServer(handler).listen(0, () =>
  console.log("handler " + server.address().port),
);`,
    ],
    /^handler (\d+)/m,
  );

  try {
    const response = await fetch(`http://localhost:${server.port}/`);

    assert.equal(response.status, 200);
    assert.match(await response.text(), /hello from \.env/);
    // The app's own listen() was caught, so it never reported a port.
    assert.doesNotMatch(server.output(), /listening/);
  } finally {
    server.stop();
  }
});

test("node writes a folder that runs on its own", async () => {
  const output = join(app, ".output");

  assert.ok(existsSync(join(output, "node_modules/express")));
  assert.ok(!existsSync(join(output, "node_modules/vite")));

  // The workspace layout is kept: the app sits where it does in the repo.
  const server = await start(join(output, relative(workspace, app)), [
    "dist/index.js",
  ]);

  try {
    const page = await fetch(`http://localhost:${server.port}/`);

    assert.equal(page.status, 200);
    assert.match(await page.text(), /hello from \.env/);
  } finally {
    server.stop();
  }
});
