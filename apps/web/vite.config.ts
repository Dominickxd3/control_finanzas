import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig, loadEnv } from "vite";

const RAIZ = fileURLToPath(new URL("../..", import.meta.url));

export default defineConfig(({ command, mode }) => {
  // En desarrollo la API esta donde diga API_PORT: un solo lugar para el puerto, el mismo .env que ella lee
  const env = loadEnv(mode, RAIZ, "");
  if (command === "serve" && !env.VITE_API_URL && !env.NEXT_PUBLIC_API_URL) process.env.VITE_API_URL = `http://localhost:${env.API_PORT || 3001}/api`;
  return {
    // .env unico en la raiz del monorepo; solo se exponen variables con estos prefijos
    envDir: RAIZ,
    envPrefix: ["VITE_", "NEXT_PUBLIC_"],
    // Mismo puerto que antes: se conserva la sesion guardada en el navegador
    server: { port: 3000, strictPort: true },
    preview: { port: 3000, strictPort: true },
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: "autoUpdate",
        // Workbox guarda solo la aplicacion (archivos estaticos). Las respuestas de la API
        // NO se almacenan: son datos financieros.
        workbox: {
          globPatterns: ["**/*.{js,css,html,png,webp,woff2}"],
          navigateFallbackDenylist: [/^\/api\//],
        },
        manifest: {
          name: "FinanzasDon",
          short_name: "FinanzasDon",
          lang: "es",
          id: "/",
          start_url: "/",
          display: "standalone",
          background_color: "#ffffff",
          theme_color: "#ffffff",
          icons: [
            { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
            { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        },
      }),
    ],
    build: {
      rolldownOptions: {
        output: { codeSplitting: { groups: [{ name: "echarts", test: /echarts|zrender/ }] } },
      },
    },
    test: { include: ["src/**/*.test.ts"] },
  };
});
