import { expect, it } from "vitest";

import { dropOldCookies } from "../worker/old-cookies";

const ask = (cookie?: string) => new Request("https://yasrise.run/", { headers: cookie ? { cookie } : {} });

it("takes the cookies of the old sign-in back, and only those", () => {
  const answer = dropOldCookies(ask("sb-abc-auth-token.0=x; yrc.session_token=y; sb-abc-auth-token.1=z"), new Response("page"));
  expect(answer.headers.getSetCookie()).toEqual([
    "sb-abc-auth-token.0=; Path=/; Max-Age=0; Secure; SameSite=Lax",
    "sb-abc-auth-token.1=; Path=/; Max-Age=0; Secure; SameSite=Lax",
  ]);
});

it("leaves every other answer as it is", () => {
  const page = new Response("page");
  expect(dropOldCookies(ask(), page)).toBe(page);
  expect(dropOldCookies(ask("yrc.session_token=y; note=sb-1"), page)).toBe(page);
});
