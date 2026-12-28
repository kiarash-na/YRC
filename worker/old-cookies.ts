/**
 * Browsers still send the cookies of the old sign-in (`sb-…`), up to 400 days.
 * They are taken back on the first answer that comes from the Worker.
 */
export function dropOldCookies(request: Request, response: Response): Response {
  const cookies = request.headers.get("cookie");
  if (!cookies?.includes("sb-")) return response;
  const old = cookies
    .split(";")
    .map((part) => part.trim().split("=")[0])
    .filter((name) => /^sb-[\w.-]+$/.test(name));
  if (!old.length) return response;
  const answer = new Response(response.body, response);
  for (const name of old) answer.headers.append("set-cookie", `${name}=; Path=/; Max-Age=0; Secure; SameSite=Lax`);
  return answer;
}
