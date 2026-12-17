import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "nextify-web",
    entrypoint,
    compatibilityDate: "2026-12-17",
    assets: {
      directory: "./dist",
      notFoundHandling: "single-page-application",
      runWorkerFirst: [
        "/api/*",
        "/v2/*",
        "/rss",
        "/rss.xml",
        "/sitemap.xml",
      ],
    },
    observability: {
      enabled: true,
      headSamplingRate: 1,
      logs: {
        enabled: true,
        headSamplingRate: 1,
        persist: true,
        invocationLogs: true,
      },
      traces: {
        enabled: true,
        headSamplingRate: 1,
        persist: true,
      },
    },
    env: {
      ASSETS: bindings.assets(),
      ORIGIN_BASE_URL: bindings.text("https://origin.nextifyos.com"),
      QUANT_ORIGIN_BASE_URL: bindings.text(""),
    },
  },
});
