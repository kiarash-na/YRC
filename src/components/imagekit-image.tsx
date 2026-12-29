"use client";

import { useRef, type ComponentProps, type CSSProperties, type SyntheticEvent } from "react";
import { preload } from "react-dom";
import type { Transformation } from "@imagekit/javascript";

import { imageAttributes } from "@/lib/imagekit-image";

interface ImageProps extends Omit<ComponentProps<"img">, "src" | "srcSet" | "alt" | "width" | "height" | "ref"> {
  /** Path in our ImageKit library (or a full address). */
  src: string;
  alt: string;
  width?: number;
  height?: number;
  /** Fills the parent, which needs a size and `relative`. */
  fill?: boolean;
  /** Above the fold: preloaded and never lazy. */
  priority?: boolean;
  transformation?: Transformation[];
  queryParameters?: Record<string, string | number>;
}

const FILL: CSSProperties = {
  position: "absolute",
  height: "100%",
  width: "100%",
  left: 0,
  top: 0,
  right: 0,
  bottom: 0,
};

/**
 * An ImageKit photo in the widths the browser can choose from. Takes the props
 * of ImageKit's own component and writes the same <img>: that one relies on
 * parts of next/image which our framework doesn't have.
 */
export function Image({
  src,
  alt,
  width,
  height,
  fill = false,
  priority = false,
  sizes,
  transformation,
  queryParameters,
  loading,
  style,
  onLoad,
  ...rest
}: ImageProps) {
  const handled = useRef<string | null>(null);
  const image = imageAttributes({ src, width: fill ? undefined : width, sizes, transformation, queryParameters });
  if (!image) return null;

  if (priority) {
    preload(image.src, {
      as: "image",
      imageSrcSet: image.srcSet,
      imageSizes: sizes,
      crossOrigin: rest.crossOrigin === "" ? "anonymous" : rest.crossOrigin,
      referrerPolicy: rest.referrerPolicy,
    });
  }

  /** Once per picture, also for one that was there before React was. */
  const loaded = (event: SyntheticEvent<HTMLImageElement>) => {
    if (handled.current === image.src) return;
    handled.current = image.src;
    onLoad?.(event);
  };

  return (
    // The addresses are ImageKit's; there is nothing left to optimise.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...rest}
      ref={(node) => {
        if (onLoad && node?.complete && node.naturalWidth > 0) {
          loaded({ currentTarget: node, target: node } as unknown as SyntheticEvent<HTMLImageElement>);
        }
      }}
      alt={alt}
      loading={priority ? loading : (loading ?? "lazy")}
      width={fill ? undefined : width}
      height={fill ? undefined : height}
      decoding="async"
      style={{ ...(fill ? FILL : {}), color: "transparent", ...style }}
      onLoad={onLoad ? loaded : undefined}
      // `sizes` before `srcSet` before `src`: Safari starts loading at `src`.
      sizes={sizes}
      srcSet={image.srcSet}
      src={image.src}
    />
  );
}
