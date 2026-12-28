import type { JWTVerifyGetKey } from "jose";

import { SERVER } from "@/db/access";
import { outbox } from "@/db/mail";
import { isTestPerson, testPeople } from "@/db/test-people";
import { startSessionFor } from "@/lib/sign-in";

import { throughAccess } from "./access-identity";

/**
 * /test: the outbox, and signing in as an invented person. worker/index.ts
 * leaves this file out of a build of `main`; the test version asks for
 * Cloudflare's login first.
 */

const text = (value: unknown) => String(value ?? "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const notFound = () => new Response("Not found", { status: 404 });

const page = (title: string, body: string) =>
  new Response(
    `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>${title}</title>
<style>body{font:16px/1.5 system-ui;max-width:48rem;margin:2rem auto;padding:0 1rem;overflow-wrap:anywhere}button{font:inherit;padding:.4rem .8rem}li{margin:.5rem 0}pre{white-space:pre-wrap}</style>
<nav><a href="/test">People</a> · <a href="/test/outbox">Outbox</a> · <a href="/">Site</a></nav><h1>${title}</h1>${body}</html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } },
  );

interface Settings {
  build: string | undefined;
  issuer?: string;
  audience?: string;
  /** Unit tests bring their own. */
  getKey?: JWTVerifyGetKey;
}

/** Null when the address isn't one of these. */
export async function testTools(request: Request, settings: Settings): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/test" && !url.pathname.startsWith("/test/")) return null;
  if (settings.build !== "test" && settings.build !== "local") return notFound();
  if (settings.build === "test" && !(await throughAccess(request, settings, settings.getKey))) return notFound();

  if (request.method === "POST" && url.pathname === "/test/sign-in") {
    // Only from the page below, not from a form on another site.
    if (request.headers.get("origin") !== url.origin) return notFound();
    const id = String((await request.formData()).get("id") ?? "");
    if (!(await isTestPerson(SERVER, id))) return notFound();
    const cookies = await startSessionFor(id, request.headers);
    if (!cookies) return page("Not signed in", "<p>This person is blocked.</p>");
    const answer = new Response(null, { status: 303, headers: { location: "/profile", "cache-control": "no-store" } });
    for (const cookie of cookies) answer.headers.append("set-cookie", cookie);
    return answer;
  }
  if (request.method !== "GET") return notFound();

  if (url.pathname === "/test/outbox") {
    const mails = await outbox(SERVER);
    const items = mails.map((mail) => {
      const { text: plain, html } = (mail.message ?? {}) as { text?: string; html?: string };
      return `<li data-kind="${text(mail.kind)}"><b>${text(mail.subject)}</b><br>to ${text(mail.recipients.join(", "))} · ${text(mail.kind)} · ${text(mail.created_at)}
<details><summary>Text</summary><pre>${text(plain ?? html ?? JSON.stringify(mail.message, null, 2)).replace(/https?:\/\/[^\s<]+/g, (link) => `<a href="${link}">${link}</a>`)}</pre></details></li>`;
    });
    return page("Outbox", items.length ? `<p>Mails that weren't sent, because the switch is off.</p><ul>${items.join("")}</ul>` : "<p>No mails.</p>");
  }
  if (url.pathname === "/test") {
    const people = await testPeople(SERVER);
    const items = people.map(
      (p) =>
        `<li><form method="post" action="/test/sign-in"><button name="id" value="${text(p.id)}">Sign in</button> ${text(p.name || "(no name)")} · ${text(p.email)}${p.admin ? " · <b>admin</b>" : ""}${p.blocked ? " · blocked" : ""}</form></li>`,
    );
    return page("Invented people", `<ul>${items.join("")}</ul>`);
  }
  return notFound();
}
