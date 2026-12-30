import { defineConfig } from "vite";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(rootDir, "..");

export default defineConfig({
  server: {
    port: 5173,
    fs: {
      allow: [repoRoot],
    },
  },
  preview: {
    port: 4173,
  },
  build: {
    assetsInlineLimit: 0,
  },
});
