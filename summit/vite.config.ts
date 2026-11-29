import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const allowedHosts = [
  "tggs8x9b9q-3000.agent37.app",
  "pv-648113dd89d8-a37l-e267ad3a-b5c8-4e0c-b5e7-a54ff2f0a670.freebuff.site",
  "localhost",
  "127.0.0.1",
];

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "0.0.0.0",
    port: 3000,
    strictPort: true,
    allowedHosts,
  },
  preview: {
    host: "0.0.0.0",
    port: 3000,
    strictPort: true,
    allowedHosts,
  },
});
