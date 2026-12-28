import { describe, expect, it } from "vitest";

import { imageAttributes } from "@/lib/imagekit-image";

const ENDPOINT = "https://ik.imagekit.io/yrc";
const widths = (srcSet = "") => [...srcSet.matchAll(/ (\d+)w(?:,|$)/g)].map((match) => Number(match[1]));

/** The expected addresses are the ones the site served with next/image. */
describe("imageAttributes", () => {
  it("offers next/image's widths for a full-width photo and never width 0", () => {
    const image = imageAttributes({ src: "/YRC/a.jpg", sizes: "100vw" }, ENDPOINT)!;
    expect(widths(image.srcSet)).toEqual([640, 750, 828, 1080, 1200, 1920, 2048, 3840]);
    expect(image.src).toBe(`${ENDPOINT}/YRC/a.jpg?tr=w-3840,c-at_max`);
    expect(image.srcSet).not.toContain("w-0");
  });

  it("starts at the smallest share of the screen", () => {
    const image = imageAttributes({ src: "/a.jpg", sizes: "(min-width: 768px) 33vw, 100vw" }, ENDPOINT)!;
    expect(widths(image.srcSet)).toEqual([256, 384, 640, 750, 828, 1080, 1200, 1920, 2048, 3840]);
  });

  it("offers every width for a fixed size, from 32 on", () => {
    expect(widths(imageAttributes({ src: "/a.jpg", sizes: "64px" }, ENDPOINT)!.srcSet)[0]).toBe(32);
  });

  it("uses 1x and 2x for a photo with a width and no sizes", () => {
    expect(imageAttributes({ src: "/logo.png", width: 1080 }, ENDPOINT)!.srcSet).toBe(
      `${ENDPOINT}/logo.png?tr=w-1080,c-at_max 1x, ${ENDPOINT}/logo.png?tr=w-3840,c-at_max 2x`,
    );
  });

  it("keeps the order of version, own transformation and width", () => {
    const image = imageAttributes(
      {
        src: "/a (1).jpg",
        sizes: "100vw",
        transformation: [{ aspectRatio: "4-5", crop: "maintain_ratio", focus: "auto" }],
        queryParameters: { updatedAt: "17" },
      },
      ENDPOINT,
    )!;
    expect(image.src).toBe(`${ENDPOINT}/a%20(1).jpg?updatedAt=17&tr=ar-4-5,c-maintain_ratio,fo-auto:w-3840,c-at_max`);
  });

  it("gives nothing without an endpoint", () => {
    expect(imageAttributes({ src: "/a.jpg" }, "")).toBeNull();
  });
});
