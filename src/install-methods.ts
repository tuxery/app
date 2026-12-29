import type { PackageSourceId, SourcedPackage } from "~/catalog-types";
import { httpUrl } from "~/safe-url";

/**
 * A best-effort URI-scheme deep link that may trigger a local install
 * directly — real, verified schemes, but none of them reliably detectable
 * from a web page, so every one of these is a "try it" affordance, never
 * the only option (see `InstallMethod.command`/`websiteLink` for the
 * always-correct fallbacks alongside it).
 * - `appstream:<component-id>` — freedesktop.org's AppStream spec,
 *   handled by both GNOME Software and KDE Discover. Only meaningful
 *   where `pkg.appId` really is an AppStream component id (Flatpak) —
 *   native distro packages' `appId` is just the bare package name, which
 *   doesn't resolve, so this is Flatpak-only.
 * - `apt:<name>` — Debian/Ubuntu's own apturl convention, opens
 *   GNOME Software's package page. Verified real but genuinely narrow:
 *   Debian/Ubuntu + GNOME-Software specifically, nothing else — not
 *   extended to Debian-derivatives (Mint/Pop!_OS/Deepin/MX Linux) since
 *   none of them ship GNOME Software by default and apturl support on
 *   them isn't verified. No equivalent found for any other distro
 *   (Fedora/Arch/openSUSE/Alpine/...) despite checking — PackageKit's
 *   own URI-handler model that would have covered this is in
 *   maintenance mode, superseded by AppStream, which native distro
 *   packages here can't use either (see above).
 * - `snap:<name>` — real, still used by Snapcraft's own store today,
 *   but framed very differently: canonical/snapcraft.io's own install
 *   button (`static/js/public/snap-details/openDesktop.ts`) doesn't use
 *   a plain link at all — no reliable way to detect an unregistered
 *   handler, so a bare `<a href="snap://...">` click either works
 *   silently or fails silently with no visible feedback either way.
 *   They open it in a hidden iframe instead and use a blur/
 *   visibilitychange listener with a ~1.5s timeout to infer success
 *   (the OS switching away to launch the handler blurs the page) —
 *   `needsIframeDetection` marks this one entry as needing that same
 *   technique, ported in `SourceInstallUnit`, rather than a plain link.
 */
export interface DeepLink {
  url: (pkg: SourcedPackage) => string | undefined;
  needsIframeDetection?: boolean;
}

/**
 * How to actually install from one source, per the "drawer should be
 * prettier and clearer, not just a button per source" ask. `kind` mostly
 * just picks the *primary* framing (a "link" source's own page can hand
 * off to install on its own; a "command" source can't) — `deepLink`,
 * `command`, and `websiteLink` are independent and any combination may
 * be present, rendered in that fixed order: one-time `setup` first, then
 * `deepLink` (if real for this source), then `command` (the always-
 * correct fallback for "command"-kind sources, or an additional option
 * for "link"-kind ones where a real CLI equivalent exists, e.g.
 * `flatpak install`), then `websiteLink` last as the final fallback if
 * everything above needs a human to finish it by hand.
 *
 * `setup`, when present, is a one-time step needed before the source is
 * usable at all (adding a Flatpak remote, installing an AUR helper,
 * installing snapd, getting an AppImage desktop-integration tool) —
 * distinct from installing this one app. Paired with `settings.ts`'s
 * per-leaf `activated` flag: once a user confirms they've done it, the
 * drawer stops showing it for every app. Two shapes, same idea as
 * `InstallMethod.kind` itself: a `"command"` step is a single copy-paste
 * shell command; a `"link"` step hands off to an upstream page instead —
 * real bug, found live: snapd's install step used to hardcode
 * `sudo apt install snapd`, which is wrong on every distro that isn't
 * Debian/Ubuntu (Fedora/Arch/openSUSE/... all need a different command)
 * — Snapcraft's own install docs already cover every distro correctly,
 * so linking there is more honest than picking one distro's command and
 * calling it universal.
 */
