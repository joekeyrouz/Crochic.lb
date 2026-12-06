import { build as buildServer } from "esbuild";
import { build as buildClient } from "vite";

process.env.NODE_ENV = "production";

await buildClient();
await buildServer({
  entryPoints: ["api/boot.ts"],
  platform: "node",
  bundle: true,
  format: "esm",
  outdir: "dist",
  banner: {
    js: "import { createRequire } from 'module';const require = createRequire(import.meta.url);",
  },
});
