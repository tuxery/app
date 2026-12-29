import type { PackageSourceId } from "~/catalog-types";

// Mirrors tuxery/catalog's docs/sources.md — kept in sync by hand, no
// cross-repo import (separate repos). One line per source: how Tuxery
// actually retrieves its listing.
export const METHODS: Record<PackageSourceId, string> = {
  "flatpak-flathub": "The AppStream feeds Flathub publishes for software centers, stable and beta.",
  "flatpak-appcenter": "elementary's Flatpak repository, in the same AppStream format as Flathub.",
  "snap-snapcraft":
    "Snapcraft's search API, read page by page. Each snap's list of releases is asked for when it changes, or at least every four weeks.",
  appimage: "appimage.github.io's community feed, checked against GitHub Releases.",
  "appimage-manual":
    "A small list we keep by hand, for apps with no GitHub repository and no other source.",
  appimagehub:
    "AppImageHub's OCS API, read once a week with opendesktop.org's permission. Not redistributed (see Open data). Every app links to its AppImageHub page.",
  "pacman-aur": "The file the Arch User Repository publishes with every package's details.",
  "pacman-arch": "Arch's official repositories: core, extra and multilib.",
  "deb-debian": "Debian stable's Packages index.",
  "deb-ubuntu": "The current Ubuntu release's Packages index.",
  "deb-mint": "Linux Mint's package index, limited to Mint's own software.",
  "deb-popos": "Pop!_OS's package index, limited to System76's own software.",
  "deb-deepin": "Deepin's package index, limited to Deepin's own software.",
  "deb-mxlinux": "MX Linux's package index, limited to the MX tools.",
  "rpm-fedora": "The current Fedora release's package lists: Everything and updates.",
  "rpm-opensuse": "The package lists of openSUSE Tumbleweed and Leap 16.0: oss and non-oss.",
  "rpm-rpmfusion": "RPM Fusion's free and nonfree package lists, add-on repositories for Fedora.",
  "nix-nixpkgs": "The Nixpkgs package set: nixos-unstable and the latest stable release.",
  "apk-alpine": "Alpine's package index (APKINDEX), latest stable release.",
  "xbps-void": "Void's package index.",
  slackware: "Slackware's package trees: -current and the 15.0 release.",
  slackbuilds:
    "The project's GitHub mirror, read once a week: each build script's name, version, homepage and one-line description.",
  "eopkg-solus": "Solus's eopkg repository.",
  "ebuild-gentoo": "The Gentoo Portage tree.",
  guix: "The package list Guix publishes in one file, read once a week.",
  gog: "Not read any more: GOG's User Agreement forbids collecting its data (see Open data).",
  lutris: "Lutris's installer API, limited to native Linux installers.",
  "github-releases": 'GitHub repositories tagged "linux-app" that publish a tagged release.',
  "brew-homebrew":
    "Homebrew's documented JSON API, read once a week: every formula and cask in one file each, keeping those that install on Linux.",
  "vendor-repos":
    "A list we keep by hand of publishers' own apt repositories (Brave, Chrome, VS Code, Firefox, Steam, Slack, ...), each read from the publisher's Packages index.",
};
