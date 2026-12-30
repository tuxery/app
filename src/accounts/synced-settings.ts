// The part of the settings an account keeps, so a signed-in person finds it
// on every device: the theme and which formats they show or hide. The
// operating system and the "I've already done this" setups stay in the
// browser: they describe a machine, not a person. No server-only import
// here: the browser (`~/account`) and the server (`/api/account/`) share
// this file. Pure, unit-tested in synced-settings.spec.ts.
import type { InstallFormatGroup, Theme } from "~/settings";

export interface SyncedSettings {
  theme: Theme;
  /** A format's id (`InstallFormatGroup.id`) to the person's own choice. Formats left on Auto aren't listed. */
  formats: Record<string, "off" | "on">;
}

const THEMES = new Set<string>(["light", "dark", "system"]);
const MAX_FORMATS = 100;
const MAX_ID_LENGTH = 64;

/** What the account keeps of the current settings. Formats come in `installGroups`' own order, so two equal settings serialize the same. */
export function toSynced(theme: Theme, installGroups: InstallFormatGroup[]): SyncedSettings {
  const formats: SyncedSettings["formats"] = {};
  for (const group of installGroups) {
    if (group.shown !== "auto") formats[group.id] = group.shown;
  }
  return { theme, formats };
}

/** `installGroups` with the account's show/hide choices: a format it doesn't list goes back to Auto. Setups are left as they are. */
export function withSyncedFormats(
  installGroups: InstallFormatGroup[],
  synced: SyncedSettings,
): InstallFormatGroup[] {
  return installGroups.map((group) => ({ ...group, shown: synced.formats[group.id] ?? "auto" }));
}

/** `value` as `SyncedSettings` if it is shaped like one, else `null`: what the server accepts to store, and what the browser accepts back. */
export function parseSynced(value: unknown): SyncedSettings | null {
  if (!value || typeof value !== "object") return null;
  const { theme, formats } = value as { theme?: unknown; formats?: unknown };
  if (typeof theme !== "string" || !THEMES.has(theme)) return null;
  if (!formats || typeof formats !== "object" || Array.isArray(formats)) return null;
  const entries = Object.entries(formats as Record<string, unknown>);
  if (entries.length > MAX_FORMATS) return null;
  const kept: SyncedSettings["formats"] = {};
  for (const [id, shown] of entries) {
    if (id.length === 0 || id.length > MAX_ID_LENGTH) return null;
    if (shown !== "off" && shown !== "on") return null;
    kept[id] = shown;
  }
  return { theme: theme as Theme, formats: kept };
}

/** What `/api/account/` answers: whether this browser is signed in, since when, and the settings its account keeps (`null` before the first save). */
export type AccountAnswer =
  | { signedIn: false }
  | { signedIn: true; since: string; settings: SyncedSettings | null };
