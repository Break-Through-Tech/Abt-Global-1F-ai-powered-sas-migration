import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development the API runs separately (python -m webapp) and Vite forwards /api to it.
const api = process.env.SAS_WEB_API ?? "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [react()],
  build: { chunkSizeWarningLimit: 800 }, // a local tool: one bundle is fine
  server: {
    port: 5173,
    proxy: { "/api": api },
  },
});