export interface InstallMethod {
  kind: "link" | "command";
  deepLink?: DeepLink;
  command?: (pkg: SourcedPackage) => string;
  /**
   * The store/package page to hand off to when nothing above is available
   * or worked — deliberately *not* `pkg.homepage` (the developer's own
   * site): "where do I get this" and "who made this" are different
   * questions, and a generic homepage link mislabeled as a store page
   * read as clutter (real feedback, found live). Only set where a real
   * store/package page was verified (see each entry's own comment for
   * what was checked); no button at all otherwise — see
   * `installWebsiteLink`. `label` names the source for the button text
   * ("View on {label}").
   */
  websiteLink?: (pkg: SourcedPackage) => { url: string; label: string } | undefined;
  setup?:
    | { kind: "command"; command: string; note: string }
    | { kind: "link"; url: string; note: string };
  /**
   * A credit the source requires next to its download link, shown as is
   * ("Source: AppImageHub": opendesktop.org's condition for using its data,
   * see tuxery/catalog's docs/sources.md).
   */
  attribution?: string;
}

const FLATHUB_SETUP = {
  kind: "command" as const,
  command:
    "flatpak remote-add --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo",
  note: "Flatpak has to know where Flathub is. Paste this in a terminal, once.",
};

const APPIMAGE_SETUP = {
  kind: "link" as const,
  url: "https://flathub.org/apps/it.mijorus.gearlever",
  note: "Most distributions need a small helper to add AppImages to your app menu and keep them updated. We suggest Gear Lever (a Flatpak, so it works on any distribution). Skip this if your system already handles AppImages.",
};

const SBOTOOLS_SETUP = {
  kind: "link" as const,
  url: "https://slackbuilds.org/repository/15.0/system/sbotools/",
  note: "SlackBuilds.org gives recipes, not ready-made packages. sbotools builds and installs them for you: install it first, then run sudo sbocheck once to fetch the recipes.",
};

