import type { RequestHandler } from "@qwik.dev/router";
import { clientDocument, loadClientKey } from "~/accounts/client-key";
import { accountsFor } from "~/accounts/request";

// How Tuxery describes itself to a brig·id server (`~/accounts/config`): the
// server reads this when someone signs in. Public, the same for everyone,
// and kept an hour: a server reads it again after that, which is how a new
// signing key reaches it.
export const onGet: RequestHandler = async (event) => {
  const accounts = accountsFor(event);
  const key = accounts && (await loadClientKey(accounts.config.clientKey));
  if (!accounts || !key) throw event.error(404, "Not Found");
  event.headers.set("Cache-Control", "public, max-age=3600");
  event.json(200, clientDocument(accounts.config.origin, key));
};
