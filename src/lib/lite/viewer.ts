import "server-only";
import { cache } from "react";
import { getCurrentUser } from "@/lib/auth/session";
import { getParticipant } from "./participants";

/**
 * Who is looking at a public Lite page: a signed-out visitor, someone signed in who hasn't joined,
 * or a participant. Public pages guard nothing with this; it only decides what they offer.
 * Worked out once per request.
 */
export type LiteViewer = { kind: "visitor"; id: null } | { kind: "unjoined"; id: string } | { kind: "participant"; id: string };
export type ViewerKind = LiteViewer["kind"];

export const liteViewer = cache(async (): Promise<LiteViewer> => {
  const user = await getCurrentUser();
  if (!user) return { kind: "visitor", id: null };
  return (await getParticipant(user.id)) ? { kind: "participant", id: user.id } : { kind: "unjoined", id: user.id };
});
