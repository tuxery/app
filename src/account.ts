// The browser's side of accounts. Pages are rendered once for everyone and
// cached, so nothing about an account is in them: the browser asks
// `/api/account/` itself, and only a browser that signed in asks at all (a
// flag next to the settings in its own storage). Everyone else, which is
// nearly everyone, costs no request and gets no cookie.
//
// Signed in, the settings an account keeps (`~/accounts/synced-settings`)
// are saved to it on every change, with no button; the browser's storage
// keeps its own copy as before, so a page still opens with the right theme
// at once. When the account and the device disagree, the account wins, and
// an account with nothing saved yet takes the device's settings.
import {
  createContextId,
  useContext,
  useContextProvider,
  useSignal,
  useVisibleTask$,
  type Signal,
} from "@qwik.dev/core";
import {
  parseSynced,
  toSynced,
  withSyncedFormats,
  type AccountAnswer,
} from "~/accounts/synced-settings";
import type { SettingsState } from "~/settings";

export interface AccountState {
  /** Whether this site has accounts at all (`~/accounts/config`): without them nothing offers to sign in. */
  enabled: boolean;
  signedIn: Signal<boolean>;
  /** `false` until the browser knows whether it is signed in: until then, show neither state. */
  checked: Signal<boolean>;
  /** When this browser signed in (ISO date-time). */
  since: Signal<string | undefined>;
  /** The synced settings the account is known to hold, as JSON; `undefined` until it answered. */
  saved: Signal<string | undefined>;
}

/** Set once this browser has signed in, removed when it signs out: what lets every other browser skip the request. */
const FLAG_KEY = "tuxery:account";

/** How long after the last change the settings are sent, so dragging through options sends one request. */
const SAVE_DELAY_MS = 600;

function hasFlag(): boolean {
  try {
    return localStorage.getItem(FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

function setFlag(signedIn: boolean): void {
  try {
    if (signedIn) localStorage.setItem(FLAG_KEY, "1");
    else localStorage.removeItem(FLAG_KEY);
  } catch {
    // Storage unavailable: the account page still works, it always asks.
  }
}

function markSignedOut(account: AccountState): void {
  setFlag(false);
  account.signedIn.value = false;
  account.since.value = undefined;
  account.saved.value = undefined;
}

const currentSynced = (settings: SettingsState) =>
  JSON.stringify(toSynced(settings.theme.value, settings.installGroups.value));

const post = (path: string, body?: string) =>
  fetch(path, {
    method: "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body,
  });

/**
 * Finds out whether this browser is signed in and, if it is, brings the
 * account's settings in. `force` asks even without the flag: the account
 * page does, since it is where a person lands right after signing in.
 */
export function refreshAccount(
  account: AccountState,
  settings: SettingsState,
  options: { force?: boolean } = {},
): Promise<void> {
  // The layout and the account page both ask when that page loads: once.
  asking ??= ask(account, settings, options).finally(() => (asking = undefined));
  return asking;
}

let asking: Promise<void> | undefined;

async function ask(
  account: AccountState,
  settings: SettingsState,
  { force = false }: { force?: boolean },
): Promise<void> {
  if (!account.enabled) {
    account.checked.value = true;
    return;
  }
  const flagged = hasFlag();
  if (!flagged && !force) {
    account.signedIn.value = false;
    account.checked.value = true;
    return;
  }
  // The flag is nearly always right: show the signed-in header at once.
  if (flagged) account.signedIn.value = true;

  const before = currentSynced(settings);
  let answer: AccountAnswer;
  try {
    const response = await fetch("/api/account/", { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(String(response.status));
    answer = (await response.json()) as AccountAnswer;
  } catch {
    // Offline or the database is away: keep what the flag says.
    account.checked.value = true;
    return;
  }
  if (!answer.signedIn) {
    markSignedOut(account);
    account.checked.value = true;
    return;
  }

  setFlag(true);
  account.since.value = answer.since;
  const remote = parseSynced(answer.settings);
  if (remote && currentSynced(settings) === before) {
    // The account wins over what the device had.
    settings.theme.value = remote.theme;
    settings.installGroups.value = withSyncedFormats(settings.installGroups.value, remote);
    account.saved.value = currentSynced(settings);
  } else {
    // Nothing saved yet, or the person changed a setting while the account
    // was answering: the device's settings go to the account (the saving
    // task sees they differ from `saved`).
    account.saved.value = remote ? JSON.stringify(remote) : "";
  }
  account.signedIn.value = true;
  account.checked.value = true;
}

/** Signs this browser out. Its settings stay as they are. */
export async function signOut(account: AccountState): Promise<boolean> {
  const response = await post("/auth/sign-out/").catch(() => null);
  if (!response?.ok) return false;
  markSignedOut(account);
  return true;
}

/** Deletes the account for good. The settings this browser holds stay. */
export async function deleteAccount(account: AccountState): Promise<boolean> {
  const response = await post("/api/account/delete/").catch(() => null);
  if (!response?.ok) return false;
  markSignedOut(account);
  return true;
}

export const AccountContext = createContextId<AccountState>("tuxery.account");

/** Call once, at the layout root, after `useProvideSettings`. */
export const useProvideAccount = (settings: SettingsState, enabled: boolean): AccountState => {
  const state: AccountState = {
    enabled,
    signedIn: useSignal(false),
    checked: useSignal(false),
    since: useSignal<string | undefined>(undefined),
    saved: useSignal<string | undefined>(undefined),
  };
  useContextProvider(AccountContext, state);

  // Once the stored settings are read (the account's are compared to them).
  useVisibleTask$(({ track }) => {
    if (!track(() => settings.hydrated.value)) return;
    void refreshAccount(state, settings, {
      force: window.location.pathname.startsWith("/account/"),
    });
  });

  // Signed in: every change to a synced setting goes to the account.
  useVisibleTask$(({ track, cleanup }) => {
    const theme = track(() => settings.theme.value);
    const installGroups = track(() => settings.installGroups.value);
    const saved = track(() => state.saved.value);
    if (!track(() => state.signedIn.value) || saved === undefined) return;
    const current = JSON.stringify(toSynced(theme, installGroups));
    if (current === saved) return;
    const timer = setTimeout(async () => {
      const response = await post("/api/account/settings/", current).catch(() => null);
      if (response?.ok) state.saved.value = current;
      else if (response?.status === 401) markSignedOut(state);
    }, SAVE_DELAY_MS);
    cleanup(() => clearTimeout(timer));
  });

  return state;
};

export const useAccount = () => useContext(AccountContext);
