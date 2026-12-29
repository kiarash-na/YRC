/*
 * /terms — every legal text of the site on one page: legal notice
 * (Impressum), privacy policy, community terms, cookies & storage.
 *
 * PLACEHOLDERS (search the rendered page for "[" to double-check). The
 * contact facts belong to a private person and this repo is public, so they
 * stand only in the database: the content block "legal.contact"
 * (docs/system/seo-and-legal.md). A missing fact shows its placeholder:
 *   [Street and house number]  postal address line 1
 *   [Postcode and city]        postal address line 2
 *   [Email address]            contact + privacy requests (a mailto: link once real)
 *   [Phone]                    optional: "" drops the line
 * And in RETENTION / IMAGEKIT_REGION below (privacy policy):
 *   [period from ImageKit's data processing agreement]
 *   [storage region]               where ImageKit stores our media
 *
 * When the text changes, update LAST_UPDATED. Keep the privacy section in
 * step with the code: new services, cookies or data → a line here.
 */

import type { Metadata } from "next";
import Link from "next/link";

import {
  LEGAL_LINK_CLASS,
  LEGAL_SECTIONS,
  LegalBasis,
  LegalCallout,
  LegalCode,
  LegalFacts,
  LegalH3,
  LegalItem,
  LegalList,
  LegalP,
  LegalSection,
  LegalStrong,
} from "@/components/legal-sections";
import { LegalToc } from "@/components/legal-toc";
import { Reveal } from "@/components/reveal";
import { getContentBlock } from "@/lib/content-blocks";
import { IMAGEKIT_URL_ENDPOINT } from "@/lib/imagekit";

/** The owner's facts show up at the latest this long after they are entered. */
export const revalidate = 900;

const NAME = "Kambiz Shojaei";
const COUNTRY = "Germany";
const PLACEHOLDERS = {
  street: "[Street and house number]",
  city: "[Postcode and city]",
  email: "[Email address]",
  phone: "[Phone]",
};
type Contact = typeof PLACEHOLDERS;

/** The facts the owner entered, with the placeholder for each missing one. */
async function readContact(): Promise<Contact> {
  const [entered] = await getContentBlock<Partial<Contact>>("legal.contact");
  const fact = (key: keyof Contact) => {
    const value = entered?.[key];
    if (typeof value !== "string") return PLACEHOLDERS[key];
    return value.trim() || (key === "phone" ? "" : PLACEHOLDERS[key]);
  };
  return { street: fact("street"), city: fact("city"), email: fact("email"), phone: fact("phone") };
}

/**
 * How long each provider keeps its logs, to confirm with the provider (plan
 * settings or data processing agreement). In brackets: still to confirm.
 */
const RETENTION = {
  /** The most Cloudflare offers for Workers Logs. */
  cloudflareLogs: "at most 7 days",
  imagekitLogs: "[period from ImageKit's data processing agreement]",
  /** resend.com/pricing ("Data retention") and resend.com/security/gdpr (backups). */
  resendLogs: "30 days, and up to 7 more days in backups",
};

/**
 * The copy from before the move to Cloudflare. By this day it is deleted at
 * Supabase and in the R2 archive; then the item below goes out of the text.
 */
const FORMER_DATABASE_GONE_BY = "31 January 2027";

/** Where ImageKit stores our media (shown in its dashboard). Placeholder. */
const IMAGEKIT_REGION = "[storage region]";

const LAST_UPDATED = { iso: "2026-12-29", label: "29 December 2026" };

const TITLE = "Legal notice, privacy & terms — YRC";
const DESCRIPTION =
  "Legal notice (Impressum), privacy policy, community terms and cookie information for Yas Rise Community, a private, non-commercial running community.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/terms" },
  // Next replaces `openGraph` as a whole, so the root layout's default share
  // card is repeated here (same image as src/app/layout.tsx).
  openGraph: {
    siteName: "Yas Rise Community",
    type: "website",
    url: "/terms",
    title: TITLE,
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
};

const isPlaceholder = (value: string) => value.startsWith("[");

/** The contact email: plain text while it's a placeholder, mailto: once real. */
function Email({ contact }: { contact: Contact }) {
  if (isPlaceholder(contact.email)) return <>{contact.email}</>;
  return (
    <a href={`mailto:${contact.email}`} className={LEGAL_LINK_CLASS}>
      {contact.email}
    </a>
  );
}

function InternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={LEGAL_LINK_CLASS}>
      {children}
    </Link>
  );
}

/** A link to another part of this page (plain anchor: no router involved). */
function InPageLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <a href={`#${to}`} className={LEGAL_LINK_CLASS}>
      {children}
    </a>
  );
}

function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={LEGAL_LINK_CLASS}>
      {children}
    </a>
  );
}

