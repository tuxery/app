/*
 * The entry point of the plain Node server: the same router and pages as
 * the Cloudflare Worker (entry.cloudflare-pages.tsx), behind `node:http`.
 *
 * Meant to sit behind a reverse proxy that owns TLS, the page cache and the
 * per-client limits, so it has none of the Worker's edge cache. The catalog
 * comes from TURSO_DB_URL, which here can be a local file
 * (`file:/data/catalog.db`): no database server at all.
 */
import { createQwikRouter } from "@qwik.dev/router/middleware/node";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import render from "./entry.ssr";
import { SECURITY_HEADERS } from "./security-headers";

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";

const { router, notFound, staticFile } = createQwikRouter({
  render,
  static: {
    root: fileURLToPath(new URL("../dist/", import.meta.url)),
    cacheControl: "public, max-age=31536000, immutable",
  },
  // Behind a proxy the request's own host is the proxy's upstream address:
  // ORIGIN names the public one (https://tuxery.store).
  getOrigin: (request) =>
    process.env.ORIGIN ?? `http://${request.headers.host ?? `localhost:${PORT}`}`,
});

const server = createServer((request, response) => {
  void staticFile(request, response, () => {
    for (const [name, value] of SECURITY_HEADERS) response.setHeader(name, value);
    void router(request, response, () => {
      void notFound(request, response, () => {});
    });
  });
});

server.listen(PORT, HOST, () => {
  console.log(`tuxery: listening on http://${HOST}:${PORT}`);
});

// A container stop is a SIGTERM: finish the requests in flight, then leave.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
