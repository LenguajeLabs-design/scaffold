import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import runtimeErrorOverlay from "@replit/vite-plugin-runtime-error-modal";
import { createRequire } from "module";
import { readFileSync } from "fs";
import type { Plugin } from "vite";

/**
 * Serve the photo-reading (OCR) engine and its English data from Scaffold's own
 * site, so photos of curriculum pages are read entirely in the teacher's
 * browser and no third-party CDN is contacted. Files are only fetched when a
 * teacher adds a photo.
 */
function ocrAssets(): Plugin {
  const require = createRequire(import.meta.url);
  const tesseract = path.dirname(require.resolve("tesseract.js/package.json"));
  const fromTesseract = createRequire(path.join(tesseract, "package.json"));
  const core = path.dirname(fromTesseract.resolve("tesseract.js-core/package.json"));
  const lang = path.dirname(require.resolve("@tesseract.js-data/eng/package.json"));
  const files: Record<string, string> = {
    "pdf.worker.min.mjs": path.join(path.dirname(require.resolve("pdfjs-dist/package.json")), "build/pdf.worker.min.mjs"),
    "worker.min.js": path.join(tesseract, "dist/worker.min.js"),
    "eng.traineddata.gz": path.join(lang, "4.0.0_best_int/eng.traineddata.gz"),
    ...Object.fromEntries(
      ["", "simd-", "relaxedsimd-"].map((variant) => [
        `tesseract-core-${variant}lstm.wasm.js`,
        path.join(core, `tesseract-core-${variant}lstm.wasm.js`),
      ]),
    ),
  };
  return {
    name: "scaffold-ocr-assets",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.split("?")[0].replace(/^.*\/ocr\//, "");
        if (!req.url?.includes("/ocr/") || !name || !files[name]) return next();
        res.setHeader(
          "Content-Type",
          name.endsWith(".gz") ? "application/octet-stream" : "text/javascript",
        );
        res.end(readFileSync(files[name]));
      });
    },
    generateBundle() {
      for (const [name, file] of Object.entries(files))
        this.emitFile({
          type: "asset",
          fileName: `ocr/${name}`,
          source: readFileSync(file),
        });
    },
  };
}

const rawPort = process.env.PORT ?? "5173";
const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const basePath = process.env.BASE_PATH ?? "/";
const previewApiTarget = process.env.PREVIEW_API_TARGET?.trim();

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    tailwindcss(),
    runtimeErrorOverlay(),
    ...((process.env.NODE_ENV !== "production" || process.env.VITE_PATHWAY_PREVIEW === "true") ? [ocrAssets()] : []),
    ...(process.env.NODE_ENV !== "production" &&
    process.env.REPL_ID !== undefined
      ? [
          await import("@replit/vite-plugin-cartographer").then((m) =>
            m.cartographer({
              root: path.resolve(import.meta.dirname, ".."),
            }),
          ),
          await import("@replit/vite-plugin-dev-banner").then((m) =>
            m.devBanner(),
          ),
        ]
      : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@assets": path.resolve(import.meta.dirname, "..", "..", "attached_assets"),
    },
    dedupe: ["react", "react-dom"],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
  preview: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
    ...(previewApiTarget
      ? {
          proxy: {
            "/api": {
              target: previewApiTarget,
              changeOrigin: true,
              configure(proxy) {
                proxy.on("proxyReq", (proxyRequest) => {
                  proxyRequest.removeHeader("origin");
                });
              },
            },
          },
        }
      : {}),
  },
});
