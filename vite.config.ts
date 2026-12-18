import { defineConfig } from "vite";
import { attachApi } from "./server/api.ts";

export default defineConfig({
  server: {
    port: 5173,
    watch: { ignored: ["**/data/**", "**/config.json"] },
  },
  plugins: [
    {
      name: "game-api",
      configureServer(server) {
        server.middlewares.use(attachApi);
      },
    },
  ],
});
