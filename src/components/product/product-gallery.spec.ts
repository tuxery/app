import { describe, expect, it } from "vitest";
import { galleryItems } from "./product-gallery";

describe("galleryItems", () => {
  it("puts the videos first, then the screenshots, each numbered among its kind", () => {
    expect(galleryItems(["a.png", "b.gif"], ["v.mp4"], false)).toEqual([
      { kind: "video", src: "v.mp4", no: 1, of: 1 },
      { kind: "image", src: "a.png", no: 1, of: 2 },
      { kind: "image", src: "b.gif", no: 2, of: 2 },
    ]);
  });

  it("keeps the first screenshot first when it sits in the page's header", () => {
    expect(galleryItems(["a.png", "b.png"], ["v.mp4"], true).map((item) => item.src)).toEqual([
      "a.png",
      "v.mp4",
      "b.png",
    ]);
  });

  it("is only videos, or nothing, for an app without screenshots", () => {
    expect(galleryItems([], ["v.mp4"], false).map((item) => item.kind)).toEqual(["video"]);
    expect(galleryItems([], [], false)).toEqual([]);
  });
});