export const INSTALL_METHODS: Record<PackageSourceId, InstallMethod> = {
  "flatpak-flathub": {
    kind: "link",
    deepLink: { url: (pkg) => (pkg.appId ? `appstream://${pkg.appId}` : undefined) },
    command: (pkg) => `flatpak install flathub ${pkg.appId}`,
    // The store page, not `pkg.homepage` (the developer's own site) — verified
    // live: the bare, locale-less URL 200s and redirects to the visitor's own
    // language (/en/, /fr/, ...) automatically, so no locale is hardcoded here.
    websiteLink: (pkg) =>
      pkg.appId ? { url: `https://flathub.org/apps/${pkg.appId}`, label: "Flathub" } : undefined,
    setup: FLATHUB_SETUP,
  },
  "flatpak-appcenter": {
    kind: "link",
    deepLink: { url: (pkg) => (pkg.appId ? `appstream://${pkg.appId}` : undefined) },
    command: (pkg) => `flatpak install appcenter ${pkg.appId}`,
    // No websiteLink: elementary's own documented sharing-URL format
    // (appcenter.elementary.io/<app-id>, from their "New AppCenter Sharing
    // URLs" blog post) 404s live today — checked, not stale docs — so
    // there's no verified store-page URL to construct here, and no
    // "View on ..." button shows for this source at all.
    setup: {
      kind: "command",
      command:
        "flatpak remote-add --if-not-exists appcenter https://flatpak.elementary.io/repo.flatpakrepo",
      note: "Flatpak has to know where elementary's AppCenter is. Paste this in a terminal, once.",
    },
  },
  "snap-snapcraft": {
    kind: "command",
    deepLink: {
      url: (pkg) => (pkg.appId ? `snap://${pkg.appId}` : undefined),
      needsIframeDetection: true,
    },
    command: (pkg) => `sudo snap install ${pkg.name}`,
    websiteLink: (pkg) =>
      pkg.appId ? { url: `https://snapcraft.io/${pkg.appId}`, label: "Snapcraft" } : undefined,
    setup: {
      kind: "link",
      url: "https://snapcraft.io/docs/installing-snapd",
      note: "Snap (snapd) has to be installed, if it isn't already. How to do it depends on your distribution: Snapcraft's guide covers them all.",
    },
  },
  appimage: { kind: "link", setup: APPIMAGE_SETUP },
  "appimage-manual": { kind: "link", setup: APPIMAGE_SETUP },
  // The package's homepage is its AppImageHub page: where opendesktop.org
  // asks every app using their data to send people to download it.
  appimagehub: { kind: "link", setup: APPIMAGE_SETUP, attribution: "Source: AppImageHub" },
  "pacman-aur": {
    kind: "command",
    command: (pkg) => `yay -S ${pkg.name}`,
    websiteLink: (pkg) => ({ url: `https://aur.archlinux.org/packages/${pkg.name}`, label: "AUR" }),
    setup: {
      kind: "command",
      command:
        "# install an AUR helper first, for example yay: https://github.com/Jguer/yay#installation",
      note: "Installing from the AUR takes a helper such as yay or paru. pacman can't do it alone.",
    },
  },
  "pacman-arch": {
    kind: "command",
    command: (pkg) => `sudo pacman -S ${pkg.name}`,
    // A search results page, not a direct package page — archlinux.org's
    // own package URLs need the repo (core/extra/multilib) and arch, which
    // this connector doesn't capture per-package. Still a real, verified,
    // always-correct link, just one click less direct.
    websiteLink: (pkg) => ({
      url: `https://archlinux.org/packages/?q=${pkg.name}`,
      label: "Arch Linux",
    }),
  },
  "deb-debian": {
    kind: "command",
    deepLink: { url: (pkg) => `apt:${pkg.name}` },
    command: (pkg) => `sudo apt install ${pkg.name}`,
    websiteLink: (pkg) => ({
      url: `https://packages.debian.org/${pkg.name}`,
      label: "Debian",
    }),
  },
  "deb-ubuntu": {
    kind: "command",
    deepLink: { url: (pkg) => `apt:${pkg.name}` },
    command: (pkg) => `sudo apt install ${pkg.name}`,
    websiteLink: (pkg) => ({
      url: `https://packages.ubuntu.com/${pkg.name}`,
      label: "Ubuntu",
    }),
  },
  "deb-mint": { kind: "command", command: (pkg) => `sudo apt install ${pkg.name}` },
  "deb-popos": { kind: "command", command: (pkg) => `sudo apt install ${pkg.name}` },
  "deb-deepin": { kind: "command", command: (pkg) => `sudo apt install ${pkg.name}` },
  "deb-mxlinux": { kind: "command", command: (pkg) => `sudo apt install ${pkg.name}` },
  "rpm-fedora": {
    kind: "command",
    command: (pkg) => `sudo dnf install ${pkg.name}`,
    websiteLink: (pkg) => ({
      url: `https://packages.fedoraproject.org/pkgs/${pkg.name}`,
      label: "Fedora",
    }),
  },
  "rpm-opensuse": { kind: "command", command: (pkg) => `sudo zypper install ${pkg.name}` },
  "rpm-rpmfusion": {
    kind: "command",
    command: (pkg) => `sudo dnf install ${pkg.name}`,
    setup: {
      kind: "command",
      command:
        "sudo dnf install https://download1.rpmfusion.org/free/fedora/rpmfusion-free-release-$(rpm -E %fedora).noarch.rpm https://download1.rpmfusion.org/nonfree/fedora/rpmfusion-nonfree-release-$(rpm -E %fedora).noarch.rpm",
      note: "RPM Fusion is an extra software source that Fedora doesn't turn on by default. Paste this in a terminal, once.",
    },
  },
  "apk-alpine": { kind: "command", command: (pkg) => `sudo apk add ${pkg.name}` },
  "xbps-void": { kind: "command", command: (pkg) => `sudo xbps-install -S ${pkg.name}` },
  slackware: { kind: "command", command: (pkg) => `sudo slackpkg install ${pkg.name}` },
  // sbotools, itself a SlackBuild: `sboinstall` also builds what the app
  // depends on, which sbopkg doesn't.
  slackbuilds: {
    kind: "command",
    command: (pkg) => `sudo sboinstall ${pkg.name}`,
    // A search page: the package's own needs its category, which the
    // catalog doesn't publish.
    websiteLink: (pkg) => ({
      url: `https://slackbuilds.org/result/?search=${encodeURIComponent(pkg.name)}&sv=15.0`,
      label: "SlackBuilds.org",
    }),
    setup: SBOTOOLS_SETUP,
  },
  "eopkg-solus": { kind: "command", command: (pkg) => `sudo eopkg install ${pkg.name}` },
  "ebuild-gentoo": { kind: "command", command: (pkg) => `sudo emerge ${pkg.name}` },
  // The attribute path (`firefox-esr`), not the pname (`firefox`) several
  // attributes share: `nixpkgs#firefox` would install the wrong build.
  "nix-nixpkgs": {
    kind: "command",
    command: (pkg) => `nix profile install nixpkgs#${pkg.appId ?? pkg.name}`,
  },
  guix: {
    kind: "command",
    command: (pkg) => `guix install ${pkg.name}`,
    websiteLink: (pkg) => ({
      url: `https://packages.guix.gnu.org/packages/${encodeURIComponent(pkg.name)}/`,
      label: "Guix",
    }),
  },
  gog: { kind: "link" },
  lutris: { kind: "link" },
  "github-releases": { kind: "link" },
  // A cask's `appId` is `cask/<token>`: its `name` is the display name
  // ("Heroic Games Launcher"), not what `brew install --cask` takes.
  "brew-homebrew": {
    kind: "command",
    command: (pkg) =>
      pkg.appId?.startsWith("cask/")
        ? `brew install --cask ${pkg.appId.slice("cask/".length)}`
        : `brew install ${pkg.name}`,
    websiteLink: (pkg) =>
      pkg.appId?.startsWith("cask/")
        ? {
            url: `https://formulae.brew.sh/cask/${pkg.appId.slice("cask/".length)}`,
            label: "Homebrew",
          }
        : { url: `https://formulae.brew.sh/formula/${pkg.name}`, label: "Homebrew" },
    setup: {
      kind: "command",
      command:
        '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"',
      note: "Homebrew doesn't come with any distribution, so it has to be installed first. It goes in /home/linuxbrew and needs build tools and curl. Details: docs.brew.sh/Homebrew-on-Linux.",
    },
  },
  // The vendor's own install page, not an `apt install` line: the package
  // lives in the vendor's apt repo, which has to be added first and each
  // vendor documents that step differently. `homepage` is that page.
  "vendor-repos": {
    kind: "link",
    websiteLink: (pkg) => {
      const url = httpUrl(pkg.homepage);
      return url ? { url, label: "the publisher's website" } : undefined;
    },
  },
};

