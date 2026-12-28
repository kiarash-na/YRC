"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { YRC_STRAVA_CLUB_URL } from "@/lib/strava";
import { cn } from "@/lib/utils";
import { WHATSAPP_COMMUNITY_URL } from "@/lib/whatsapp";

import { Image } from "@/components/imagekit";
import { JOIN_YRC_HREF } from "@/components/join-yrc-button";
import { Button } from "@/components/ui/button";

interface MenuItem {
  label: string;
  href: string;
}

const menuItems: MenuItem[] = [
  { label: "Home", href: "/" },
  { label: "Events", href: "/events" },
  { label: "Community", href: "/community" },
  { label: "About", href: "/about" },
  { label: "Journal", href: "/journal" },
];

const socialLinks = [
  { label: "Instagram", href: "https://instagram.com/yrc_munich/" },
  { label: "Strava", href: YRC_STRAVA_CLUB_URL },
  { label: "WhatsApp", href: WHATSAPP_COMMUNITY_URL },
];

interface NavbarProps {
  className?: string;
}

/** Full-screen overlay menu. Animations are pure CSS (see globals.css). */
const Navbar = ({ className }: NavbarProps) => {
  const [isOpen, setIsOpen] = useState(false);
  // Vercel prerenders the home page as "/index", so the server HTML would
  // otherwise miss the over-hero styles (and React keeps server attributes
  // on hydration, so the client can't correct it).
  const rawPathname = usePathname();
  const pathname = rawPathname === "/index" ? "/" : rawPathname;

  const toggleMenu = () => setIsOpen(!isOpen);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  // Home: the bar floats transparently over the full-bleed hero video, in
  // the dark token set (white logo, light Join button). While the menu is
  // open it reverts so it reads on the light overlay.
  const overHero = pathname === "/" && !isOpen;

  return (
    <section
      className={cn(
        pathname === "/"
          ? "absolute inset-x-0 top-0 z-30 bg-transparent"
          : "bg-background",
        className,
      )}
    >
      <div
        className={cn(
          "container flex items-center justify-between py-6",
          overHero && "dark text-foreground",
        )}
      >
        <div className="z-50">
          <Link
            href="/"
            aria-label="Yas Rise Community — Home"
            className="flex items-center gap-2"
            onClick={() => setIsOpen(false)}
          >
            <Image
              src="/YRC/Brand/Logo/logo-black.png"
              alt="YRC — Yas Rise Community"
              width={1080}
              height={1080}
              priority
              className={cn(
                "h-9 w-auto transition-[filter] duration-300",
                overHero && "invert",
              )}
            />
          </Link>
        </div>

        <div className="z-50 flex items-center gap-6">
          {/* Never set prefetch={false} here. The prefetch asks /login, where the
              proxy prolongs the sign-in; public pages come from the cache and
              can't. Without it, members who only read are signed out one day. */}
          <Button
            size="lg"
            className="tracking-wider uppercase"
            render={<Link href={JOIN_YRC_HREF} />}
            nativeButton={false}
          >
            Join YRC
          </Button>
          <button
            onClick={toggleMenu}
            aria-expanded={isOpen}
            aria-label={isOpen ? "Close menu" : "Open menu"}
            // 44px tap target without changing the visual size.
            className="-mx-2 inline-flex min-h-11 items-center px-2 text-body-small font-medium tracking-wider text-foreground uppercase transition-colors hover:text-muted-foreground"
          >
            <span key={isOpen ? "close" : "menu"} className="yrc-menu-label-in inline-block">
              {isOpen ? "Close" : "Menu"}
            </span>
          </button>
        </div>
      </div>

      {/* overlay stays mounted so opacity can transition both ways */}
      <div
        aria-hidden={!isOpen}
        className={cn(
          "fixed inset-0 z-40 overflow-hidden bg-background transition-opacity duration-300",
          isOpen ? "opacity-100" : "pointer-events-none invisible opacity-0",
        )}
      >
        <nav
          aria-label="Primary"
          className="flex h-full flex-col items-center justify-center px-6"
        >
          <div className="mb-16 text-center">
            {menuItems.map((item, index) => (
              <div
                key={item.label}
                className={cn("mb-5", isOpen && "yrc-menu-item-in")}
                style={isOpen ? { animationDelay: `${0.2 + index * 0.1}s` } : undefined}
              >
                <Link
                  href={item.href}
                  onClick={() => setIsOpen(false)}
                  aria-current={isActive(item.href) ? "page" : undefined}
                  className="group relative inline-block"
                >
                  <span
                    className={cn(
                      "relative z-10 text-h2 font-bold uppercase transition-all duration-300 md:text-display group-hover:opacity-80 group-hover:blur-[6px]",
                      isActive(item.href)
                        ? "text-foreground"
                        : "text-muted-foreground",
                    )}
                  >
                    {item.label}
                  </span>
                  <span className="absolute bottom-0 left-0 h-1 w-0 bg-yrc-accent transition-[width] duration-300 group-hover:w-full" />
                </Link>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-8 sm:flex-row sm:gap-12">
            {socialLinks.map((link, index) => (
              <a
                key={link.label}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  "group flex items-center gap-2 text-caption font-medium text-muted-foreground transition-all duration-300 hover:translate-x-1 hover:text-foreground",
                  isOpen && "yrc-menu-item-in",
                )}
                style={isOpen ? { animationDelay: `${0.8 + index * 0.1}s` } : undefined}
              >
                <span>{link.label}</span>
              </a>
            ))}
          </div>
        </nav>
      </div>
    </section>
  );
};

export { Navbar };
