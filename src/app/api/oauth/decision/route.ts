import { z } from "zod";
import { authClient, currentUser } from "@/lib/auth";
import { db, hasDb } from "@/lib/db";
import { sameOrigin } from "@/lib/site";
import { parseInstances, nextName, MAX_INSTANCES } from "@/lib/instances";
import type { AiId } from "@/lib/types";
import { aiById } from "@/lib/ais";

const Body = z.object({
  id: z.string().regex(/^[\w-]{8,100}$/),
  decision: z.enum(["allow", "deny"]),
  instance: z.string().max(80).optional(),
});

/** Allow or deny an AI app's request; on allow, remember which of your AIs it is. */
export async function POST(req: Request) {
  // same-site only; sb-* cookies are SameSite=Lax as well
  const origin = req.headers.get("origin");
  if (!sameOrigin(origin)) return Response.json({ error: "Bad origin." }, { status: 403 });
  const u = await currentUser();
  if (!u) return Response.json({ error: "Sign in first." }, { status: 401 });
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return Response.json({ error: "Bad request." }, { status: 400 });

  const auth = (await authClient()).auth.oauth;
  const details = await auth.getAuthorizationDetails(b.data.id);
  if (details.error || !details.data || !("authorization_id" in details.data)) return Response.json({ error: "This request has expired. Start again from your AI app." }, { status: 410 });
  const client = details.data.client;

  if (b.data.decision === "deny") {
    const { data, error } = await auth.denyAuthorization(b.data.id);
    return error ? Response.json({ error: "Could not send your answer." }, { status: 500 }) : Response.json({ redirect: data.redirect_url });
  }

  const { data, error } = await auth.approveAuthorization(b.data.id);
  if (error) return Response.json({ error: "Could not connect. Try again." }, { status: 500 });

  if (hasDb()) {
    const prefs = (await db().from("user_prefs").select("instances, active_ai").eq("user_id", u.id).maybeSingle()).data;
    const list = parseInstances(prefs?.instances);
    let instanceId = list.find((i) => i.id === b.data.instance)?.id;
    const want = b.data.instance?.startsWith("new:") ? (b.data.instance.slice(4) as AiId) : undefined;
    const kind = want && aiById(want) ? want : undefined; // the page checked the return address; never guess from the app's own name here
    if (!instanceId && kind && list.length < MAX_INSTANCES) {
      const inst = { id: crypto.randomUUID(), ai: kind, name: nextName(list, kind) };
      await db().from("user_prefs").upsert({ user_id: u.id, instances: [...list, inst], active_ai: prefs?.active_ai ?? inst.id, updated_at: new Date().toISOString() });
      instanceId = inst.id;
    }
    // "other": an app you didn't link to one of your AIs (the column is NOT NULL); readers show it as a plain "AI"
    const ai = list.find((i) => i.id === instanceId)?.ai ?? kind ?? "other";
    await db().from("user_connections").upsert(
      { user_id: u.id, client_id: client.id, client_name: client.name, ai, instance_id: instanceId ?? null, connected_at: new Date().toISOString() },
      { onConflict: "user_id,client_id" },
    );
  }
  return Response.json({ redirect: data.redirect_url });
}
