/*
 * /terms — every legal text of the site on one page: legal notice
 * (Impressum), privacy policy, community terms, cookies & storage.
 *
 * PLACEHOLDERS for the owner to fill in (all live in CONTACT below, so each
 * is replaced once; search the rendered page for "[" to double-check):
 *   [Street and house number]  postal address line 1
 *   [Postcode and city]        postal address line 2
 *   [Email address]            contact + privacy requests (becomes a mailto: link once real)
 *   [Phone]                    optional — set `phone` to "" to drop the line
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
import { IMAGEKIT_URL_ENDPOINT } from "@/lib/imagekit";

const CONTACT = {
  name: "Kambiz Shojaei",
  street: "[Street and house number]",
  city: "[Postcode and city]",
  country: "Germany",
  email: "[Email address]",
  phone: "[Phone]",
};

const LAST_UPDATED = { iso: "2026-12-03", label: "3 December 2026" };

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
function Email() {
  if (isPlaceholder(CONTACT.email)) return <>{CONTACT.email}</>;
  return (
    <a href={`mailto:${CONTACT.email}`} className={LEGAL_LINK_CLASS}>
      {CONTACT.email}
    </a>
  );
}

/** Name and postal address on one line (privacy controller, MStV). */
const ADDRESS_LINE = `${CONTACT.name}, ${CONTACT.street}, ${CONTACT.city}, ${CONTACT.country}`;

function InternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={LEGAL_LINK_CLASS}>
      {children}
    </Link>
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

