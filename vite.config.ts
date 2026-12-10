import { defineConfig, type Plugin } from "vite";
const redactOpusDebugPaths=():Plugin=>({
  name:'unwritten-redact-opus-debug-paths',
  enforce:'pre',
  transform(code,id){
    if(!id.replaceAll('\\','/').split('?')[0]?.endsWith('/libopus-wasm/dist/generated/libopus.generated.mjs'))return;
    const prefix='/Users/steipete/Projects/libopus-wasm/.cache/opus-1.6.1';
    // The generated JS embeds binary data; retain byte length inside WASM.
    return code.replaceAll(prefix,'libopus-src/opus-1.6.1'.padEnd(prefix.length,'_'));
  }
});
export default defineConfig({
  plugins:[redactOpusDebugPaths()],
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
        // 4.0 G1 real vertical-slice candidate (B fixed-SHA assets, non-production).
        v4slice: "v4-slice.html",
      },
    },
  },
  worker: { format: "es", plugins:()=>[redactOpusDebugPaths()] },
});
