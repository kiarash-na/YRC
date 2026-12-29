"use client";

import { useRef, type ComponentProps, type CSSProperties, type SyntheticEvent } from "react";
import { preload } from "react-dom";

import { imageAttributes, videoUrl, type Crop } from "@/lib/media";

interface ImageProps extends Omit<ComponentProps<"img">, "src" | "srcSet" | "alt" | "width" | "height" | "ref"> {
  /** Path in our media library, e.g. /YRC/Home/photo.jpg (or a full address). */
  src: string;
  alt: string;
  width?: number;
  height?: number;
  /** Fills the parent, which needs a size and `relative`. */
  fill?: boolean;
  /** Above the fold: preloaded and never lazy. */
  priority?: boolean;
  /** Cut to this shape around the most interesting part. */
  crop?: Crop;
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

/** A photo of ours in the widths the browser can choose from. */
export function Image({
  src,
  alt,
  width,
  height,
  fill = false,
  priority = false,
  sizes,
  crop,
  loading,
  style,
  onLoad,
  ...rest
}: ImageProps) {
  const handled = useRef<string | null>(null);
  const image = imageAttributes({ src, width: fill ? undefined : width, sizes, crop });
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
    // The Worker has made the sizes; there is nothing left to optimise.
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

/** A clip of ours. `poster` is a finished address (`pictureUrl`). */
export function Video({ src, ...rest }: Omit<ComponentProps<"video">, "src"> & { src: string }) {
  return <video {...rest} src={videoUrl(src) || undefined} />;
}
