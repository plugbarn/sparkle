import { createClient } from "@supabase/supabase-js";
import { callTool, INSTRUCTIONS, TOOLS, type Caller } from "@/lib/mcp";
import { db, hasDb } from "@/lib/db";
import { limited } from "@/lib/rate";
import { SITE_URL } from "@/lib/site";

// Remote MCP server (Streamable HTTP, stateless, JSON responses). Sign-in is Supabase Auth's OAuth 2.1 server.
export const dynamic = "force-dynamic";
const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const ISSUER = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`;
const METADATA = `${SITE_URL}/.well-known/oauth-protected-resource/mcp`;

const unauthorized = (why: string) =>
  Response.json({ error: "unauthorized", error_description: why }, {
    status: 401,
    headers: { "WWW-Authenticate": `Bearer resource_metadata="${METADATA}"` },
  });
const rpc = (id: unknown, body: { result?: unknown; error?: { code: number; message: string } }) => Response.json({ jsonrpc: "2.0", id, ...body });

async function caller(req: Request): Promise<Caller | string> {
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return "Sign in to PlugBarn first.";
  // checks the signature against the project's public keys (ES256) and the expiry
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { data, error } = await sb.auth.getClaims(token).catch(() => ({ data: null, error: true })); // malformed tokens throw
  const c = data?.claims as Record<string, unknown> | undefined;
  const aud = c && (Array.isArray(c.aud) ? c.aud : [c.aud]);
  if (error || !c || c.iss !== ISSUER || !aud?.includes("authenticated") || typeof c.sub !== "string") return "Token is not valid. Connect again.";
  return { userId: c.sub, clientId: typeof c.client_id === "string" ? c.client_id : undefined };
}

export async function POST(req: Request) {
  if (!hasDb() || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return Response.json({ error: "Sparkle is off." }, { status: 503 });
  const who = await caller(req);
  if (typeof who === "string") return unauthorized(who);
  // before the last_seen write, so calls over the limit don't reach the database
  if (limited(`mcp:${who.userId}`, 120, 60_000)) return Response.json({ error: "Too many requests. Wait a minute." }, { status: 429 });
  if (who.clientId) {
    // Disconnect deletes the row, so an already-issued token stops working right away
    const { data: con } = await db().from("user_connections").update({ last_seen: new Date().toISOString() }).eq("user_id", who.userId).eq("client_id", who.clientId).select("id");
    if (!con?.length) return unauthorized("This app was disconnected from PlugBarn. Connect again.");
  }

  const msg = await req.json().catch(() => null);
  if (!msg || Array.isArray(msg) || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return rpc(null, { error: { code: -32600, message: "Invalid request" } });
  if (msg.id === undefined) return new Response(null, { status: 202 }); // notification

  switch (msg.method) {
    case "initialize": {
      const asked = msg.params?.protocolVersion;
      return rpc(msg.id, {
        result: {
          protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "sparkle", title: "Sparkle by PlugBarn", version: "1.0.0" },
          instructions: INSTRUCTIONS,
        },
      });
    }
    case "ping":
      return rpc(msg.id, { result: {} });
    case "tools/list":
      return rpc(msg.id, { result: { tools: TOOLS } });
    case "tools/call": {
      const name = msg.params?.name;
      if (!TOOLS.some((t) => t.name === name)) return rpc(msg.id, { error: { code: -32602, message: `Unknown tool: ${name}` } });
      try {
        return rpc(msg.id, { result: await callTool(name, msg.params?.arguments ?? {}, who) });
      } catch {
        return rpc(msg.id, { result: { content: [{ type: "text", text: "PlugBarn had a problem. Try again." }], isError: true } });
      }
    }
  }
  return rpc(msg.id, { error: { code: -32601, message: `Method not found: ${msg.method}` } });
}

export async function GET() {
  return new Response("Sparkle, the PlugBarn MCP connector. Add https://plugbarn.com/mcp as a custom connector in your AI.", { status: 405, headers: { Allow: "POST" } });
}
