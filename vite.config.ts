import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  publicDir: "static", // public/ holds large files of the old site that must not be published
  build: {
    rollupOptions: {
      output: {
        // Changes rarely, so browsers keep it between releases.
        manualChunks: { firebase: ["firebase/app", "firebase/auth", "firebase/firestore"], react: ["react", "react-dom", "react-dom/client"] },
      },
    },
  },
});
