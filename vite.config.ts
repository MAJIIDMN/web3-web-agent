import { defineConfig } from "vite";

export default defineConfig({
  build: {
    // The CSP allows fonts and images from 'self' only, so never inline assets as data: URIs.
    assetsInlineLimit: 0,
    // three.js is one lazy chunk loaded after the page renders; its size is expected.
    chunkSizeWarningLimit: 700,
  },
});
