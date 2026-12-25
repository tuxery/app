import { describe, expect, it } from "vitest";
import type { SourcedPackage } from "./catalog-types";
import { installWays, mainAction, needsSetup, waysForSystem } from "./install-ways";
import { findOsEntry } from "./os-catalog";
import { defaultInstallGroups } from "./settings";

const pkg = (overrides: Partial<SourcedPackage>): SourcedPackage => ({
  source: "flatpak-flathub",
  name: "demo",
  description: "",
  version: "1.0",
  ...overrides,
});

const FIREFOX = [
  pkg({ source: "pacman-aur", name: "firefox-bin", flavors: ["bin"] }),
  pkg({ source: "pacman-aur", name: "firefox" }),
  pkg({ source: "deb-ubuntu", name: "firefox" }),
  pkg({ source: "rpm-fedora", name: "firefox" }),
  pkg({ source: "pacman-arch", name: "firefox" }),
  pkg({ source: "snap-snapcraft", name: "firefox", appId: "firefox" }),
  pkg({ source: "flatpak-flathub", name: "Firefox", appId: "org.mozilla.firefox" }),
  pkg({ source: "appimage", name: "Firefox", homepage: "https://example.org/firefox.AppImage" }),
];

const way = (packages: SourcedPackage[], id: string) => {
  const found = installWays(packages, "https://demo.example/").find((entry) => entry.id === id);
  if (!found) throw new Error(`no way ${id}`);
  return found;
};

describe("installWays", () => {
  it("lists one way per source, in the platforms' order", () => {
    expect(installWays(FIREFOX).map((entry) => entry.id)).toEqual([
      "flatpak-flathub",
      "snap-snapcraft",
      "appimage",
      "pacman-aur",
      "pacman-arch",
      "deb-ubuntu",
      "rpm-fedora",
    ]);
  });

  it("names each place the way people do", () => {
    expect(installWays(FIREFOX).map((entry) => entry.label)).toEqual([
      "Flathub",
      "Snap Store",
      "AppImage",
      "AUR",
      "Arch Linux",
      "Ubuntu",
      "Fedora",
    ]);
  });

  it("acts on a source's default build and keeps the others aside", () => {
    const aur = way(FIREFOX, "pacman-aur");
    expect(aur.pkg.name).toBe("firefox");
    expect(aur.otherBuilds.map((build) => build.name)).toEqual(["firefox-bin"]);
    expect(aur.command).toBe("yay -S firefox");
  });

  it("leaves out sources that only add details to an app", () => {
    const packages = [pkg({ source: "deb-debian-appstream" as never }), pkg({})];
    expect(installWays(packages).map((entry) => entry.id)).toEqual(["flatpak-flathub"]);
  });

  it("gives a store its deep link, its command and its one-time setup", () => {
    const flathub = way(FIREFOX, "flatpak-flathub");
    expect(flathub.deepLink).toBe("appstream://org.mozilla.firefox");
    expect(flathub.command).toBe("flatpak install flathub org.mozilla.firefox");
    expect(flathub.setupId).toBe("flathub");
    expect(flathub.sandboxed).toBe(true);
    expect(flathub.crossDistro).toBe(true);
    expect(way(FIREFOX, "snap-snapcraft").deepLinkNeedsFrame).toBe(true);
  });

  it("sends a source without a command to a page: its own, else the app's", () => {
    expect(way(FIREFOX, "appimage").page).toBe("https://example.org/firefox.AppImage");
    expect(way([pkg({ source: "lutris" })], "lutris").page).toBe("https://demo.example/");
    expect(way([pkg({ source: "lutris", homepage: "javascript:alert(1)" })], "lutris").page).toBe(
      undefined,
    );
  });

  it("says what each kind of source is good for", () => {
    expect(way(FIREFOX, "rpm-fedora").pros).toBe(
      "It comes from Fedora itself and updates with the rest of your system.",
    );
    expect(way(FIREFOX, "pacman-aur").pros).toContain("written by Arch users");
  });
});

describe("needsSetup", () => {
  const groups = defaultInstallGroups();

  it("is false for a source with nothing to set up", () => {
    expect(needsSetup(way(FIREFOX, "rpm-fedora"), groups, findOsEntry("fedora"))).toBe(false);
  });

  it("is true until the system or the visitor says it's done", () => {
    const flathub = way(FIREFOX, "flatpak-flathub");
    expect(needsSetup(flathub, groups, undefined)).toBe(true);
    expect(needsSetup(flathub, groups, findOsEntry("debian"))).toBe(true);
    // Linux Mint ships with Flathub already added.
    expect(needsSetup(flathub, groups, findOsEntry("linux-mint"))).toBe(false);
    expect(needsSetup(way(FIREFOX, "snap-snapcraft"), groups, findOsEntry("ubuntu"))).toBe(false);
  });
});

