/**
 * Who asks. Every function in src/db/ that returns or changes something not
 * public takes one of these first and checks it itself; docs/parity.md lists
 * which rule of the old database each check replaces.
 */
export interface Member {
  kind: "member";
  /** Always from the session, never from the request. */
  id: string;
}
export interface Admin {
  kind: "admin";
  id: string;
}
/** The site's own work: jobs, the Strava callback, sign-up. */
export interface Server {
  kind: "server";
  id: null;
}
export type Actor = Member | Admin | Server;

export const SERVER: Server = { kind: "server", id: null };
export const member = (id: string): Member => ({ kind: "member", id });

export class NotAllowed extends Error {
  constructor() {
    super("Not allowed");
    this.name = "NotAllowed";
  }
}

/** Only an admin or the site itself. */
export function onlyAdmin(actor: Actor | null | undefined): asserts actor is Admin | Server {
  if (actor?.kind !== "admin" && actor?.kind !== "server") throw new NotAllowed();
}

/** Only the site itself: keys and sign-in. */
export function onlyServer(actor: Actor | null | undefined): asserts actor is Server {
  if (actor?.kind !== "server") throw new NotAllowed();
}

/** A member may see their own rows, an admin everybody's. */
export function ownOrAdmin(actor: Actor | null | undefined, profileId: string): void {
  if (actor?.kind === "member" && actor.id === profileId) return;
  onlyAdmin(actor);
}
