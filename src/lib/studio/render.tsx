import "server-only";

import { ImageResponse } from "next/og";
import type { CSSProperties, ReactNode } from "react";

import mansalva from "@/assets/fonts/Mansalva.woff?inline";
import poppins300 from "@/assets/fonts/Poppins-300.woff?inline";
import poppins400 from "@/assets/fonts/Poppins-400.woff?inline";
import poppins700 from "@/assets/fonts/Poppins-700.woff?inline";
import { BRAND, BRAND_FORMATS, BRAND_HANDLE, BRAND_SITE } from "@/lib/brand";
import { forDesign, picture } from "@/lib/media-store";
import type { DesignSpec } from "@/lib/studio/spec";

/**
 * Draws a DesignSpec as a PNG with next/og (Satori + Resvg): flexbox and a
 * subset of CSS, the brand's colours, Mansalva (hand-marker titles) and
 * Poppins (information). Every piece is code: the chevron, sun badges,
 * pills, bars, grain and glows, so designs need no template files.
 * Photos come from the media library, cropped to the format there.
 *
 * Satori notes: text with a fully transparent colour isn't drawn at all, so
 * "hollow" titles use an almost transparent fill plus a white stroke.
 */

type Font = { name: string; data: Buffer; weight: 300 | 400 | 700; style: "normal" };

let fonts: Font[] | null = null;

/** A Worker has no files to read: the build puts the fonts into the code. */
function loadFonts(): Font[] {
  const data = (inline: string) => Buffer.from(inline.slice(inline.indexOf(",") + 1), "base64");
  fonts ??= [
    { name: "Mansalva", data: data(mansalva), weight: 400, style: "normal" },
    { name: "Poppins", data: data(poppins300), weight: 300, style: "normal" },
    { name: "Poppins", data: data(poppins400), weight: 400, style: "normal" },
    { name: "Poppins", data: data(poppins700), weight: 700, style: "normal" },
  ];
  return fonts;
}

const MARGIN = 90;
const ALMOST_CLEAR = "rgba(255,255,255,0.01)";

/** Fine film grain (an SVG noise tile, drawn by Resvg). */
const GRAIN = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.5 0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>',
)}`;

/** The YRC chevron, traced from the logo. */
function Chevron({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size * (234 / 276)} height={size} viewBox="0 0 234 276">
      <path
        d="M66 3 H158 L231 99 L96 273 H3 L134 99 Z"
        fill={color}
        stroke={color}
        strokeWidth={8}
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** A small sun / starburst badge. */
function Sun({ size, color }: { size: number; color: string }) {
  const rays = Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6;
    const x1 = 50 + Math.cos(a) * 30;
    const y1 = 50 + Math.sin(a) * 30;
    const x2 = 50 + Math.cos(a) * 46;
    const y2 = 50 + Math.sin(a) * 46;
    return `M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }).join(" ");
  return (
    <svg width={size} height={size} viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="20" fill={color} />
      <path d={rays} stroke={color} strokeWidth="7" strokeLinecap="round" />
    </svg>
  );
}

/** Title size that fits the longest line in the content width. */
function titleSize(lines: string[], width: number, max: number): number {
  const longest = Math.max(...lines.map((l) => l.length), 1);
  return Math.max(70, Math.min(max, Math.floor(width / (longest * 0.52))));
}

const TILTS = [-5, 3, -2, 4];

function Title({
  text,
  style,
  max,
  width,
  align = "center",
  color = BRAND.white,
}: {
  text: string;
  style: DesignSpec["titleStyle"];
  max: number;
  width: number;
  align?: "center" | "left";
  color?: string;
}) {
  const lines = text.split("\n");
  const size = titleSize(lines, width, max);
  const stroke = Math.max(4, Math.round(size / 36));
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: align === "center" ? "center" : "flex-start" }}>
      {lines.map((line, i) => {
        const hollow = style === "hollow" || (style === "mix" && i % 2 === 1);
        return (
          <div
            key={i}
            style={{
              display: "flex",
              fontFamily: "Mansalva",
              fontSize: size,
              lineHeight: 0.95,
              color: hollow ? ALMOST_CLEAR : color,
              ...(hollow ? { WebkitTextStroke: `${stroke}px ${color}` } : {}),
              transform: `rotate(${lines.length > 1 ? TILTS[i % TILTS.length] : -3}deg)`,
              marginTop: i ? size * 0.02 : 0,
            }}
          >
            {line}
          </div>
        );
      })}
    </div>
  );
}

