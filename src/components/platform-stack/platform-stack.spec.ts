import { describe, expect, it } from "vitest";
import { recommendedGroup } from "./platform-stack";

describe("recommendedGroup", () => {
  const ubuntu = new Set(["Ubuntu", "Flatpak", "Snap"]);
  it("prefers the selected OS's own packages", () => {
    expect(recommendedGroup(["Flatpak", "Snap", "Ubuntu"], ["Ubuntu"], ubuntu)).toBe("Ubuntu");
  });
  it("takes the packages of the distribution the OS is built on before any other format", () => {
    const mint = new Set(["Linux Mint", "Ubuntu", "Flatpak", "Snap"]);
    expect(recommendedGroup(["Flatpak", "Ubuntu"], ["Linux Mint", "Ubuntu"], mint)).toBe("Ubuntu");
    expect(
      recommendedGroup(["Flatpak", "Ubuntu", "Linux Mint"], ["Linux Mint", "Ubuntu"], mint),
    ).toBe("Linux Mint");
  });
  it("falls back to Flatpak, which works everywhere", () => {
    expect(recommendedGroup(["Snap", "Flatpak", "Fedora"], ["Ubuntu"], ubuntu)).toBe("Flatpak");
    expect(recommendedGroup(["Snap", "Flatpak"], [], undefined)).toBe("Flatpak");
  });
  it("then to a group the OS uses, then to the first one", () => {
    expect(recommendedGroup(["Fedora", "Snap"], ["Ubuntu"], ubuntu)).toBe("Snap");
    expect(recommendedGroup(["Fedora", "Debian"], [], undefined)).toBe("Fedora");
    expect(recommendedGroup([], [], undefined)).toBeUndefined();
  });
});
