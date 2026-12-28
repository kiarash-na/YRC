import type { Metadata } from "next";
import localFont from "next/font/local";
import ImageKitProviderWrapper from "@/components/imagekit-provider";
import { IMAGEKIT_URL_ENDPOINT } from "@/lib/imagekit";
import { WATCH_FILES } from "@/lib/missing-files";
import { IS_PRODUCTION_SITE, SITE_URL } from "@/lib/site";
import "./globals.css";

// Our own files (Latin subset, src/assets/fonts), so neither the build nor a
// visitor contacts Google. The two fallbacks are declared in globals.css: the
// Latin-extended letters (ş, ğ, ł …) and Arial with Poppins' measurements,
// which keeps the layout still while the font loads.
const poppins = localFont({
  src: [
    { path: "../assets/fonts/poppins-latin-400.woff2", weight: "400", style: "normal" },
    { path: "../assets/fonts/poppins-latin-500.woff2", weight: "500", style: "normal" },
    { path: "../assets/fonts/poppins-latin-600.woff2", weight: "600", style: "normal" },
    { path: "../assets/fonts/poppins-latin-700.woff2", weight: "700", style: "normal" },
  ],
  fallback: ["Poppins Latin Ext", "Poppins Fallback"],
  variable: "--font-poppins",
  display: "swap",
});

const DESCRIPTION =
  "Yas Rise Community — weekly runs, training, outdoor adventures and good people. Run together. Grow together.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "YRC — Yas Rise Community",
  description: DESCRIPTION,
  // Default share card (pages with their own image override it).
  openGraph: {
    siteName: "Yas Rise Community",
    type: "website",
    title: "YRC — Yas Rise Community",
    description: DESCRIPTION,
    images: IMAGEKIT_URL_ENDPOINT
      ? [
          {
            url: `${IMAGEKIT_URL_ENDPOINT}/YRC/Community/photo_5877443723178741686_w.jpg?tr=w-1200,h-630,c-maintain_ratio,fo-auto`,
            width: 1200,
            height: 630,
            alt: "YRC runners on a group run",
          },
        ]
      : undefined,
  },
  twitter: { card: "summary_large_image" },
  robots: IS_PRODUCTION_SITE ? undefined : { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${poppins.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <script dangerouslySetInnerHTML={{ __html: WATCH_FILES }} />
        <ImageKitProviderWrapper>{children}</ImageKitProviderWrapper>
      </body>
    </html>
  );
}
