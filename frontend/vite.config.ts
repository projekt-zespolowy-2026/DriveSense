import path from "path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
  },
  server: {
    proxy: {
      // Dev proxy: frontend calls relative "/api/v1/..." paths, Vite forwards
      // them to the local backend (no CORS in dev). Override the target with
      // API_PROXY_TARGET, e.g. API_PROXY_TARGET=http://api:8000 npm run dev
      // when the API runs in Docker Compose. Does not affect production serving.
      "/api": {
        target: process.env.API_PROXY_TARGET ?? "http://localhost:8000",
        changeOrigin: true,
      },
    },
  },
});
