import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { version } from "../package.json";

export default defineConfig(({ mode }) => {
  const practice = mode === "practice";
  const site = practice ? "http://localhost/*" : "https://operion-os.vercel.app/*";
  const manifest = {
    manifest_version: 3,
    name: practice ? "OperionOS practice" : "OperionOS",
    version,
    description: "What is left to do, quick tasks, and reminders even when OperionOS is closed.",
    icons: { 192: "icon-192.png", 512: "icon-512.png" },
    action: { default_popup: "popup.html", default_icon: "icon-192.png" },
    background: { service_worker: "background.js", type: "module" },
    content_scripts: [{ matches: [site], js: ["mark.js"], run_at: "document_start" }],
    permissions: ["storage", "alarms", "notifications", "activeTab"],
    host_permissions: [site],
  };
  return {
    root: fileURLToPath(new URL(".", import.meta.url)),
    envDir: fileURLToPath(new URL("..", import.meta.url)),
    base: "./",
    plugins: [react(), { name: "manifest", generateBundle() { this.emitFile({ type: "asset", fileName: "manifest.json", source: JSON.stringify(manifest, null, 2) }); } }],
    build: {
      outDir: fileURLToPath(new URL(`../node_modules/.cache/extension${practice ? "-practice" : ""}`, import.meta.url)),
      emptyOutDir: true,
      modulePreload: false,
      rollupOptions: {
        input: { popup: fileURLToPath(new URL("popup.html", import.meta.url)), background: fileURLToPath(new URL("background.ts", import.meta.url)) },
        output: { entryFileNames: "[name].js" },
      },
    },
  };
});
