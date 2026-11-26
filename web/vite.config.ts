import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// In development, /api is forwarded to the Python server on port 8001.
export default defineConfig({
  base: process.env.VITE_BASE ?? "/",
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:8001",
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
  },
});
