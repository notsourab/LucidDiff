import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The client is served by the agentWatch process in production. In development,
// run `npm start -- --no-open` and `npm run dev:client`; Vite proxies the API.
export default defineConfig({
  root: "src/client",
  plugins: [react()],
  worker: { format: "es" },
  build: {
    outDir: "../../dist/client",
    emptyOutDir: true,
  },
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:4317",
        // agentWatch answers only its own Host and Origin; present the proxied call as its own.
        changeOrigin: true,
        configure: (proxy) => proxy.on("proxyReq", (request) => request.removeHeader("origin")),
      },
    },
  },
});
