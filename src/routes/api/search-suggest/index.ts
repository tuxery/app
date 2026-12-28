import type { RequestHandler } from "@qwik.dev/router";
import { getSearchSuggestJson } from "~/catalog";
import { isCatalogUnavailable } from "~/catalog-status";
import { resolveServerEnv } from "~/server-env";

// The best-known apps' names (catalog's `searchSuggest`, about 50 KB
// compressed), fetched by the browser the first time somebody uses a search
// box and filtered there as they type (`~/search-suggest`): suggestions
// never cost a request per keystroke. Cached like `/api/home/`: the list
// only changes when the catalog is published.
export const onGet: RequestHandler = async ({
  cacheControl,
  headers,
  platform,
  send,
  sharedMap,
}) => {
  headers.set("Content-Type", "application/json; charset=utf-8");
  const json = isCatalogUnavailable(sharedMap)
    ? undefined
    : await getSearchSuggestJson(resolveServerEnv(platform));
  if (!json) {
    cacheControl({ noStore: true });
    send(503, "[]");
    return;
  }
  cacheControl({ public: true, maxAge: 300, sMaxAge: 3600, staleWhileRevalidate: 86400 });
  send(200, json);
};