describe("waysForSystem", () => {
  const groups = defaultInstallGroups();
  const ways = installWays(FIREFOX);

  it("keeps every way and puts Flatpak forward when no system is chosen", () => {
    const result = waysForSystem(ways, groups, undefined);
    expect(result.here).toHaveLength(ways.length);
    expect(result.elsewhere).toEqual([]);
    expect(result.best?.id).toBe("flatpak-flathub");
  });

  it("puts the system's own package forward and sets other distributions aside", () => {
    const result = waysForSystem(ways, groups, findOsEntry("fedora"));
    expect(result.best?.id).toBe("rpm-fedora");
    expect(result.here.map((entry) => entry.id)).toEqual([
      "flatpak-flathub",
      "snap-snapcraft",
      "appimage",
      "rpm-fedora",
    ]);
    expect(result.elsewhere.map((entry) => entry.id)).toEqual([
      "pacman-aur",
      "pacman-arch",
      "deb-ubuntu",
    ]);
  });

  it("prefers the distribution's own package to a community one in the same group", () => {
    expect(waysForSystem(ways, groups, findOsEntry("arch")).best?.id).toBe("pacman-arch");
    const aurOnly = installWays([pkg({ source: "pacman-aur" })]);
    expect(waysForSystem(aurOnly, groups, findOsEntry("arch")).best?.id).toBe("pacman-aur");
  });

  it("falls back to Flatpak when the system doesn't package the app", () => {
    expect(waysForSystem(ways, groups, findOsEntry("debian")).best?.id).toBe("flatpak-flathub");
  });

  it("keeps a publisher's apt repository for the systems that use apt, last in the list", () => {
    const withVendor = installWays([
      pkg({ source: "vendor-repos", homepage: "https://demo.example/install" }),
      ...FIREFOX,
    ]);
    expect(withVendor.at(-1)?.id).toBe("vendor-repos");
    const on = (id: string) =>
      waysForSystem(withVendor, groups, findOsEntry(id)).here.some(
        (entry) => entry.id === "vendor-repos",
      );
    expect(on("debian")).toBe(true);
    expect(on("linux-mint")).toBe(true);
    expect(on("fedora")).toBe(false);
    expect(waysForSystem(withVendor, groups, undefined).here).toHaveLength(withVendor.length);
    expect(mainAction(withVendor.at(-1)!, false)).toMatchObject({
      kind: "page",
      label: "See the website",
    });
  });

  it("has nothing to put forward when nothing fits", () => {
    const fedoraOnly = installWays([pkg({ source: "rpm-fedora" })]);
    const result = waysForSystem(fedoraOnly, groups, findOsEntry("debian"));
    expect(result.best).toBeUndefined();
    expect(result.elsewhere).toHaveLength(1);
  });
});

describe("mainAction", () => {
  it("installs when a click can start it and nothing is left to set up", () => {
    expect(mainAction(way(FIREFOX, "flatpak-flathub"), false)).toEqual({
      kind: "install",
      url: "appstream://org.mozilla.firefox",
      label: "Install",
      needsFrame: false,
    });
    expect(mainAction(way(FIREFOX, "deb-ubuntu"), false)).toMatchObject({
      kind: "install",
      url: "apt:firefox",
    });
  });

  it("opens the instructions when a setup comes first or only a command exists", () => {
    expect(mainAction(way(FIREFOX, "flatpak-flathub"), true)).toEqual({
      kind: "steps",
      label: "How to install",
    });
    expect(mainAction(way(FIREFOX, "rpm-fedora"), false).kind).toBe("steps");
  });

  it("opens the page for a download, a shop or an installer list", () => {
    expect(mainAction(way(FIREFOX, "appimage"), true)).toEqual({
      kind: "page",
      url: "https://example.org/firefox.AppImage",
      label: "Download",
    });
    expect(mainAction(way([pkg({ source: "lutris" })], "lutris"), false)).toMatchObject({
      kind: "page",
      label: "Open on Lutris",
    });
    expect(mainAction(way([pkg({ source: "gog" })], "gog"), false)).toMatchObject({
      label: "Open on GOG",
    });
  });

  it("falls back to the instructions when a link-only source has no page", () => {
    const bare = installWays([pkg({ source: "lutris" })])[0];
    expect(mainAction(bare, false).kind).toBe("steps");
  });
});
