import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 6175,
    strictPort: true,
    open: true,
  },
  preview: {
    port: 6175,
    strictPort: true,
  },
});
