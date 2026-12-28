import { nodeServerAdapter } from "@qwik.dev/router/adapters/node-server/vite";
import { extendConfig } from "@qwik.dev/router/vite";
import baseConfig from "../../vite.config.ts";

// The same app as a plain Node server (src/entry.node-server.tsx), for a
// machine of our own instead of a Cloudflare Worker: `pnpm build.node`
// writes server/, `pnpm serve.node` runs it. Built next to the Worker
// bundle, not instead of it.
export default extendConfig(baseConfig, () => {
  return {
    build: {
      ssr: true,
      outDir: "server",
      rollupOptions: {
        input: ["src/entry.node-server.tsx", "@qwik-router-config"],
      },
    },
    // No static generation, for the Worker build's reason: every page reads
    // the catalog.
    plugins: [nodeServerAdapter({ name: "node-server", ssg: null })],
  };
});
