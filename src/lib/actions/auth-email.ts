"use server";

import { headers } from "next/headers";

import { safeNext } from "@/lib/safe-next";
import { requestLoginLink, type SendLoginEmailResult } from "@/lib/sign-in";

/**
 * Mails a login link (/auth/confirm). The account is made on first use.
 * `token` is the answer of the bot check in the form.
 */
export async function sendLoginEmail(email: string, next?: string, token?: string): Promise<SendLoginEmailResult> {
  return requestLoginLink(String(email), safeNext(next), token ?? null, await headers());
}
