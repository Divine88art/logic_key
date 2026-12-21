import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
    target: "es2022"
  },
  plugins: [
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      registerType: "prompt",
      injectRegister: false, // piloté par src/pwa.ts via virtual:pwa-register
      includeAssets: ["icons/icon-192.png", "icons/icon-512.png", "robots.txt", "llms.txt"],
      manifest: {
        id: "./",
        name: "My EDT – Emploi du temps & Habitudes",
        short_name: "My EDT",
        description:
          "Gestionnaire de semaine à deux univers : emploi du temps scolaire (Lundi à Samedi), devoirs, notes semestrielles et planning libre & habitudes sur 7 jours.",
        start_url: "./",
        scope: "./",
        display: "standalone",
        orientation: "any",
        background_color: "#f6f4ef",
        theme_color: "#F5B301",
        lang: "fr",
        categories: ["education", "productivity", "lifestyle"],
        icons: [
          {
            src: "icons/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any maskable"
          },
          {
            src: "icons/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable"
          }
        ]
      },
      injectManifest: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,webmanifest}"]
      }
    })
  ]
});
