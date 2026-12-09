# framestack

## Getting started

```sh
npx create-framestack-app my-app
cd my-app
npm run dev
```

Generate types and models from your database:

```sh
npx framestack generate
```

Build and run:

```sh
npm run build
node dist/index.js
```

## Deploy

`@opentyped/framestack-deploy` packages the build for a host when `vite build` finishes. Your Express entry stays as it is.

```ts
// vite.config.ts
import { deploy, node, vercel } from "@opentyped/framestack-deploy";

export default defineConfig({
  plugins: [expressRsc({ directory: "./src/app" }), deploy(vercel())],
});
```

- `vercel()` writes `.vercel/output` (Build Output API). Browser files go to the CDN, and the app runs as one Node function. On Vercel, set the framework preset to "Other" and the build command to `vite build`.
- `node({ directory: ".output" })` writes a folder that runs with `node dist/index.js` and needs no `npm install`. It suits a container or a plain server.

Both ship only the `node_modules` files the server imports, plus `.env` (change this with `deploy(target, { include })`). `.env.local` is never shipped.
