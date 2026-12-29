import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vite";

export default defineConfig({
  // .env unico en la raiz del monorepo; solo se exponen variables con estos prefijos
  envDir: "../..",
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
        name: "ControlFinanzas",
        short_name: "Finanzas",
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
});
