import { SITE_URL } from "./site";

/** RFC 9728: tells MCP clients which server signs people in for /mcp. */
export const protectedResource = () =>
  Response.json(
    {
      resource: `${SITE_URL}/mcp`,
      authorization_servers: [`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`],
      scopes_supported: ["openid", "email", "profile"],
      bearer_methods_supported: ["header"],
      resource_name: "PlugBarn",
      resource_documentation: `${SITE_URL}/account#connect`,
    },
    { headers: { "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" } },
  );