const SETTINGS = (
  <InternalLink href="/profile/settings">Profile settings</InternalLink>
);

export default async function TermsPage() {
  const contact = await readContact();
  return (
    <main id="main" className="flex-1">
      <section className="pt-16 pb-24 md:pt-24 md:pb-32">
        <div className="container">
          <div className="mx-auto max-w-6xl">
            <header className="flex max-w-3xl flex-col gap-6">
              <p className="yrc-hero-in text-caption font-bold tracking-[0.3em] text-yrc-accent uppercase">
                Legal
              </p>
              <h1
                style={{ animationDelay: "80ms" }}
                className="yrc-hero-in text-h2 text-balance md:text-h1"
              >
                Legal notice, privacy &amp; terms
              </h1>
              <p
                style={{ animationDelay: "160ms" }}
                className="yrc-hero-in max-w-[65ch] text-body text-muted-foreground"
              >
                Yas Rise Community (YRC) is a private, non-commercial community
                corner for runners. Nothing is sold here and there is no
                business behind this website. This page brings together who
                runs it, how we handle your data, the few rules for taking part,
                and what we store in your browser.
              </p>
              <p
                style={{ animationDelay: "200ms" }}
                className="yrc-hero-in text-caption text-muted-foreground"
              >
                Last updated: <time dateTime={LAST_UPDATED.iso}>{LAST_UPDATED.label}</time>
              </p>
            </header>

            <div className="mt-12 flex flex-col gap-12 md:mt-16 lg:flex-row lg:gap-16">
              <aside
                style={{ animationDelay: "240ms" }}
                className="yrc-hero-in h-fit lg:sticky lg:top-10 lg:w-[260px] lg:shrink-0 xl:w-[300px]"
              >
                <LegalToc sections={LEGAL_SECTIONS} />
              </aside>

              <article className="max-w-[70ch] min-w-0 flex-1">
                {/* First section shares the hero load-in; the rest reveal on scroll. */}
                <div style={{ animationDelay: "280ms" }} className="yrc-hero-in">
                  <LegalNotice contact={contact} />
                </div>
                <Reveal>
                  <Privacy contact={contact} />
                </Reveal>
                <Reveal>
                  <CommunityTerms />
                </Reveal>
                <Reveal>
                  <Cookies />
                </Reveal>
              </article>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

// ---------------------------------------------------------------------------
// 1. Legal notice (Impressum)
// ---------------------------------------------------------------------------

function LegalNotice({ contact }: { contact: Contact }) {
  return (
    <LegalSection id="legal-notice" className="mt-0 border-t-0 pt-0 md:mt-0 md:pt-0">
      <LegalH3>Responsible for this website</LegalH3>
      <address className="mt-4 text-body not-italic">
        {NAME}
        <br />
        {contact.street}
        <br />
        {contact.city}
        <br />
        {COUNTRY}
      </address>

      <LegalH3>Contact</LegalH3>
      <p className="mt-4 text-body">
        Email: <Email contact={contact} />
        {contact.phone && (
          <>
            <br />
            Phone: {contact.phone}
          </>
        )}
      </p>

      <LegalH3>A community corner, not a business</LegalH3>
      <LegalP>
        Yas Rise Community (YRC) is a private, non-commercial community corner
        for runners. No products or services are sold, there are no paid
        memberships and no ads, and there is no company or business behind this
        website. Runs and meetups are free and organised by volunteers. If an
        outing comes with outside costs, such as a race entry or travel, you pay
        those directly to whoever provides them.
      </LegalP>

      <LegalH3>Responsible for content under § 18 (2) MStV</LegalH3>
      <LegalP>{NAME}, address as above.</LegalP>

      <LegalH3>Liability for content</LegalH3>
      <LegalP>
        We take care with what we publish, but this is a volunteer project: we
        can&apos;t guarantee that everything is complete, correct and up to
        date. Event details in particular can change at short notice, so check
        the event page before you head out. We are responsible for our own
        content under the general laws. We are not obliged to monitor
        information from others that is transmitted or stored here; if we learn
        of unlawful content, we remove it promptly.
      </LegalP>

      <LegalH3>Liability for links</LegalH3>
      <LegalP>
        This website links to other websites, such as Strava, Instagram,
        WhatsApp and Google Maps. Their operators alone are responsible for
        their content. We checked linked pages when we added the links and
        found nothing unlawful; if we learn of a problem, we remove the link.
      </LegalP>
    </LegalSection>
  );
}

// ---------------------------------------------------------------------------
// 2. Privacy policy (Datenschutzerklärung)
// ---------------------------------------------------------------------------

function Privacy({ contact }: { contact: Contact }) {
  return (
    <LegalSection id="privacy">
      <LegalP className="mt-0">
        This policy explains what personal data this website processes, why,
        and what rights you have under the EU General Data Protection Regulation
        (GDPR). The short version: no tracking, no ads, no analytics. We only
        process what we need to run the community, and we never sell your
        data.
      </LegalP>

      <LegalH3>Who is responsible</LegalH3>
      <LegalP>
        The controller is {`${NAME}, ${contact.street}, ${contact.city}, ${COUNTRY}`}. Email: <Email contact={contact} />. Questions about your
        data and requests to exercise your rights go to the same address.
      </LegalP>

      <LegalH3>Visiting the website</LegalH3>
      <LegalP>
        When you open a page, your browser sends technical data to our host,
        Cloudflare: your IP address, date and time, the page requested, the
        page you came from, and your browser and operating system. This is
        needed to deliver the page and to keep the site secure and working. Our
        server logs are kept there for {RETENTION.cloudflareLogs}. Cloudflare
        answers from its data centre near you, which can be outside the EU if
        you are.
      </LegalP>
      <LegalP>
        If our host sees unusual traffic, its firewall can ask your browser to
        pass a short automatic check, which looks at a few browser properties.
        Passing it sets a cookie for about 30 minutes (see{" "}
        <InPageLink to="cookies">Cookies &amp; storage</InPageLink>).
      </LegalP>
      <LegalP>
        When you fill in a form that sends an email or signs you up for the
        newsletter, Cloudflare Turnstile checks that you&apos;re not a robot.
        It loads only once you touch the form, looks at technical signals such
        as your IP address and browser, and mostly shows nothing. Cloudflare
        also uses these signals to improve how it recognises robots.
      </LegalP>
      <LegalBasis>
        Art. 6(1)(f) GDPR, our legitimate interest in a secure, working
        website.
      </LegalBasis>

      <LegalH3>Your member account</LegalH3>
      <LegalP>
        You need an account to register for events, check in and collect
        points. There are two ways to sign in:
      </LegalP>
      <LegalList>
        <LegalItem>
          <LegalStrong>With Strava.</LegalStrong> Strava sends us your first and
          last name, profile photo (we store the link to it on Strava&apos;s
          image servers; to show it on this website, our server fetches it and
          delivers it from yasrise.run, keeping a copy for at most 24 hours),
          city and country, and your Strava athlete ID, and we refresh them each
          time you sign in with Strava. We only ask Strava for basic profile
          access, so we never see your activities. Strava also gives us access
          keys (tokens) for your account; they stay on our server, never in
          your browser. Strava doesn&apos;t share email addresses, so your
          account gets an internal address of the form{" "}
          <LegalCode>strava-&lt;athlete ID&gt;@strava.yasrise.run</LegalCode>{" "}
          that never receives email.
        </LegalItem>
        <LegalItem>
          <LegalStrong>With an email login link.</LegalStrong> We store your
          email address and send you one-time login links.
        </LegalItem>
      </LegalList>
      <LegalP>
        For each device you&apos;re signed in on, we store when you signed in,
        the IP address and the browser it was with. That goes when you sign
        out, or 400 days after your last visit. To stop abuse, we count sign-in
        attempts per IP address and delete the counts after a day.
      </LegalP>
      <LegalP>
        In {SETTINGS} you can change your name and location and connect Strava
        later. If you only sign in with Strava, you can also add an email
        address for event updates there: we first send a confirmation link to
        it, and once you&apos;ve confirmed it, it becomes your account&apos;s
        email address, which you can then sign in with too.
      </LegalP>
      <LegalBasis>
        Art. 6(1)(b) GDPR, providing the membership you signed up for.
      </LegalBasis>

      <LegalH3>Events, waitlist, check-ins and points</LegalH3>
      <LegalList>
        <LegalItem>
          <LegalStrong>Registrations:</LegalStrong> which events you registered
          for and when, and whether you have a confirmed place or a place on the
          waitlist. Organisers can also add or remove registrations.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Check-ins:</LegalStrong> when you scan the QR code at an
          event, or an organiser checks you in, we record that you attended and
          when.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Community points (&ldquo;Strides&rdquo;):</LegalStrong> a
          record of points for check-ins and a few one-time actions (connecting
          Strava, completing your profile, subscribing to the newsletter), plus
          corrections an organiser makes, with a short note.
        </LegalItem>
      </LegalList>
      <LegalP>
        Organisers see participant lists with names and profile photos. Other
        visitors never see who registered for an event.
      </LegalP>
      <LegalBasis>Art. 6(1)(b) GDPR, taking part in the community.</LegalBasis>

      <LegalH3>Joining events on Strava (only if you turn it on)</LegalH3>
      <LegalP>
        If you turn on Strava sync (on an event page or in {SETTINGS}), our
        server uses your Strava sign-in to check, for upcoming YRC events that
        link a Strava club event, whether you joined them there: twice a day
        and when you open such an event page. Joining one registers
        you for it here, marked &ldquo;via Strava&rdquo; for organisers;
        leaving it there cancels that registration. We remember which of those
        events you joined until they&apos;re over, and when we last checked. We
        only look at your own joins for YRC events, never at your activities
        or at anyone else&apos;s Strava. Turning it off stops the checks and
        deletes what we remembered; registrations you already have stay until
        you cancel them.
      </LegalP>
      <LegalBasis>
        Art. 6(1)(a) GDPR, your consent, which you can withdraw at any time in{" "}
        {SETTINGS}.
      </LegalBasis>

      <LegalH3>Leaderboard</LegalH3>
      <LegalP>
        The YRC Strides leaderboard on the home and community pages shows
        members&apos; first name, profile photo, points and number of events
        attended. Members without points don&apos;t appear. You can hide
        yourself at any time in {SETTINGS} (&ldquo;Show me on the YRC Strides
        leaderboard&rdquo;). Profile photos on the leaderboard are delivered
        through our own server; your browser doesn&apos;t connect to Strava or
        Google to show them.
      </LegalP>
      <LegalBasis>
        Art. 6(1)(f) GDPR, our legitimate interest in celebrating the
        community&apos;s activity. Switching the leaderboard off is your
        objection; it applies straight away.
      </LegalBasis>

      <LegalH3>Emails about events and sign-in</LegalH3>
      <LegalP>
        We send the login and confirmation links you ask for and emails about
        events you registered for: a reminder before the event, a note when a
        waitlist place becomes yours, and messages from the organisers such as
        changes or cancellations. They go to the email address on your account.
        Members who only sign in with Strava get them once they&apos;ve added
        and confirmed an email address in {SETTINGS}; until then we have no
        email address for them.
      </LegalP>
      <LegalBasis>Art. 6(1)(b) GDPR, taking part in the events you registered for.</LegalBasis>

      <LegalH3>Newsletter</LegalH3>
      <LegalP>
        If you subscribe, we store your email address, your first name if you
        give it, and where and when you signed up, and use them only to send
        the YRC newsletter. If the address belongs to a member account, that
        account gets the one-time newsletter points. You can unsubscribe at any
        time with the link in every newsletter or by writing to us. We then
        keep your address only marked as unsubscribed, so you aren&apos;t
        emailed again, unless you ask us to delete it completely.
      </LegalP>
      <LegalP>
        Resend, our email service, tells us whether newsletters were delivered
        or bounced and who unsubscribed. We don&apos;t track whether you open
        our emails or click their links.
      </LegalP>
      <LegalBasis>
        Art. 6(1)(a) GDPR, your consent. You can withdraw it at any time with
        effect for the future.
      </LegalBasis>

      <LegalH3>Email to our addresses</LegalH3>
      <LegalP>
        When you write to info@yasrise.run or another of our addresses, Resend
        receives the email on our behalf and stores it, with any attachments,
        so the organisers can read and answer it in the admin area. The
        organisers get a short reminder that a new email arrived (sender,
        subject and the first lines) at their own email inbox. We keep your
        emails as long as needed to answer them and for related follow-up,
        then delete them.
      </LegalP>
      <LegalBasis>
        Art. 6(1)(b) GDPR where your email is about taking part or joining,
        otherwise Art. 6(1)(f) GDPR, our legitimate interest in answering you.
      </LegalBasis>

      <LegalH3>WhatsApp community</LegalH3>
      <LegalP>
        Our community chat runs on WhatsApp. The &ldquo;Join on
        WhatsApp&rdquo; and &ldquo;Contact organiser&rdquo; buttons are plain
        links: your browser only contacts WhatsApp when you click one. Joining
        is up to you. If you join, WhatsApp (WhatsApp Ireland Limited) processes
        your data under its own terms and privacy policy. The organisers, as
        admins of the community, can see your phone number and WhatsApp name,
        and other members may see them too, depending on the group and your
        WhatsApp settings. You can leave the community in WhatsApp at any time.
      </LegalP>
      <LegalBasis>Art. 6(1)(b) GDPR, your request to join the community chat.</LegalBasis>

      <LegalH3>Route maps</LegalH3>
      <LegalP>
        Event pages with a route show an interactive map. When you scroll to
        it, your browser loads the map background from CARTO (CartoDB Inc.,
        USA), which handles these requests on our behalf under its data
        processing terms. It shortens your IP address as soon as it arrives,
        keeps its logs for 30 days in the USA and uses them only to deliver and
        secure the map. The map software comes from our own server.
      </LegalP>
      <LegalBasis>
        Art. 6(1)(f) GDPR, our legitimate interest in showing where a run goes.
        You can object (see{" "}
        <InPageLink to="right-to-object">Right to object</InPageLink>).
      </LegalBasis>

      <LegalH3>Photos and videos from events</LegalH3>
      <LegalP>
        We take photos and short videos at our runs and share some of them on
        this website and on Instagram to show what the community is about. If
        you&apos;d rather not appear, tell an organiser or write to us, and
        we&apos;ll remove the pictures you&apos;re in. Posts we publish
        from the admin area reach our Instagram account through Meta&apos;s
        Instagram API.
      </LegalP>
      <LegalBasis>
        Art. 6(1)(f) GDPR, our legitimate interest in showing community life.
        You can object at any time.
      </LegalBasis>

      <LegalH3>Admin assistant</LegalH3>
      <LegalP>
        Organisers can use an AI assistant in the admin area for tasks such as
        creating events or checking registrations. The AI models
        run at our host, Cloudflare (Workers AI, currently Google&apos;s open
        model Gemma); requests don&apos;t go to the makers of the models.
        Cloudflare doesn&apos;t keep them after answering and doesn&apos;t
        train models with them. To carry out a task, the assistant may
        process member names, cities, email addresses, points, registration
        details and newsletter addresses, and the emails in our mailboxes when
        an organiser asks it to read or answer them. Photos an organiser drops
        into the assistant to build an event page or a post (which may show
        members at a run) are shown to the same model. Documents (PDF,
        Word) are read on our own server and only their text goes to the
        model; an organiser&apos;s voice notes are turned into text by a
        speech-to-text model (Whisper) that also runs at Cloudflare, and not
        kept as audio. It never acts on its own: every change, email and
        post needs an organiser&apos;s confirmation, and members never
        interact with it.
      </LegalP>
      <LegalBasis>
        Art. 6(1)(f) GDPR, our legitimate interest in running a volunteer
        community efficiently.
      </LegalBasis>

      <LegalH3>Services we use</LegalH3>
      <LegalP>
        Providers that process data on our behalf may use it only to provide
        their service to us.
      </LegalP>
      <LegalList>
        <LegalItem>
          <LegalStrong>Cloudflare</LegalStrong> (USA): hosts the website,
          delivers every page and the member photos, keeps the server logs, runs
          the security checks and the AI models of the admin assistant. It also
          holds our database (member accounts, registrations, check-ins, points
          and newsletter sign-ups) and the route files; both are stored in the
          EU.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Strava</LegalStrong> (USA): sign-in with Strava, only if
          you use it; our server fetches members&apos; profile photos from
          Strava&apos;s image servers and, for members who turned on Strava
          sync, checks which YRC events they joined on Strava. Your Strava account itself is covered by
          Strava&apos;s own privacy policy.
        </LegalItem>
        <LegalItem>
          <LegalStrong>ImageKit</LegalStrong> (ImageKit Private Ltd., India):
          stores the photos and videos on this website in {IMAGEKIT_REGION} and
          delivers them through Amazon Web Services&apos; worldwide network;
          access logs are processed in the USA.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Resend</LegalStrong> (USA): sends login emails, event
          emails and the newsletter, and receives and stores email sent to our
          addresses.
        </LegalItem>
        <LegalItem>
          <LegalStrong>CARTO</LegalStrong> (USA): the background of event route
          maps, on our behalf.
        </LegalItem>
      </LegalList>

      <LegalH3>Transfers outside the EU</LegalH3>
      <LegalP>
        Some of these providers are based outside the EU, mainly in the USA, so
        data may be processed there. These transfers rely on the EU-US Data
        Privacy Framework where the provider is certified under it, and
        otherwise on the European Commission&apos;s standard contractual
        clauses:
      </LegalP>
      <LegalList>
        <LegalItem>
          <LegalStrong>Cloudflare</LegalStrong> (USA): the EU-US Data Privacy
          Framework and the standard contractual clauses in its data processing
          agreement. Our database and route files are stored in the EU; pages,
          security checks and AI requests can be processed elsewhere.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Resend</LegalStrong> (USA): the standard contractual
          clauses in its data processing agreement.
        </LegalItem>
        <LegalItem>
          <LegalStrong>ImageKit</LegalStrong> (India; logs in the USA): the
          standard contractual clauses in its data processing agreement.
        </LegalItem>
        <LegalItem>
          <LegalStrong>CARTO</LegalStrong> (USA): the standard contractual
          clauses in its data processing terms.
        </LegalItem>
      </LegalList>
      <LegalP>You can ask us for a copy of these safeguards at <Email contact={contact} />.</LegalP>

      <LegalH3>How long we keep data</LegalH3>
      <LegalList>
        <LegalItem>
          <LegalStrong>Account, registrations, check-ins and points:</LegalStrong>{" "}
          as long as you have an account. Deleting your account deletes all of
          it; it can remain in our database&apos;s backups for up to 30 days
          more.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Our former database:</LegalStrong> when we moved this
          website to Cloudflare in December 2026, we kept a copy from before the
          move, in the EU, at our former provider Supabase and at Cloudflare.
          We only use it if something got lost in the move, and delete it by{" "}
          {FORMER_DATABASE_GONE_BY}.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Newsletter:</LegalStrong> while you&apos;re subscribed;
          after that only the unsubscribed marker, unless you ask us to delete
          it. The newsletter is separate from your account, so unsubscribe from
          it on its own.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Event photos and videos:</LegalStrong> until you ask us
          to take them down, or we remove them.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Logs:</LegalStrong> server logs (Cloudflare):{" "}
          {RETENTION.cloudflareLogs}. Media delivery logs (ImageKit):{" "}
          {RETENTION.imagekitLogs}. Map request logs (CARTO): 30 days, with
          shortened IP addresses. Email delivery logs (Resend):{" "}
          {RETENTION.resendLogs}.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Copies of member photos on our server:</LegalStrong> at
          most 24 hours.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Cookies and browser storage:</LegalStrong> see{" "}
          <InPageLink to="cookies">Cookies &amp; storage</InPageLink>{" "}
          (from 10 minutes to 400 days after your last visit, depending on the
          purpose).
        </LegalItem>
      </LegalList>

      <LegalH3>Your rights</LegalH3>
      <LegalP>You have the right to:</LegalP>
      <LegalList>
        <LegalItem>access the data we hold about you (Art. 15 GDPR);</LegalItem>
        <LegalItem>have it corrected (Art. 16) or deleted (Art. 17);</LegalItem>
        <LegalItem>restrict its processing (Art. 18);</LegalItem>
        <LegalItem>receive it in a portable format (Art. 20);</LegalItem>
        <LegalItem>
          withdraw your consent at any time, with effect for the future (Art.
          7(3)), for example by unsubscribing from the newsletter.
        </LegalItem>
      </LegalList>
      <LegalCallout id="right-to-object" label="Right to object (Art. 21 GDPR):">
        Where we rely on our legitimate interests (the leaderboard, event
        photos, route maps, server logs and the admin assistant), you can
        object at any time on grounds relating to your particular situation.
        Hiding yourself from the leaderboard in your settings, or writing to{" "}
        <Email contact={contact} />, is enough.
      </LegalCallout>
      <LegalP>
        You can do most of this yourself in {SETTINGS}: edit your details, hide
        yourself from the leaderboard, use <LegalStrong>Download my data</LegalStrong>{" "}
        for a copy of your data, and <LegalStrong>Delete my account</LegalStrong>{" "}
        to delete your account and everything linked to it. For anything else,
        write to <Email contact={contact} />.
      </LegalP>
      <LegalP>
        You can also complain to a data protection supervisory authority (Art.
        77 GDPR), for example in the EU country where you live or work. The
        authority responsible for us is the Bavarian Data Protection Authority
        (<span lang="de">Bayerisches Landesamt für Datenschutzaufsicht</span>,
        BayLDA),{" "}
        <ExternalLink href="https://www.lda.bayern.de">lda.bayern.de</ExternalLink>.
      </LegalP>

      <LegalH3>No tracking, no automated decisions</LegalH3>
      <LegalP>
        We don&apos;t use analytics, advertising or tracking tools, don&apos;t
        build profiles and don&apos;t make automated decisions about you. You
        can read this website without giving us any data; an account is only
        needed to register for events. Which cookies and browser storage we use
        is listed under{" "}
        <InPageLink to="cookies">Cookies &amp; storage</InPageLink>.
      </LegalP>

      <LegalH3>Changes to this policy</LegalH3>
      <LegalP>
        We update this policy when the website or the services we use change.
        The date at the top of this page shows the current version.
      </LegalP>
    </LegalSection>
  );
}

// ---------------------------------------------------------------------------
// 3. Community terms
// ---------------------------------------------------------------------------

function CommunityTerms() {
  return (
    <LegalSection id="community-terms">
      <LegalP className="mt-0">
        These terms apply to this website and to everything YRC organises. By
        creating an account or joining a run, you accept them.
      </LegalP>

      <LegalH3>A non-commercial community</LegalH3>
      <LegalP>
        YRC is a free community run by volunteers. There are no fees and no paid
        memberships. Organisers can limit places, change or cancel events, and
        decide who takes part.
      </LegalP>

      <LegalH3>Taking part at your own risk</LegalH3>
      <LegalList>
        <LegalItem>
          Running and outdoor training are physically demanding. Only join if
          you&apos;re healthy and fit enough for the session; if in doubt, ask
          your doctor first.
        </LegalItem>
        <LegalItem>
          You take part voluntarily and at your own risk, including the risks of
          traffic, terrain and weather. Dress for the conditions and bring what
          the event page asks for.
        </LegalItem>
        <LegalItem>
          Group runs use public roads and paths: follow the traffic rules at all
          times, and the organisers&apos; safety instructions.
        </LegalItem>
        <LegalItem>
          Organisers are volunteers, not professional coaches, unless an event
          says otherwise. Tips are shared in good faith, not as medical or
          professional advice.
        </LegalItem>
        <LegalItem>
          Events can change or be cancelled at short notice, for example because
          of weather or safety.
        </LegalItem>
      </LegalList>
      <LegalP>
        As far as the law allows, YRC and its organisers are not liable for
        damage or lost property. Liability for intent, gross negligence and
        injury to life, body or health is not excluded.
      </LegalP>

      <LegalH3>Be kind</LegalH3>
      <LegalP>
        YRC is for every pace and every background. Treat other runners,
        organisers and everyone we share the streets with respectfully: on
        runs, at the café and online.
      </LegalP>
      <LegalList>
        <LegalItem>
          No harassment, discrimination, insults or unwanted advances.
        </LegalItem>
        <LegalItem>Look out for each other; nobody gets left behind.</LegalItem>
        <LegalItem>
          Ask before you share a photo or video in which someone else is the
          focus.
        </LegalItem>
      </LegalList>
      <LegalP>
        Organisers may remove anyone who harasses others or puts them at risk,
        from events and from the community, and delete their account.
      </LegalP>

      <LegalH3>Photos and videos</LegalH3>
      <LegalP>
        Organisers and members take photos and videos at events, and some appear
        on this website and on our Instagram. If you don&apos;t want to be shown,
        tell an organiser, at the run or afterwards, and we&apos;ll remove the
        pictures you&apos;re in. More in the{" "}
        <a href="#privacy" className={LEGAL_LINK_CLASS}>
          privacy policy
        </a>
        .
      </LegalP>

      <LegalH3>Registrations and the waitlist</LegalH3>
      <LegalList>
        <LegalItem>
          Register on the event page; you need a member account. Registering is
          free.
        </LegalItem>
        <LegalItem>
          Places are first come, first served. When an event is full you join
          the waitlist and move up automatically when a place frees up;
          we&apos;ll email you when you get a spot.
        </LegalItem>
        <LegalItem>
          Can&apos;t make it? Cancel on the event page as early as you can, so
          someone on the waitlist gets your spot.
        </LegalItem>
        <LegalItem>
          Organisers may cap places, and add or remove registrations when
          needed, for example for safety.
        </LegalItem>
      </LegalList>

      <LegalH3>Community points</LegalH3>
      <LegalP>
        Points (&ldquo;Strides&rdquo;) are a bit of fun to celebrate showing up.
        They have no monetary value, can&apos;t be exchanged, sold or
        transferred, and organisers may correct them, for example after a
        mistaken check-in. They are deleted with your account.
      </LegalP>

      <LegalH3>Your account</LegalH3>
      <LegalP>
        One account per person, and keep your sign-in (your Strava account or
        your email inbox) to yourself. You can delete your account at any time
        in {SETTINGS}. Organisers may delete accounts that break these terms.
      </LegalP>

      <LegalH3>Changes to these terms</LegalH3>
      <LegalP>
        We may update these terms as the community grows. The date at the top
        shows the current version, and we&apos;ll point out important changes on
        the website or by email.
      </LegalP>
    </LegalSection>
  );
}

// ---------------------------------------------------------------------------
// 4. Cookies & storage
// ---------------------------------------------------------------------------

/** Name cell of a storage row: the key(s), then what kind of storage it is. */
function Stored({ names, kind }: { names: React.ReactNode[]; kind: React.ReactNode }) {
  return (
    <>
      <span className="flex flex-wrap gap-1.5">
        {names.map((name, i) => (
          <LegalCode key={i}>{name}</LegalCode>
        ))}
      </span>
      <span className="mt-1.5 block text-caption font-normal text-muted-foreground">{kind}</span>
    </>
  );
}

function Cookies() {
  return (
    <LegalSection id="cookies">
      <LegalP className="mt-0">
        We only use cookies and similar browser storage that this website needs
        to work. There are no analytics, advertising or tracking cookies, and
        nothing that follows you to other websites. We don&apos;t show a
        consent banner because nothing here needs your consent. The small
        cookie note on our pages just points you to this section. Closing it
        only stores that you closed it (see <LegalCode>yrc-cookie-notice</LegalCode>{" "}
        below); it changes nothing else.
      </LegalP>

      <LegalH3>What we store in your browser</LegalH3>
      <LegalFacts
        rows={[
          {
            name: (
              <Stored
                names={["__Secure-yrc.session_token"]}
                kind="Cookie"
              />
            ),
            value:
              "Keeps you signed in to your member account, on this website. It's set only when you sign in and renewed while you use the site. It's kept until 400 days after your last visit, so you stay signed in on your phone for check-ins at runs. Signing out deletes it.",
          },
          {
            name: (
              <Stored
                names={["strava_oauth_state", "strava_oauth_next", "strava_link_user"]}
                kind="Cookies"
              />
            ),
            value:
              "Only while you sign in with Strava or connect Strava to your account. They protect the sign-in against forgery and remember where to take you back, and, when connecting, which account to connect. They're deleted when you come back from Strava, and at the latest after 10 minutes.",
          },
          {
            name: (
              <>
                Security check
                <span className="mt-1.5 block text-caption font-normal text-muted-foreground">
                  Cookie, currently named <LegalCode>cf_clearance</LegalCode>
                </span>
              </>
            ),
            value:
              "Only if the firewall of our host, Cloudflare, asks your browser to pass a short automatic check, which looks at a few properties of your browser. The cookie records that you passed, for about 30 minutes.",
          },
          {
            name: <Stored names={["yrc-cookie-notice"]} kind="Local storage" />,
            value:
              "Remembers that you closed the cookie note, so it doesn't come back on every page. It holds only a version number and the date and is never sent to us. We ignore and delete it after 12 months; some browsers, like Safari, clear it sooner.",
          },
        ]}
      />
      <LegalP>
        All of these belong to yasrise.run. Other websites can&apos;t read them,
        and none contains an advertising or tracking ID.
      </LegalP>
      <LegalBasis>
        § 25 (2) no. 2 TDDDG. Storing these is strictly necessary for something
        you asked for: signing in, a security check of this website, or
        remembering that you closed the note. So no consent is needed. Where
        personal data is involved, we process it under Art. 6(1)(b) GDPR (your
        membership) or Art. 6(1)(f) GDPR (our legitimate interest in a secure
        website).
      </LegalBasis>

      <LegalH3>Content from other services</LegalH3>
      <LegalP>
        Almost everything comes from our own server. A few things load from
        service providers. Your browser then connects to them directly, so they
        receive your IP address and basic browser information. None of them
        sets cookies on this website.
      </LegalP>
      <LegalList>
        <LegalItem>
          <LegalStrong>Photos and videos</LegalStrong> come from ImageKit, on
          every page. ImageKit delivers them on our behalf.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Robot check:</LegalStrong> Cloudflare Turnstile, once you
          touch the login form, the newsletter form or the form for your email
          address. It checks on our behalf that you&apos;re not a robot, and
          sets no cookie on this website.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Route maps:</LegalStrong> on event pages with a route,
          the map background loads from CARTO when you scroll to the map. CARTO
          handles these requests on our behalf: it shortens your IP address as
          soon as it arrives and keeps its logs for 30 days in the USA. The map
          software itself comes from our own server.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Strava sign-in:</LegalStrong> only when you choose
          &ldquo;Continue with Strava&rdquo; or connect Strava. You&apos;re then
          on strava.com, where Strava&apos;s own cookies and privacy policy
          apply.
        </LegalItem>
      </LegalList>
      <LegalP>
        Member photos come from our own server too. It fetches them from Strava
        or Google and keeps a copy for at most 24 hours, so your browser never
        connects to those services to show them. Our font is also served from
        our own server. Links to Instagram, Strava, WhatsApp or Google Maps only
        connect you to those sites when you click them.
      </LegalP>
      <LegalBasis>
        Photos, videos, the robot check and route maps: Art. 6(1)(f) GDPR, our
        legitimate interest in a working, protected website with complete event
        information, through providers bound by data processing terms; § 25 (2)
        no. 2 TDDDG as part of the page you opened.
      </LegalBasis>

      <LegalH3>Your choices</LegalH3>
      <LegalP>
        You can see and delete cookies and site data for yasrise.run in your
        browser settings at any time. Deleting them signs you out and brings
        the cookie note back. If you block cookies for yasrise.run, you can
        still read the whole website, but you can&apos;t sign in. More about
        how we handle your data is in our{" "}
        <InPageLink to="privacy">privacy policy</InPageLink>.
      </LegalP>
    </LegalSection>
  );
}
