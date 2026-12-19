import localFont from "next/font/local";

/**
 * Mansalva, the brand's hand-marker face (src/assets/fonts, SIL OFL), for
 * the admin pages that show the brand: /admin/brand and the Studio. Served
 * from our own domain by next/font; the public site doesn't load it.
 */
export const mansalva = localFont({
  src: "../assets/fonts/Mansalva.woff",
  weight: "400",
  display: "swap",
  variable: "--font-marker",
});
