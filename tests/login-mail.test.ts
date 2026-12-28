import { createHash } from "node:crypto";
import { expect, it } from "vitest";

import { loginMail } from "@/lib/login-mail";

// Made once with the old sender (supabase/functions/send-auth-email and its
// package versions) for this address.
it.each([
  ["login", "Your YRC login link", "4ee96acd621c50788a4158891b065734e037dbf06940ebf1146fa494882db4cf"],
  ["signup", "Confirm your YRC account", "57ec165cf78986cfc08e1ae93250819341244e6198d1fa8c59789d1e30403246"],
] as const)("the %s mail is the old one, letter by letter", (kind, subject, sum) => {
  const mail = loginMail(kind, "https://x.test/URL?a=1&b=2");
  expect(mail.subject).toBe(subject);
  expect(createHash("sha256").update(mail.html + mail.text).digest("hex")).toBe(sum);
});