function SignOff({ partner, color = BRAND.white, accent }: { partner?: string; color?: string; accent: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
      <Chevron size={58} color={partner ? color : accent} />
      <div style={{ display: "flex", flexDirection: "column", fontFamily: "Poppins", fontSize: 24, lineHeight: 1.05, color }}>
        <span>YRC</span>
        <span>Munich</span>
      </div>
      {partner && (
        <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
          <span style={{ fontFamily: "Poppins", fontWeight: 300, fontSize: 40, color }}>×</span>
          <span style={{ fontFamily: "Poppins", fontWeight: 700, fontSize: 34, letterSpacing: 1, color, textTransform: "uppercase" }}>
            {partner}
          </span>
        </div>
      )}
    </div>
  );
}

function MetaRow({ items, color = BRAND.white }: { items: string[]; color?: string }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: items.length === 1 ? "center" : "space-between",
        fontFamily: "Poppins",
        fontSize: 26,
        letterSpacing: 1,
        color,
        textTransform: "uppercase",
      }}
    >
      {items.map((item, i) => (
        <span key={i}>{item}</span>
      ))}
    </div>
  );
}

function Pill({ text, color }: { text: string; color: string }) {
  return (
    <div
      style={{
        display: "flex",
        border: `3px solid ${color}`,
        borderRadius: 999,
        padding: "12px 34px",
        fontFamily: "Poppins",
        fontWeight: 700,
        fontSize: 28,
        letterSpacing: 2,
        color,
        textTransform: "uppercase",
      }}
    >
      {text}
    </div>
  );
}

/** The photo cut to the format, inside the drawing's own source: Satori can't read our bucket. */
async function photoFor(path: string, width: number, height: number): Promise<string | undefined> {
  const photo = await picture(path, forDesign(width, height));
  // Written into the build: only the real site insists on the photo.
  if (!photo && process.env.YRC_BUILD !== "main") return undefined;
  // Satori reads JPEG and PNG only.
  if (photo?.type !== "image/jpeg") throw new Error(`the photo ${path} can't be read`);
  return `data:image/jpeg;base64,${Buffer.from(photo.bytes).toString("base64")}`;
}

/** Background: a photo with a veil and a bottom gradient, or dark grain with glows, or paper. */
function Backdrop({ spec, photo, width, height }: { spec: DesignSpec; photo?: string; width: number; height: number }) {
  // Satori has no `inset`: every layer gets its box explicitly.
  const full: CSSProperties = { position: "absolute", top: 0, left: 0, width, height, display: "flex" };
  if (photo) {
    return (
      <div style={full}>
        {/* eslint-disable-next-line @next/next/no-img-element -- next/og draws plain <img> */}
        <img src={photo} width={width} height={height} alt="" style={{ objectFit: "cover" }} />
        <div style={{ ...full, background: "rgba(0,0,0,0.2)" }} />
        <div
          style={{
            position: "absolute",
            left: 0,
            width,
            top: height - Math.round(height * 0.32),
            height: Math.round(height * 0.32),
            background: "linear-gradient(to bottom, rgba(0,0,0,0), rgba(0,0,0,0.72))",
          }}
        />
      </div>
    );
  }
  if (spec.paper) {
    return (
      <div style={{ ...full, background: BRAND.paper }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- next/og draws plain <img> */}
        <img src={GRAIN} width={width} height={height} alt="" style={{ position: "absolute", top: 0, left: 0, opacity: 0.18 }} />
      </div>
    );
  }
  return (
    <div style={{ ...full, background: BRAND.ink }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- next/og draws plain <img> */}
      <img src={GRAIN} width={width} height={height} alt="" style={{ position: "absolute", top: 0, left: 0, opacity: 0.24 }} />
      <div
        style={{
          position: "absolute",
          top: -height * 0.18,
          right: -width * 0.35,
          width: width * 0.95,
          height: height * 0.6,
          background: "radial-gradient(ellipse at center, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0) 62%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: -height * 0.2,
          left: -width * 0.4,
          width: width * 0.9,
          height: height * 0.5,
          background: "radial-gradient(ellipse at center, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0) 62%)",
        }}
      />
    </div>
  );
}

