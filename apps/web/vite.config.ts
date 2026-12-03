import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const { API_PROXY_TARGET } = loadEnv(mode, process.cwd(), "API_PROXY_TARGET");

  return {
    plugins: [react()],
    server: {
      proxy: API_PROXY_TARGET
        ? { "/api": API_PROXY_TARGET, "/uploads": API_PROXY_TARGET }
        : undefined,
    },
  };
});
