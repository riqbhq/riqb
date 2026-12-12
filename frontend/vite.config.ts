import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// In development the Vite server proxies API calls to the FastAPI backend, so
// the frontend always talks to relative URLs (same as behind nginx in Docker).
const backend = process.env.CLOUDPULSE_API_URL ?? "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      "/api": backend,
      "/metrics": backend,
      "/docs": backend,
      "/openapi.json": backend,
    },
  },
  build: {
    chunkSizeWarningLimit: 600,
  },
});
