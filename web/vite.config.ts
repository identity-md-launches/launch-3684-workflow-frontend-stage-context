import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
// @ts-expect-error plain ESM build script without types
import { buildManifest } from "./scripts/deployment.mjs";

/** In `vite dev` only: serve the same imd-deployment.json the build emits (asset list empty). */
const devManifest = (): Plugin => ({
  name: "imd-dev-manifest",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use("/imd-deployment.json", (_req, res) => {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(buildManifest([])));
    });
  },
});

/** Ship three's Basis Universal transcoder same-origin at ./basis/ (KTX2Loader loads it from there). */
const BASIS_FILES = ["basis_transcoder.js", "basis_transcoder.wasm"];
const basisDir = new URL("./node_modules/three/examples/jsm/libs/basis/", import.meta.url);
const basisTranscoder = (): Plugin => ({
  name: "imd-basis-transcoder",
  generateBundle() {
    for (const f of BASIS_FILES) this.emitFile({ type: "asset", fileName: `basis/${f}`, source: readFileSync(new URL(f, basisDir)) });
  },
  configureServer(server) {
    server.middlewares.use("/basis/", (req, res, next) => {
      const f = BASIS_FILES.find((n) => req.url?.startsWith(`/${n}`));
      if (!f) return next();
      res.setHeader("content-type", f.endsWith(".wasm") ? "application/wasm" : "text/javascript");
      res.end(readFileSync(new URL(f, basisDir)));
    });
  },
});

export default defineConfig({
  base: "./",
  plugins: [react(), devManifest(), basisTranscoder()],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500,
    rollupOptions: { output: { manualChunks: (id) => (id.includes("node_modules/three") ? "three" : id.includes("node_modules") ? "vendor" : undefined) } },
  },
  test: { environment: "jsdom", include: ["tests/**/*.test.{ts,tsx}"] },
} as never);
