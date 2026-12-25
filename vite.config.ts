import { reactRouter } from "@react-router/dev/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tailwindcss(),
    reactRouter(),
  ],
  resolve: {
    tsconfigPaths: true,
  },
  // Os navegadores padrão, com o Safari do 16.4 para o 15: sem isto o build escreve
  // (width<=767px), que o iPhone antes do iOS 16.4 ignora.
  build: { cssTarget: ["chrome111", "edge111", "firefox114", "safari15"] },
});
