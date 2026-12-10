import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const proxyTarget =
    env.API_PROXY_TARGET || "http://127.0.0.1:5000";

  return {
    plugins: [react()],
    server: {
      proxy: {
        "/api": proxyTarget,
        "/uploads": proxyTarget,
        "/socket.io": {
          target: proxyTarget,
          ws: true,
        },
      },
    },
  };
});
