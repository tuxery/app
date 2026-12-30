// Serves the stand-in brig·id server (src/accounts/testing/fake-issuer.ts)
// over HTTP, for e2e-accounts/ and for trying a sign-in locally without a
// passkey: `node scripts/accounts-test-issuer.ts [port]` (default 5178),
// then ACCOUNTS_ISSUER=http://127.0.0.1:<port> for the app. It signs in
// whoever asks, always as the same person: never run it anywhere public.
import { createServer } from "node:http";
import { createFakeIssuer } from "../src/accounts/testing/fake-issuer.ts";

const port = Number(process.argv[2] ?? 5178);
const issuer = `http://127.0.0.1:${port}`;
const fake = await createFakeIssuer(issuer, { subject: "local-test-person" });

createServer(async (incoming, outgoing) => {
  const chunks: Buffer[] = [];
  for await (const chunk of incoming) chunks.push(chunk as Buffer);
  const response = await fake.handle(
    new Request(issuer + incoming.url, {
      method: incoming.method,
      headers: incoming.headers as Record<string, string>,
      body: incoming.method === "POST" ? Buffer.concat(chunks) : undefined,
    }),
  );
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, "127.0.0.1", () => console.log(`Test brig·id server on ${issuer}`));
