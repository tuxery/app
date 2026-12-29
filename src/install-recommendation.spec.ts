import { describe, expect, it } from "vitest";
import { recommendInstallOption } from "./install-recommendation";
import { findOsEntry } from "./os-catalog";

const os = (id: string) => {
  const entry = findOsEntry(id);
  if (!entry) throw new Error(`unknown OS ${id}`);
  return entry;
};

describe("recommendInstallOption", () => {
  it("recommends nothing without a selected system, or without any option", () => {
    expect(
      recommendInstallOption([{ group: "Flatpak", sources: ["flatpak-flathub"] }], undefined),
    ).toBeUndefined();
    expect(recommendInstallOption([], os("ubuntu"))).toBeUndefined();
  });

  it("prefers the system's own packages, and says they update with it", () => {
    expect(
      recommendInstallOption(
        [
          { group: "Flatpak", sources: ["flatpak-flathub"] },
          { group: "Ubuntu", sources: ["deb-ubuntu"] },
        ],
        os("ubuntu"),
      ),
    ).toEqual({
      group: "Ubuntu",
      badge: "Recommended for Ubuntu",
      reason: "It comes from Ubuntu itself and updates with the rest of your system.",
    });
  });

  it("names the system by its own label when it shares its group's name", () => {
    expect(
      recommendInstallOption(
        [{ group: "openSUSE", sources: ["rpm-opensuse"] }],
        os("opensuse-tumbleweed"),
      )?.reason,
    ).toBe("It comes from openSUSE Tumbleweed itself and updates with the rest of your system.");
    expect(
      recommendInstallOption([{ group: "Nixpkgs", sources: ["nix-nixpkgs"] }], os("nixos"))?.reason,
    ).toBe("It comes from NixOS itself and updates with the rest of your system.");
  });

  it("doesn't say a Guix package updates with the system: it has its own command", () => {
    expect(
      recommendInstallOption([{ group: "Guix", sources: ["guix"] }], os("guix-system")),
    ).toEqual({
      group: "Guix",
      badge: "Recommended for Guix System",
      reason: "It comes from Guix itself. Run guix upgrade to update it.",
    });
  });

  it("gives no reason for a package only SlackBuilds.org has, like the AUR's", () => {
    expect(
      recommendInstallOption([{ group: "Slackware", sources: ["slackbuilds"] }], os("slackware")),
    ).toEqual({ group: "Slackware", badge: "Recommended for Slackware" });
  });

  it("says which distribution the packages are made for on a system based on another", () => {
    expect(
      recommendInstallOption([{ group: "Ubuntu", sources: ["deb-ubuntu"] }], os("zorin")),
    ).toEqual({
      group: "Ubuntu",
      badge: "Recommended for Zorin OS",
      reason:
        "It's made for Ubuntu, which Zorin OS is based on, and updates with the rest of your system.",
    });
  });

  it("counts the packages of the distribution a system is built on as its own", () => {
    // Linux Mint's group only holds what Mint writes itself: the rest
    // comes straight from Ubuntu's repositories.
    expect(
      recommendInstallOption(
        [
          { group: "Flatpak", sources: ["flatpak-flathub"] },
          { group: "Ubuntu", sources: ["deb-ubuntu"] },
        ],
        os("linux-mint"),
      ),
    ).toEqual({
      group: "Ubuntu",
      badge: "Recommended for Linux Mint",
      reason:
        "It's made for Ubuntu, which Linux Mint is based on, and updates with the rest of your system.",
    });
    expect(
      recommendInstallOption([{ group: "Debian", sources: ["deb-debian"] }], os("mx-linux"))?.group,
    ).toBe("Debian");
  });

  it("follows a distribution that names a format as its way to install apps", () => {
    expect(
      recommendInstallOption(
        [
          { group: "Flatpak", sources: ["flatpak-flathub"] },
          { group: "Ubuntu", sources: ["deb-ubuntu"] },
        ],
        os("elementary"),
      ),
    ).toEqual({
      group: "Flatpak",
      badge: "Recommended for elementary OS",
      reason: "elementary OS installs its apps as Flatpaks.",
    });
  });

  it("never puts forward a format the distribution blocks: Snap on Linux Mint", () => {
    expect(
      recommendInstallOption(
        [
          { group: "Snap", sources: ["snap-snapcraft"] },
          { group: "AppImage", sources: ["appimage"] },
        ],
        os("linux-mint"),
      )?.group,
    ).toBe("AppImage");
  });

  it("gives no reason when the system's group only has community sources", () => {
    expect(
      recommendInstallOption([{ group: "Arch Linux", sources: ["pacman-aur"] }], os("arch")),
    ).toEqual({ group: "Arch Linux", badge: "Recommended for Arch Linux" });
    expect(
      recommendInstallOption(
        [{ group: "Arch Linux", sources: ["pacman-aur", "pacman-arch"] }],
        os("arch"),
      )?.reason,
    ).toBe("It comes from Arch Linux itself and updates with the rest of your system.");
  });

  it("falls back to Flatpak when the system doesn't have the app", () => {
    const groups = [
      { group: "Snap", sources: ["snap-snapcraft"] as const },
      { group: "Flatpak", sources: ["flatpak-flathub"] as const },
    ];
    expect(recommendInstallOption(groups, os("fedora"))).toEqual({
      group: "Flatpak",
      badge: "Recommended for Fedora",
      reason: "Fedora doesn't provide this app itself. Flatpak works on every distribution.",
    });
    // Fedora has another edition of it, or the visitor hid Fedora's packages.
    expect(recommendInstallOption(groups, os("fedora"), true)?.reason).toBe(
      "Flatpak works on every distribution.",
    );
  });

  it("recommends the first option the system uses when neither is there, without a reason", () => {
    expect(
      recommendInstallOption(
        [
          { group: "Debian", sources: ["deb-debian"] },
          { group: "Snap", sources: ["snap-snapcraft"] },
        ],
        os("fedora"),
      ),
    ).toEqual({ group: "Snap", badge: "Recommended for Fedora" });
  });

  it("puts Snap first on Ubuntu, before its own deb packages, and nowhere else", () => {
    const ubuntu = findOsEntry("ubuntu");
    const groups = [
      { group: "Flatpak", sources: ["flatpak-flathub" as const] },
      { group: "Snap", sources: ["snap-snapcraft" as const] },
      { group: "Ubuntu", sources: ["deb-ubuntu" as const] },
    ];
    expect(recommendInstallOption(groups, ubuntu)).toEqual({
      group: "Snap",
      badge: "Recommended for Ubuntu",
      reason: "Snap comes with Ubuntu: it's what its own app store installs first.",
    });
    // No Snap of it: Ubuntu's own package, before Flatpak.
    expect(
      recommendInstallOption(
        groups.filter((entry) => entry.group !== "Snap"),
        ubuntu,
      )?.group,
    ).toBe("Ubuntu");
    // The systems built on Ubuntu each choose otherwise.
    expect(recommendInstallOption(groups, findOsEntry("zorin"))?.group).toBe("Ubuntu");
    expect(recommendInstallOption(groups, findOsEntry("linux-mint"))?.group).toBe("Ubuntu");
    // Fedora comes with neither: Flatpak.
    expect(recommendInstallOption(groups.slice(0, 2), findOsEntry("fedora"))?.group).toBe(
      "Flatpak",
    );
  });

  it("keeps Snap for last where the system doesn't come with it", () => {
    const groups = [
      { group: "Snap", sources: ["snap-snapcraft" as const] },
      { group: "AppImage", sources: ["appimage" as const] },
    ];
    // Debian doesn't ship Snap: the AppImage first.
    expect(recommendInstallOption(groups, findOsEntry("debian"))?.group).toBe("AppImage");
    // Ubuntu does.
    expect(recommendInstallOption(groups, findOsEntry("ubuntu"))?.group).toBe("Snap");
    // Debian's own package before either.
    expect(
      recommendInstallOption(
        [...groups, { group: "Debian", sources: ["deb-debian"] }],
        findOsEntry("debian"),
      )?.group,
    ).toBe("Debian");
  });
});
