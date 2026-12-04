import { defineConfig } from "vite";
export default defineConfig({
  optimizeDeps: { include: ["libopus-wasm"] },
  build: {
    target: "es2022",
    outDir: "dist/client",
    rollupOptions: {
      input: {
        main: "index.html",
        town: "town.html",
        // 4.0 ENGINE candidate host — isolated from the 3.x production entry.
        v4candidate: "v4-candidate.html",
      },
    },
  },
  worker: { format: "es" },
});