export default function TermsPage() {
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
                  <LegalNotice />
                </div>
                <Reveal>
                  <Privacy />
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

function LegalNotice() {
  return (
    <LegalSection id="legal-notice" className="mt-0 border-t-0 pt-0 md:mt-0 md:pt-0">
      <LegalH3>Responsible for this website</LegalH3>
      <address className="mt-4 text-body not-italic">
        {CONTACT.name}
        <br />
        {CONTACT.street}
        <br />
        {CONTACT.city}
        <br />
        {CONTACT.country}
      </address>

      <LegalH3>Contact</LegalH3>
      <p className="mt-4 text-body">
        Email: <Email />
        {CONTACT.phone && (
          <>
            <br />
            Phone: {CONTACT.phone}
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
      <LegalP>{CONTACT.name}, address as above.</LegalP>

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
        This website links to other websites, such as Strava, Instagram and
        Google Maps. Their operators alone are responsible for their content. We
        checked linked pages when we added the links and found nothing
        unlawful; if we learn of a problem, we remove the link.
      </LegalP>
    </LegalSection>
  );
}

// ---------------------------------------------------------------------------
// 2. Privacy policy (Datenschutzerklärung)
// ---------------------------------------------------------------------------

function Privacy() {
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
        The controller is {ADDRESS_LINE}. Email: <Email />. Questions about your
        data and requests to exercise your rights go to the same address.
      </LegalP>

      <LegalH3>Visiting the website</LegalH3>
      <LegalP>
        When you open a page, your browser sends technical data to our host,
        Vercel: your IP address, date and time, the page requested, the page
        you came from, and your browser and operating system. This is needed to
        deliver the page and to keep the site secure and working. Vercel keeps
        these logs only for a short time.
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
          last name, profile photo (we store the link; the image stays on
          Strava&apos;s servers), city and country, and your Strava athlete ID,
          and we refresh them each time you sign in with Strava. We only ask
          Strava for basic profile access, so we never see your activities.
          Strava also gives us access keys (tokens) for your account; they stay
          on our server, never in your browser. Strava doesn&apos;t share email
          addresses, so your account gets an internal address of the form{" "}
          <LegalCode>strava-&lt;athlete ID&gt;@strava.yasrise.run</LegalCode>{" "}
          that never receives email.
        </LegalItem>
        <LegalItem>
          <LegalStrong>With an email login link.</LegalStrong> We store your
          email address and send you one-time login links.
        </LegalItem>
      </LegalList>
      <LegalP>
        In {SETTINGS} you can change your name and location and connect Strava
        later.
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

      <LegalH3>Leaderboard</LegalH3>
      <LegalP>
        The YRC Strides leaderboard on the home and community pages shows
        members&apos; first name, profile photo, points and number of events
        attended. Members without points don&apos;t appear. You can hide
        yourself at any time in {SETTINGS} (&ldquo;Show me on the YRC Strides
        leaderboard&rdquo;).
      </LegalP>
      <LegalBasis>
        Art. 6(1)(f) GDPR, our legitimate interest in celebrating the
        community&apos;s activity. Switching the leaderboard off is your
        objection; it applies straight away.
      </LegalBasis>

      <LegalH3>Emails about events and sign-in</LegalH3>
      <LegalP>
        We send the login links you ask for and emails about events you
        registered for: a reminder before the event, a note when a waitlist
        place becomes yours, and messages from the organisers such as changes
        or cancellations. They go to the email address on your account; members
        who only sign in with Strava have no email address with us and
        don&apos;t receive them.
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
        or bounced and who unsubscribed. If open and click tracking is switched
        on for our sending domain, it also records opens and link clicks; we
        only look at these figures in total.
      </LegalP>
      <LegalBasis>
        Art. 6(1)(a) GDPR, your consent. You can withdraw it at any time with
        effect for the future.
      </LegalBasis>

      <LegalH3>Join form</LegalH3>
      <LegalP>
        The &ldquo;Join YRC&rdquo; button opens a form hosted by Tally. What you
        enter there is stored by Tally and reaches us through it; we use it to
        welcome you to the community. Tally&apos;s own privacy policy applies
        to the form.
      </LegalP>
      <LegalBasis>Art. 6(1)(b) GDPR, your request to join.</LegalBasis>

      <LegalH3>Photos and videos from events</LegalH3>
      <LegalP>
        We take photos and short videos at our runs and share some of them on
        this website and on Instagram to show what the community is about. If
        you&apos;d rather not appear, tell an organiser or write to us, and
        we&apos;ll remove the pictures you&apos;re in.
      </LegalP>
      <LegalBasis>
        Art. 6(1)(f) GDPR, our legitimate interest in showing community life.
        You can object at any time.
      </LegalBasis>

      <LegalH3>Admin assistant</LegalH3>
      <LegalP>
        Organisers can use an AI assistant in the admin area for tasks such as
        creating events or checking registrations. Requests go through
        Vercel&apos;s AI Gateway to the model provider the organiser chooses
        (currently Anthropic, Google or DeepSeek). To carry out a task, the
        assistant may process member names, cities, points, registration
        details and newsletter addresses. It never acts on its own: every change
        needs an organiser&apos;s confirmation, and members never interact with
        it.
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
          <LegalStrong>Vercel</LegalStrong> (USA): hosts the website, delivers
          every page, keeps the server logs and runs the AI Gateway for the
          admin assistant.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Supabase</LegalStrong> (USA): database and sign-in. Stores
          member accounts, registrations, check-ins, points and newsletter
          sign-ups.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Strava</LegalStrong> (USA): sign-in with Strava, only if
          you use it; members&apos; profile photos load from Strava&apos;s image
          servers. Your Strava account itself is covered by Strava&apos;s own
          privacy policy.
        </LegalItem>
        <LegalItem>
          <LegalStrong>ImageKit</LegalStrong> (India): stores and delivers the
          photos and videos on this website.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Resend</LegalStrong> (USA): sends login emails, event
          emails and the newsletter.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Tally</LegalStrong> (Belgium): hosts the Join form.
        </LegalItem>
        <LegalItem>
          <LegalStrong>CARTO</LegalStrong> and <LegalStrong>unpkg.com</LegalStrong>:
          map tiles and a map helper file for event route maps. Both receive
          your IP address when a route map loads.
        </LegalItem>
        <LegalItem>
          <LegalStrong>AI model providers</LegalStrong> (Anthropic, Google,
          DeepSeek) through Vercel&apos;s AI Gateway: only for the
          organisers&apos; admin assistant.
        </LegalItem>
      </LegalList>

      <LegalH3>Transfers outside the EU</LegalH3>
      <LegalP>
        Some of these providers are based outside the EU, mainly in the USA, so
        data may be processed there. These transfers rely on the EU-US Data
        Privacy Framework where the provider is certified under it, and
        otherwise on the European Commission&apos;s standard contractual
        clauses.
      </LegalP>

      <LegalH3>How long we keep data</LegalH3>
      <LegalList>
        <LegalItem>
          <LegalStrong>Account, registrations, check-ins and points:</LegalStrong>{" "}
          as long as you have an account. Deleting your account deletes all of
          it.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Newsletter:</LegalStrong> while you&apos;re subscribed;
          after that only the unsubscribed marker, unless you ask us to delete
          it. The newsletter is separate from your account, so unsubscribe from
          it on its own.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Join form answers:</LegalStrong> only as long as we need
          them to handle your request to join, or until you ask us to delete
          them.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Event photos and videos:</LegalStrong> until you ask us
          to take them down, or we remove them.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Server and email delivery logs:</LegalStrong> for the
          short periods Vercel and Resend keep them.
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
          object to processing based on our legitimate interests (Art. 21);
        </LegalItem>
        <LegalItem>
          withdraw your consent at any time, with effect for the future (Art.
          7(3)), for example by unsubscribing from the newsletter.
        </LegalItem>
      </LegalList>
      <LegalP>
        You can do most of this yourself in {SETTINGS}: edit your details, hide
        yourself from the leaderboard, use <LegalStrong>Download my data</LegalStrong>{" "}
        for a copy of your data, and <LegalStrong>Delete my account</LegalStrong>{" "}
        to delete your account and everything linked to it. For anything else,
        write to <Email />.
      </LegalP>
      <LegalP>
        You can also complain to a data protection supervisory authority. For
        us that is the Bavarian Data Protection Authority (
        <span lang="de">Bayerisches Landesamt für Datenschutzaufsicht</span>,
        BayLDA),{" "}
        <ExternalLink href="https://www.lda.bayern.de">lda.bayern.de</ExternalLink>.
      </LegalP>

      <LegalH3>No tracking, no automated decisions</LegalH3>
      <LegalP>
        We don&apos;t use analytics, advertising or tracking tools, don&apos;t
        build profiles and don&apos;t make automated decisions about you. You
        can read this website without giving us any data; an account is only
        needed to register for events.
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

function Cookies() {
  return (
    <LegalSection id="cookies">
      <LegalP className="mt-0">
        We only use cookies and browser storage that are technically necessary.
        There are no tracking, analytics or advertising cookies, so there&apos;s
        no cookie banner to click away.
      </LegalP>

      <LegalH3>What we store in your browser</LegalH3>
      <LegalFacts
        rows={[
          {
            name: <LegalCode>sb-…-auth-token</LegalCode>,
            value:
              "Keeps you signed in (Supabase). Set when you sign in, renewed while you use the site, removed when you sign out.",
          },
          {
            name: <LegalCode>sb-…-auth-token-code-verifier</LegalCode>,
            value:
              "Only while an email login link is pending: makes sure the link is opened in the browser that asked for it.",
          },
          {
            name: (
              <>
                <LegalCode>strava_oauth_state</LegalCode>{" "}
                <LegalCode>strava_oauth_next</LegalCode>{" "}
                <LegalCode>strava_link_user</LegalCode>
              </>
            ),
            value:
              "Only while you sign in with Strava, for at most 10 minutes: protect the sign-in against forgery and remember where to take you back.",
          },
          {
            name: "Local storage (organisers only)",
            value: "The admin area remembers which AI model an organiser picked.",
          },
        ]}
      />
      <LegalBasis>
        § 25 (2) no. 2 TDDDG; no consent is needed because these are strictly
        necessary for the service you asked for. Any personal data involved is
        processed under Art. 6(1)(b) or (f) GDPR.
      </LegalBasis>

      <LegalH3>Content from other services</LegalH3>
      <LegalP>
        Some content loads straight from other services. Your browser then
        connects to them directly, so they receive your IP address and basic
        browser information:
      </LegalP>
      <LegalList>
        <LegalItem>
          <LegalStrong>Photos and videos</LegalStrong> come from ImageKit, on
          every page.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Join form:</LegalStrong> Tally&apos;s small script loads
          on the public pages so the &ldquo;Join YRC&rdquo; button can open the
          form; the form itself only loads from tally.so when you open it.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Route maps:</LegalStrong> on event pages with a route
          map, the map tiles and fonts come from CARTO and a helper file from
          unpkg.com.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Member photos</LegalStrong> on the leaderboard load from
          Strava&apos;s image servers.
        </LegalItem>
        <LegalItem>
          <LegalStrong>Strava sign-in</LegalStrong> takes you to strava.com only
          when you choose &ldquo;Continue with Strava&rdquo;.
        </LegalItem>
      </LegalList>
      <LegalP>
        Fonts are served from our own server. Links to Instagram, Strava or
        Google Maps only connect you to those sites when you click them.
      </LegalP>
    </LegalSection>
  );
}