export function installCommand(pkg: SourcedPackage): string | undefined {
  return INSTALL_METHODS[pkg.source]?.command?.(pkg);
}

export function installDeepLink(pkg: SourcedPackage): string | undefined {
  return INSTALL_METHODS[pkg.source]?.deepLink?.url(pkg);
}

/**
 * Deliberately *not* falling back to `pkg.homepage`/the app's own homepage
 * when a source has no verified store-page override — real feedback,
 * found live: a generic "Website" button pointing at the developer's own
 * site (Void, openSUSE, Solus, ...) read as clutter, not a real install
 * option. No button at all beats a fake one.
 */
export function installWebsiteLink(
  pkg: SourcedPackage,
): { url: string; label: string } | undefined {
  return INSTALL_METHODS[pkg.source]?.websiteLink?.(pkg);
}

/**
 * The credit an app's page owes on sight, for a source that requires one:
 * its data can fill the page's name and description, so the credit can't wait
 * behind the install panel. The link goes to the package's own page there.
 */
export function pageAttribution(
  packages: readonly SourcedPackage[],
): { text: string; url: string } | undefined {
  for (const pkg of packages) {
    const text = INSTALL_METHODS[pkg.source]?.attribution;
    const url = httpUrl(pkg.homepage);
    if (text && url) return { text, url };
  }
  return undefined;
}
