// Prints a new private key for ACCOUNTS_CLIENT_KEY (README's "Accounts"):
// the key Tuxery proves itself with to the brig·id server, one for
// production and another for Previews. Nothing is written anywhere: pipe
// the output straight into OpenBao (run it with `node`, not through pnpm,
// which adds a line of its own to the output), e.g.
//   node scripts/new-accounts-key.ts | bao kv patch -mount=kv orgs/tuxery PREVIEW_ACCOUNTS_CLIENT_KEY=-
// Replacing a key signs nobody out and loses no account: the site
// publishes the new public half by itself (/oauth-client-metadata.json).
import { generateKeyPairSync, randomUUID } from "node:crypto";

const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
process.stdout.write(
  JSON.stringify({ ...privateKey.export({ format: "jwk" }), kid: randomUUID() }),
);
