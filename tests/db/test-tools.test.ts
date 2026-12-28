import { generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";

import { SERVER } from "@/db/access";
import { keepMails } from "@/db/mail";
import { resetAuthForTests } from "@/lib/auth";
import { whoIs } from "@/lib/sign-in";

import { testTools } from "../../worker/test-tools";
import { env } from "../helpers/cloudflare-workers";
import { addMember, query, withDatabase } from "../helpers/db";

withDatabase();

const settings = { build: "test", issuer: "https://team.example.test", audience: "aud" };
let mine: Awaited<ReturnType<typeof generateKeyPair>>;
let getKey: never;
beforeAll(async () => {
  env.BETTER_AUTH_SECRET = "a-secret-of-this-test-with-many-letters";
  resetAuthForTests();
  mine = await generateKeyPair("RS256");
  getKey = (async () => mine.publicKey) as never;
});

const token = (more: { aud?: string; iss?: string; exp?: string; key?: CryptoKey; email?: string; name?: string } = {}) =>
  new SignJWT(more.name === undefined ? { email: more.email ?? "somebody@example.test" } : { common_name: more.name })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(more.iss ?? settings.issuer)
    .setAudience(more.aud ?? settings.audience)
    .setExpirationTime(more.exp ?? "1h")
    .sign(more.key ?? mine.privateKey);
const ask = async (path: string, jwt?: string, build: string | undefined = "test", init: RequestInit = {}) =>
  testTools(new Request(`https://yrc.example.test${path}`, { ...init, headers: { ...init.headers, ...(jwt && { "cf-access-jwt-assertion": jwt }) } }), { ...settings, build, getKey });

describe("test tools", () => {
  it("leave every other address alone", async () => {
    for (const path of ["/", "/testing", "/events"]) expect(await ask(path)).toBeNull();
  });

  it("need a valid token of Cloudflare's login", async () => {
    const other = await generateKeyPair("RS256");
    const bad = [undefined, "x", await token({ aud: "other" }), await token({ iss: "https://evil.example" }), await token({ exp: "-1h" }), await token({ key: other.privateKey }), await token({ email: "" }), await token({ name: "" })];
    for (const jwt of bad) expect((await ask("/test", jwt))!.status).toBe(404);
    for (const good of [await token(), await token({ name: "key.access" })]) expect((await ask("/test", good))!.status).toBe(200);
    for (const build of ["main", ""]) expect((await ask("/test", await token(), build))!.status).toBe(404);
  });

  it("show the outbox with working links and no foreign markup", async () => {
    await keepMails(SERVER, [{ kind: "login", recipients: ["a@example.test"], subject: "<b>Hi</b>", message: { text: "Open https://yasrise.run/auth/confirm?token_hash=x&type=signup" } }]);
    const html = await (await ask("/test/outbox", await token()))!.text();
    expect(html).toContain("&#60;b&#62;Hi");
    expect(html).toContain('href="https://yasrise.run/auth/confirm?token_hash=x&#38;type=signup"');
  });

  it("sign in invented people only, and only from their own page", async () => {
    const invented = await addMember("Ada");
    const real = await addMember("Real", { email: "someone@real.example" });
    const post = async (id: string, origin = "https://yrc.example.test") =>
      (await ask("/test/sign-in", await token(), "test", { method: "POST", headers: { origin }, body: new URLSearchParams({ id }) }))!;
    expect((await post(real)).status).toBe(404);
    expect((await post(invented, "https://evil.example")).status).toBe(404);
    const answer = await post(invented);
    expect(answer.status).toBe(303);
    const cookie = answer.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    expect((await whoIs(new Headers({ cookie }))).user?.id).toBe(invented);
    await query(`UPDATE "user" SET banned_until = '2999-01-01T00:00:00.000000Z' WHERE id = ?`, invented);
    expect(await (await post(invented)).text()).toContain("blocked");
  });
});