/** Inner frame: margins, and a story's top/bottom kept clear of Instagram's own buttons. */
function Frame({ spec, width, height, children }: { spec: DesignSpec; width: number; height: number; children: ReactNode }) {
  const story = spec.format === "story";
  const top = story ? 250 : 69;
  const bottom = story ? 250 : 80;
  const style: CSSProperties = {
    position: "absolute",
    top,
    left: MARGIN,
    width: width - 2 * MARGIN,
    height: height - top - bottom,
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
  };
  return <div style={style}>{children}</div>;
}

/** A body's three bands (top, middle, bottom), spread over the frame. Satori lays out fragments in a row, so bodies return this. */
function Column({ children }: { children: ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", height: "100%" }}>
      {children}
    </div>
  );
}

function PhotoTitle({ spec, width }: { spec: DesignSpec; width: number }) {
  const accent = spec.yellow ? BRAND.accent : BRAND.white;
  return (
    <Column>
      <div style={{ display: "flex" }}>{spec.meta && <MetaRow items={spec.meta} />}</div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
        <Title text={spec.title} style={spec.titleStyle} max={spec.format === "square" ? 220 : 250} width={width - 2 * MARGIN} />
        {spec.number && (
          <div
            style={{
              display: "flex",
              fontFamily: "Mansalva",
              fontSize: 170,
              lineHeight: 1,
              marginTop: 10,
              color: spec.titleStyle === "solid" ? accent : ALMOST_CLEAR,
              ...(spec.titleStyle === "solid" ? {} : { WebkitTextStroke: `5px ${accent}` }),
              transform: "rotate(-4deg)",
            }}
          >
            {spec.number}
          </div>
        )}
      </div>
      <div style={{ display: "flex", justifyContent: "center" }}>
        <SignOff partner={spec.partner} accent={BRAND.white} />
      </div>
    </Column>
  );
}

function EventPoster({ spec, width }: { spec: DesignSpec; width: number }) {
  const accent = spec.yellow ? BRAND.accent : BRAND.white;
  return (
    <Column>
      <MetaRow items={spec.meta ?? ["COMMUNITY RUN", BRAND_HANDLE.toUpperCase()]} />
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 36 }}>
        <Title text={spec.title} style={spec.titleStyle} max={260} width={width - 2 * MARGIN} />
        {spec.pill && <Pill text={spec.pill} color={accent} />}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 34 }}>
        {spec.details && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {spec.details.map((d, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                  gap: 30,
                  borderTop: i ? "none" : `2px solid rgba(255,255,255,0.6)`,
                  paddingTop: i ? 0 : 22,
                  fontFamily: "Poppins",
                  fontSize: 30,
                  color: BRAND.white,
                  textTransform: "uppercase",
                }}
              >
                <span style={{ fontWeight: 700, letterSpacing: 1 }}>{d.label}</span>
                <span style={{ textAlign: "right" }}>{d.value}</span>
              </div>
            ))}
          </div>
        )}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <SignOff partner={spec.partner} accent={spec.pill ? BRAND.white : accent} />
          <span style={{ fontFamily: "Poppins", fontSize: 24, color: BRAND.white, textTransform: "uppercase", letterSpacing: 1 }}>
            {BRAND_SITE}
          </span>
        </div>
      </div>
    </Column>
  );
}

