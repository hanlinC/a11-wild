import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";

/** Preload the primary latin variable font in index.html so it fetches in parallel with the bundle instead of waiting for CSS, avoiding FOUT layout shifts. */
function preloadLatinFont(): Plugin {
  return {
    name: "preload-latin-font",
    enforce: "post",
    transformIndexHtml(html, ctx) {
      if (!ctx.bundle) return html;
      const font = Object.keys(ctx.bundle).find((file) => /plus-jakarta-sans-latin-wght-normal.*\.woff2$/.test(file));
      if (!font) return html;
      return {
        html,
        tags: [
          {
            tag: "link",
            attrs: { rel: "preload", as: "font", type: "font/woff2", href: `/${font}`, crossorigin: "" },
            injectTo: "head",
          },
        ],
      };
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), preloadLatinFont()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  build: { outDir: "dist", sourcemap: false },
});
