import { describe, expect, it } from "vitest";
import { defaultInstallGroups, setGroupShown } from "~/settings";
import { parseSynced, toSynced, withSyncedFormats } from "./synced-settings";

// `defaultInstallGroups()` builds new objects on every call, so these two
// change their own copy.
function groupsWith(choices: Record<string, "off" | "on">) {
  const groups = defaultInstallGroups();
  for (const group of groups) group.shown = choices[group.id] ?? group.shown;
  return groups;
}

/** The default groups, with every setup marked as already done on this device. */
function groupsWithEverySetupDone() {
  const groups = defaultInstallGroups();
  for (const group of groups) for (const repo of group.specialRepos) repo.activated = "on";
  return groups;
}

describe("toSynced", () => {
  it("keeps the theme and the formats a person chose, not the ones left on Auto", () => {
    expect(toSynced("dark", groupsWith({ Snap: "off", Flatpak: "on" }))).toEqual({
      theme: "dark",
      formats: { Flatpak: "on", Snap: "off" },
    });
    expect(toSynced("system", defaultInstallGroups())).toEqual({ theme: "system", formats: {} });
  });

  it("leaves out what describes the machine: setups already done", () => {
    const groups = groupsWithEverySetupDone();
    expect(toSynced("light", groups)).toEqual({ theme: "light", formats: {} });
  });

  it("serializes equal settings the same, whatever order they were chosen in", () => {
    const signal = { value: defaultInstallGroups() };
    const snap = signal.value.findIndex((group) => group.id === "Snap");
    const flatpak = signal.value.findIndex((group) => group.id === "Flatpak");
    setGroupShown(signal as never, snap, "off");
    setGroupShown(signal as never, flatpak, "on");
    expect(JSON.stringify(toSynced("dark", signal.value))).toBe(
      JSON.stringify(toSynced("dark", groupsWith({ Flatpak: "on", Snap: "off" }))),
    );
  });
});

describe("withSyncedFormats", () => {
  it("applies the account's choices and puts every other format back on Auto", () => {
    const device = groupsWith({ AppImage: "off" });
    const result = withSyncedFormats(device, { theme: "dark", formats: { Snap: "off" } });
    expect(result.find((group) => group.id === "Snap")?.shown).toBe("off");
    expect(result.find((group) => group.id === "AppImage")?.shown).toBe("auto");
  });

  it("leaves the device's setups as they are, and ignores a format it doesn't know", () => {
    const device = groupsWithEverySetupDone();
    const result = withSyncedFormats(device, { theme: "dark", formats: { Gone: "off" } });
    expect(result.map((group) => group.specialRepos)).toEqual(
      device.map((group) => group.specialRepos),
    );
    expect(result.every((group) => group.shown === "auto")).toBe(true);
  });

  it("round-trips with toSynced", () => {
    const synced = toSynced("light", groupsWith({ Snap: "off", GOG: "on" }));
    expect(toSynced("light", withSyncedFormats(defaultInstallGroups(), synced))).toEqual(synced);
  });
});

describe("parseSynced", () => {
  it("accepts what toSynced makes", () => {
    const synced = toSynced("dark", groupsWith({ Snap: "off" }));
    expect(parseSynced(JSON.parse(JSON.stringify(synced)))).toEqual(synced);
  });

  it.each([
    ["nothing", null],
    ["a string", "dark"],
    ["an unknown theme", { theme: "pink", formats: {} }],
    ["no formats", { theme: "dark" }],
    ["formats as a list", { theme: "dark", formats: ["Snap"] }],
    ["an Auto choice", { theme: "dark", formats: { Snap: "auto" } }],
    ["a choice that isn't one", { theme: "dark", formats: { Snap: true } }],
    ["an overlong format id", { theme: "dark", formats: { ["x".repeat(65)]: "off" } }],
    [
      "too many formats",
      {
        theme: "dark",
        formats: Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`f${i}`, "off"])),
      },
    ],
  ])("refuses %s", (_name, value) => {
    expect(parseSynced(value)).toBeNull();
  });

  it("drops anything else a request adds", () => {
    expect(parseSynced({ theme: "dark", formats: {}, osId: "ubuntu", admin: true })).toEqual({
      theme: "dark",
      formats: {},
    });
  });
});
