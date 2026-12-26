import { describe, expect, it } from "vitest";
import type { SourcedPackage } from "./catalog-types";
import { screenshotCredit } from "./screenshot-credit";

const pkg = (overrides: Partial<SourcedPackage>): SourcedPackage => ({
  source: "flatpak-flathub",
  name: "demo",
  description: "",
  version: "1.0",
  ...overrides,
});

describe("screenshotCredit", () => {
  it("says nothing when the dataset doesn't name an origin", () => {
    expect(screenshotCredit(undefined)).toBeUndefined();
  });

  it("names a store and links to the app's listing there", () => {
    const packages = [pkg({ source: "flatpak-flathub", appId: "org.demo.Demo" })];
    expect(screenshotCredit({ source: "flatpak-flathub" }, packages)).toEqual({
      place: "Flathub",
      url: "https://flathub.org/apps/org.demo.Demo",
      automatic: false,
    });
    expect(
      screenshotCredit({ source: "snap-snapcraft" }, [
        pkg({ source: "snap-snapcraft", appId: "demo" }),
      ]),
    ).toEqual({ place: "the Snap Store", url: "https://snapcraft.io/demo", automatic: false });
  });

  it("links to the default build's listing, not a beta's", () => {
    const packages = [
      pkg({ appId: "org.demo.Demo.Beta", risk: "beta" }),
      pkg({ appId: "org.demo.Demo" }),
    ];
    expect(screenshotCredit({ source: "flatpak-flathub" }, packages)?.url).toBe(
      "https://flathub.org/apps/org.demo.Demo",
    );
  });

  it("uses the package's own page for AppImageHub", () => {
    const packages = [pkg({ source: "appimagehub", homepage: "https://www.appimagehub.com/p/1" })];
    expect(screenshotCredit({ source: "appimagehub" }, packages)).toEqual({
      place: "AppImageHub",
      url: "https://www.appimagehub.com/p/1",
      automatic: false,
    });
  });

  it("names a store without a link when it has no listing to open", () => {
    expect(screenshotCredit({ source: "flatpak-flathub" })).toEqual({
      place: "Flathub",
      url: undefined,
      automatic: false,
    });
    expect(screenshotCredit({ source: "flatpak-appcenter" })?.place).toBe("elementary AppCenter");
    expect(screenshotCredit({ source: "appimage" })?.place).toBe("appimage.github.io");
  });

  it("names the distribution for its AppStream feed, without a link", () => {
    const packages = [pkg({ source: "deb-debian", name: "demo" })];
    expect(screenshotCredit({ source: "deb-debian-appstream" }, packages)).toEqual({
      place: "Debian",
      automatic: false,
    });
    expect(screenshotCredit({ source: "pacman-arch-appstream" })?.place).toBe("Arch Linux");
  });

  it("says nothing for a source it doesn't know", () => {
    expect(screenshotCredit({ source: "some-new-source" })).toBeUndefined();
  });

  it("names a project's own site by its host", () => {
    expect(screenshotCredit({ page: "https://www.inkscape.org/gallery/" })).toEqual({
      place: "inkscape.org",
      url: "https://www.inkscape.org/gallery/",
      automatic: false,
    });
    expect(screenshotCredit({ page: "https://nwg-piotr.github.io/nwg-shell/" })?.place).toBe(
      "nwg-piotr.github.io",
    );
  });

  it("adds the project on a code host", () => {
    expect(screenshotCredit({ page: "https://github.com/Cimbali/pympress#readme" })?.place).toBe(
      "github.com/Cimbali/pympress",
    );
    expect(
      screenshotCredit({ page: "https://invent.kde.org/plasma/print-manager/-/blob/master/a.png" })
        ?.place,
    ).toBe("invent.kde.org/plasma/print-manager");
    expect(screenshotCredit({ page: "https://gitlab.gnome.org/GNOME/gimp" })?.place).toBe(
      "gitlab.gnome.org/GNOME/gimp",
    );
    expect(screenshotCredit({ page: "https://sourceforge.net/projects/demo/files/" })?.place).toBe(
      "sourceforge.net/projects/demo",
    );
    expect(screenshotCredit({ page: "https://github.com/" })?.place).toBe("github.com");
  });

  it("flags what an AI model found and nobody has checked", () => {
    expect(
      screenshotCredit({ page: "https://rybczak.net/ncmpcpp/screenshots/", automatic: true }),
    ).toEqual({
      place: "rybczak.net",
      url: "https://rybczak.net/ncmpcpp/screenshots/",
      automatic: true,
    });
  });

  it("drops a page that isn't a web link", () => {
    expect(screenshotCredit({ page: "javascript:alert(1)" })).toBeUndefined();
  });
});
