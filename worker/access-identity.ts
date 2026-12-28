import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

let keys: JWTVerifyGetKey | undefined;

/**
 * Whether a request came through Cloudflare's login. The token Access adds is
 * checked here, because the plain email header can be sent by anyone.
 */
export async function throughAccess(
  request: Request,
  settings: { issuer?: string; audience?: string },
  getKey?: JWTVerifyGetKey,
): Promise<boolean> {
  const token = request.headers.get("cf-access-jwt-assertion");
  const { issuer, audience } = settings;
  if (!token || !issuer || !audience) return false;
  try {
    keys ??= createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer));
    const { payload } = await jwtVerify(token, getKey ?? keys, { issuer, audience, algorithms: ["RS256"], requiredClaims: ["exp"] });
    return typeof payload.email === "string" && payload.email !== "";
  } catch {
    return false;
  }
}
