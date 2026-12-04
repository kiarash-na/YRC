import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

import { JOIN_YRC_HREF, JoinYrcButton } from "@/components/join-yrc-button";
import { LEGAL_LINKS } from "@/components/legal-sections";
import { Button } from "@/components/ui/button";
import { YRC_STRAVA_CLUB_URL } from "@/lib/strava";
import { WHATSAPP_COMMUNITY_URL } from "@/lib/whatsapp";

interface NavItem {
  name: string;
  href: string;
}

interface SocialItem {
  name: string;
  href: string;
}

interface FooterProps {
  heading?: string;
  description?: string;
  ctaText?: string;
  navigation?: NavItem[];
  social?: SocialItem[];
  legal?: NavItem[];
  brandName?: string;
  className?: string;
}

const Footer = ({
  heading = "JOIN THE COMMUNITY",
  description = "Weekly runs, training sessions and outdoor adventures. All paces welcome — just show up.",
  ctaText = "JOIN YRC",
  navigation = [
    { name: "Home", href: "/" },
    { name: "Events", href: "/events" },
    { name: "Community", href: "/community" },
    { name: "About", href: "/about" },
    { name: "Journal", href: "/journal" },
    { name: "JOIN YRC", href: JOIN_YRC_HREF },
  ],
  social = [
    { name: "Instagram", href: "https://instagram.com/yrc_munich/" },
    { name: "Strava", href: YRC_STRAVA_CLUB_URL },
    { name: "WhatsApp", href: WHATSAPP_COMMUNITY_URL },
  ],
  legal = LEGAL_LINKS,
  brandName = "YASRISE",
  className,
}: FooterProps) => {
  return (
    <footer
      className={cn(
        "flex flex-col items-center gap-14 pt-28 lg:pt-32",
        className,
      )}
    >
      <div className="container space-y-3 text-center">
        <h2 className="text-h2 md:text-h1">
          {heading}
        </h2>
        <p className="mx-auto max-w-xl leading-snug text-balance text-muted-foreground">
          {description}
        </p>
        <div className="mx-auto flex w-full max-w-xs flex-col justify-center gap-3 pt-4 sm:max-w-none sm:flex-row">
          <JoinYrcButton className="h-12 w-full px-7 tracking-wider sm:w-auto">
            {ctaText}
          </JoinYrcButton>
          <Button
            size="lg"
            variant="outline"
            className="h-12 w-full px-7 tracking-wider sm:w-auto"
            render={<Link href="/events" />}
            nativeButton={false}
          >
            EXPLORE EVENTS
          </Button>
        </div>
      </div>

      <nav className="container flex flex-col items-center gap-4">
        <ul className="flex flex-wrap items-center justify-center gap-6">
          {navigation.map((item) => (
            <li key={item.name}>
              {/* internal routes get the client router; hashes/externals stay <a> */}
              {item.href.startsWith("/") ? (
                <Link
                  href={item.href}
                  className="font-medium transition-opacity hover:opacity-75"
                >
                  {item.name}
                </Link>
              ) : (
                <a
                  href={item.href}
                  className="font-medium transition-opacity hover:opacity-75"
                >
                  {item.name}
                </a>
              )}
            </li>
          ))}
          {social.map((item) => (
            <li key={item.name}>
              <a
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-0.5 font-medium transition-opacity hover:opacity-75"
              >
                {item.name} <ArrowUpRight className="size-4" />
              </a>
            </li>
          ))}
        </ul>
        {legal.length > 0 && (
          <ul
            aria-label="Legal"
            className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2"
          >
            {legal.map((item) => (
              <li key={item.name}>
                <Link
                  href={item.href}
                  className="text-body-small text-muted-foreground transition-colors hover:text-foreground"
                >
                  {item.name}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </nav>

      <div
        className="mt-10 w-full overflow-hidden text-primary md:mt-14 lg:mt-20"
        aria-label={brandName}
      >
        <div className="text-center text-[clamp(3.5rem,17vw,15rem)] leading-[0.85] font-bold tracking-tight select-none [mask-image:linear-gradient(to_bottom,black_55%,transparent)]">
          {brandName}
        </div>
      </div>
    </footer>
  );
};

export { Footer };
