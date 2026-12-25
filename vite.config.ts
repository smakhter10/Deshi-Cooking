import { defineConfig } from "vite";

// Relative base so the production build also works when served from a sub-path.
export default defineConfig({
  base: "./",
  build: {
    target: "es2022",
    // Three.js alone is ~550 kB minified; keep the size warning meaningful for app code.
    chunkSizeWarningLimit: 900,
  },
});