function Lineup({ spec, width }: { spec: DesignSpec; width: number }) {
  const accent = spec.yellow ? BRAND.accent : BRAND.white;
  const items = spec.items ?? [];
  const story = spec.format === "story";
  return (
    <Column>
      <MetaRow items={spec.meta ?? ["YRC MUNICH", BRAND_HANDLE.toUpperCase()]} />
      <div style={{ display: "flex", flexDirection: "column", gap: story ? 90 : 64 }}>
        <Title text={spec.title} style={spec.titleStyle} max={200} width={width - 2 * MARGIN} align="left" />
        <div style={{ display: "flex", flexDirection: "column", gap: story ? 34 : items.length > 4 ? 18 : 26 }}>
          {items.map((item, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 30 }}>
              <div
                style={{
                  display: "flex",
                  width: 230,
                  fontFamily: "Mansalva",
                  fontSize: 64,
                  lineHeight: 1,
                  color: i === 0 ? accent : BRAND.white,
                }}
              >
                {item.day}
              </div>
              <div style={{ display: "flex", flexDirection: "column", fontFamily: "Poppins", color: BRAND.white }}>
                <span style={{ fontSize: 34, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1 }}>{item.title}</span>
                {item.place && <span style={{ fontSize: 26, opacity: 0.8 }}>{item.place}</span>}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <SignOff partner={spec.partner} accent={BRAND.white} />
        <span style={{ fontFamily: "Poppins", fontSize: 24, color: BRAND.white, textTransform: "uppercase", letterSpacing: 1 }}>
          {BRAND_SITE}
        </span>
      </div>
    </Column>
  );
}

function Announcement({ spec, width }: { spec: DesignSpec; width: number }) {
  const ink = spec.paper ? BRAND.ink : BRAND.white;
  return (
    <Column>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontFamily: "Poppins", fontSize: 26, letterSpacing: 2, color: ink, textTransform: "uppercase" }}>
          {spec.kicker ?? "News"}
        </span>
        <div style={{ display: "flex", gap: 14 }}>
          {[0, 1, 2].map((i) => (
            <Sun key={i} size={44} color={ink} />
          ))}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 44 }}>
        <Title text={spec.title} style={spec.titleStyle} max={230} width={width - 2 * MARGIN} align="left" color={ink} />
        {spec.highlight && (
          <div style={{ display: "flex" }}>
            <div
              style={{
                display: "flex",
                background: spec.yellow ? BRAND.accent : ink,
                color: spec.yellow || !spec.paper ? BRAND.ink : BRAND.white,
                padding: "14px 30px",
                fontFamily: "Poppins",
                fontWeight: 700,
                fontSize: 40,
                textTransform: "uppercase",
                letterSpacing: 1,
                transform: "rotate(-3deg)",
              }}
            >
              {spec.highlight}
            </div>
          </div>
        )}
        {spec.text && (
          <div style={{ display: "flex", fontFamily: "Poppins", fontSize: 32, lineHeight: 1.4, color: ink, maxWidth: width - 2 * MARGIN }}>
            {spec.text}
          </div>
        )}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <SignOff partner={spec.partner} color={ink} accent={spec.yellow && !spec.highlight ? BRAND.accent : ink} />
        <span style={{ fontFamily: "Poppins", fontSize: 24, color: ink, textTransform: "uppercase", letterSpacing: 1 }}>
          {BRAND_SITE}
        </span>
      </div>
    </Column>
  );
}

const BODIES = {
  "photo-title": PhotoTitle,
  "event-poster": EventPoster,
  lineup: Lineup,
  announcement: Announcement,
} as const;

/** The design as a PNG response (1080 wide; the format sets the height). */
export async function renderDesign(spec: DesignSpec, init: { headers?: Record<string, string> } = {}): Promise<ImageResponse> {
  const { width, height } = BRAND_FORMATS[spec.format];
  const Body = BODIES[spec.template];
  const photo = spec.photo ? await photoFor(spec.photo, width, height) : undefined;
  return new ImageResponse(
    (
      <div style={{ width, height, display: "flex", position: "relative", background: BRAND.ink }}>
        <Backdrop spec={spec} photo={photo} width={width} height={height} />
        <Frame spec={spec} width={width} height={height}>
          <Body spec={spec} width={width} />
        </Frame>
      </div>
    ),
    { width, height, fonts: loadFonts(), headers: init.headers },
  );
}

/** The design as PNG bytes (to save it to the media library). */
export async function renderDesignPng(spec: DesignSpec): Promise<Uint8Array> {
  const response = await renderDesign(spec);
  return new Uint8Array(await response.arrayBuffer());
}
