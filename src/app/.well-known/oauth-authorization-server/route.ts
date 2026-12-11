// Older MCP clients look for the sign-in server's metadata on our own domain; pass Supabase's through.
export const revalidate = 3600;
export async function GET() {
  const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/.well-known/oauth-authorization-server/auth/v1`, { next: { revalidate: 3600 } });
  return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
}
