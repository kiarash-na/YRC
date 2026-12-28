import { getResponsiveImageAttributes, type Transformation } from "@imagekit/javascript";

/** Next's own list of small widths (ImageKit's default adds 16). */
const IMAGE_WIDTHS = [32, 48, 64, 96, 128, 256, 384];

export interface ImageSource {
  src: string;
  /** Rendered width. Left out when the image fills its parent. */
  width?: number;
  sizes?: string;
  transformation?: Transformation[];
  queryParameters?: Record<string, string | number>;
}

/**
 * `src` and `srcSet` of an ImageKit photo: the same widths next/image offers.
 * null while no endpoint is configured.
 */
export function imageAttributes(
  { src, width, sizes, transformation, queryParameters }: ImageSource,
  urlEndpoint = process.env.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT ?? "",
): { src: string; srcSet?: string } | null {
  if (!urlEndpoint) return null;
  const image = getResponsiveImageAttributes({
    src,
    urlEndpoint,
    width,
    sizes,
    transformation,
    queryParameters,
    imageBreakpoints: IMAGE_WIDTHS,
  });
  return { src: image.src, srcSet: image.srcSet };
}
