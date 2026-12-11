import { z } from "zod";
import { authClient, currentUser } from "@/lib/auth";
import { db, hasDb } from "@/lib/db";
import { sameOrigin } from "@/lib/site";

/** Disconnect an AI app: revoke its sign-in (Supabase ends its sessions) and forget the link. */
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (!sameOrigin(origin)) return Response.json({ error: "Bad origin." }, { status: 403 });
  const u = await currentUser();
  if (!u) return Response.json({ error: "Sign in first." }, { status: 401 });
  const b = z.object({ client: z.string().uuid() }).safeParse(await req.json().catch(() => null));
  if (!b.success) return Response.json({ error: "Bad request." }, { status: 400 });
  const { error } = await (await authClient()).auth.oauth.revokeGrant({ clientId: b.data.client });
  if (error && error.status !== 404) return Response.json({ error: "Could not disconnect. Try again." }, { status: 500 });
  if (hasDb()) await db().from("user_connections").delete().eq("user_id", u.id).eq("client_id", b.data.client);
  return Response.json({ ok: true });
}
