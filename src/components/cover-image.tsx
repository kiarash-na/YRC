"use client";

import { Image } from "@/components/media";
import { blurUrl } from "@/lib/media";

interface CoverImageProps {
  src: string;
  alt: string;
  sizes?: string;
  className?: string;
}

/**
 * Cover image with a placeholder: a blurred, low-quality
 * derivative as background placeholder, cleared once the full image loads.
 */
const CoverImage = ({ src, alt, sizes = "100vw", className }: CoverImageProps) => {
  return (
    <Image
      src={src}
      alt={alt}
      fill
      priority
      sizes={sizes}
      className={className}
      style={{
        backgroundImage: blurUrl(src) ? `url(${blurUrl(src)})` : undefined,
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}
      onLoad={(e) => {
        e.currentTarget.style.backgroundImage = "none";
      }}
    />
  );
};

export { CoverImage };
