import { FaWhatsapp } from "react-icons/fa6";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { WHATSAPP_COMMUNITY_URL } from "@/lib/whatsapp";

type ButtonProps = React.ComponentProps<typeof Button>;

interface WhatsAppButtonProps {
  children?: React.ReactNode;
  size?: ButtonProps["size"];
  variant?: ButtonProps["variant"];
  className?: string;
}

/**
 * Opens the Yas Rise WhatsApp community in a new tab. The one way the site
 * links to it: "Join on WhatsApp" here, "Contact organiser" on event pages.
 * On brand: a regular YRC button (black, or outline) with the WhatsApp mark,
 * never WhatsApp green.
 */
export function WhatsAppButton({
  children = "Join on WhatsApp",
  size = "lg",
  variant = "default",
  className,
}: WhatsAppButtonProps) {
  return (
    <Button
      size={size}
      variant={variant}
      className={className}
      render={<a href={WHATSAPP_COMMUNITY_URL} target="_blank" rel="noopener noreferrer" />}
      nativeButton={false}
    >
      <FaWhatsapp aria-hidden="true" />
      {children}
      <span className="sr-only"> (opens WhatsApp in a new tab)</span>
    </Button>
  );
}

interface WhatsAppCommunityCardProps {
  title?: string;
  description?: string;
  className?: string;
}

/**
 * A small card inviting people into the WhatsApp community: the event page
 * (under the slideshow, away from Register) and the member profile.
 */
export function WhatsAppCommunityCard({
  title = "Join our WhatsApp community",
  description = "Meet the crew, ask questions and stay in the loop between runs.",
  className,
}: WhatsAppCommunityCardProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 rounded-xl border border-border bg-card p-4 text-card-foreground sm:flex-row sm:items-center sm:gap-5 sm:p-5",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <span
          aria-hidden="true"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-yrc-accent text-yrc-accent-foreground"
        >
          <FaWhatsapp className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="text-body-small font-semibold">{title}</p>
          <p className="text-caption text-muted-foreground">{description}</p>
        </div>
      </div>
      <WhatsAppButton className="h-11 w-full sm:h-9 sm:w-auto">Join</WhatsAppButton>
    </div>
  );
}

/** The community page's section: where to find the chat, with one button. */
export function WhatsAppCommunitySection({ className }: { className?: string }) {
  return (
    <section className={cn("py-24 md:py-32", className)}>
      <div className="container">
        <div className="mx-auto flex max-w-3xl flex-col gap-7 md:items-center md:text-center">
          <p className="text-caption font-bold tracking-[0.3em] text-yrc-accent uppercase">
            WhatsApp Community
          </p>
          <h2 className="text-h2 md:text-h1">
            Join us on <span className="text-yrc-accent">WhatsApp</span>
          </h2>
          <p className="text-body text-muted-foreground">
            The quickest way to reach the crew: ask about a run, find someone
            to train with or just say hello. Every pace welcome.
          </p>
          <WhatsAppButton className="h-12 w-full px-7 tracking-wider sm:w-auto">
            JOIN ON WHATSAPP
          </WhatsAppButton>
        </div>
      </div>
    </section>
  );
}
