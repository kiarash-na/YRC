import { cache } from "react";
import { headers } from "next/headers";

import { member, type Member } from "@/db/access";
import { whoIs, type SignedIn } from "@/lib/sign-in";

/** The signed-in member of this request, or null. Asked once per request. */
export const currentMember = cache(async (): Promise<(SignedIn & { as: Member }) | null> => {
  const { user } = await whoIs(await headers());
  return user && { ...user, as: member(user.id) };
});
