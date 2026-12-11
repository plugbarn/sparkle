# Sparkle by PlugBarn

Sparkle is the MCP connector of [PlugBarn](https://plugbarn.com), a free catalog of connectors (MCP servers), skills and prompts for ChatGPT, Claude and coding AIs. Add Sparkle to your AI and it can search the catalog, give you the install steps for your AI, keep your PlugBarn list, and save what you have installed to your PlugBarn account.

This repository is the source code that runs at `https://plugbarn.com/mcp`, published so you can check what the connector does before you sign in.

## Tools

| Tool | What it does | Changes data |
|---|---|---|
| `search_plugins` | Finds connectors, skills and prompts for a job ("send invoices"). Optional filter by AI and kind. | No |
| `get_install` | Exact install steps for one plugin in one AI. Local servers use the version pinned by PlugBarn Guard. | No |
| `my_ais` | The AIs you added on PlugBarn and the apps connected to your account. | No |
| `my_plugins` | Plugins you installed through PlugBarn or that an AI reported. | No |
| `my_set` | Your PlugBarn list (what you pressed Connect on) and what to do next. | No |
| `add_to_set` | Adds a plugin to your PlugBarn list (up to 20). | Yes, your list |
| `remove_from_set` | Removes a plugin from your PlugBarn list. | Yes, your list |
| `report_installed` | Saves the connectors this AI has working, only when you ask. Replaces the last list for that AI. | Yes, your installs |

Every tool reads or changes only PlugBarn's own data. Sparkle never runs code on your computer and never installs anything by itself. Its instructions tell the AI to say what it will install and from where, and to wait for your yes.

## Connect it

Address: `https://plugbarn.com/mcp` (Streamable HTTP, OAuth sign-in with your PlugBarn account).

- **Claude**: Customize → Connectors → Add custom connector, paste the address, then Connect and Allow.
- **ChatGPT** (Plus, Pro, Business or Enterprise): Settings → Apps, turn on Developer mode under Advanced settings, press Create, name it Sparkle and paste the address.
- **Claude Code**: `claude mcp add --scope user --transport http sparkle https://plugbarn.com/mcp`, then `/mcp` to sign in.
- **Codex**: `codex mcp add sparkle --url https://plugbarn.com/mcp`
- **Gemini CLI**: `gemini mcp add --transport http sparkle https://plugbarn.com/mcp`
- **VS Code** (`.vscode/mcp.json`): `{ "servers": { "sparkle": { "type": "http", "url": "https://plugbarn.com/mcp" } } }`
- **Grok Build / Cursor** (`.cursor/mcp.json`): `{ "mcpServers": { "sparkle": { "url": "https://plugbarn.com/mcp" } } }`

Step-by-step pages for each AI: [plugbarn.com/account#connect](https://plugbarn.com/account#connect).

## How sign-in works

1. Your AI app calls `/mcp` and gets a 401 that points to `/.well-known/oauth-protected-resource/mcp` (RFC 9728).
2. That names PlugBarn's sign-in server, Supabase Auth's OAuth 2.1 server. The app registers and sends you to sign in.
3. PlugBarn shows a consent page (`app/oauth/consent`) with the app's name and where Allow sends you. It warns when that address doesn't fit the AI the app says it is.
4. On Allow, PlugBarn remembers the link between the app and one of your AIs (`user_connections`).
5. Every `/mcp` call checks the token's signature, issuer, audience and expiry. For a token issued to an AI app, it also checks the app is still linked: disconnecting the app on plugbarn.com deletes the link and revokes the grant, so that token stops working at once.

Each signed-in user gets up to 120 calls a minute (counted in the server's memory).

## What data it stores

Sparkle reads and writes three tables, all tied to your PlugBarn account and deleted right away when you delete your account (`on delete cascade`; copies in providers' logs and backups are gone within 30 days):

- `user_prefs`: your PlugBarn list (plugin slugs) and the AIs you added (a name you chose and the AI kind).
- `user_installs`: which plugins are installed in which of your AIs, and whether you installed them through the site or an AI reported them, with the time.
- `user_connections`: each AI app you allowed: its OAuth client id, the name it registered with, which of your AIs it is, when you connected and when it last called.

It does not see your chats, files or the other connectors' data. The `servers` list you approve for `report_installed` is matched against the catalog; names that aren't in the catalog are returned to the AI and not saved. Your sign-in runs on Supabase Auth. The AI app you connect gets your PlugBarn name and email from the sign-in, as the consent page says. More in the [PlugBarn privacy policy](https://plugbarn.com/privacy).

## What is in this repository

`src/` is a copy of the files from the PlugBarn site that make up Sparkle, at the same paths as in the site:

- `src/app/mcp/route.ts`: the MCP endpoint (JSON-RPC over HTTP, token check, rate limit).
- `src/lib/mcp.ts`: the tools and the instructions the AI gets.
- `src/app/.well-known/*`, `src/lib/oauth-meta.ts`: sign-in metadata.
- `src/app/oauth/consent`, `src/components/ConsentForm.tsx`, `src/app/api/oauth/*`: the Allow / Deny page and disconnect.
- `src/lib/*`: catalog search, install steps, PlugBarn Guard version pinning, your list.
- `src/supabase/migrations/*`: the tables above and their row-level security.

Not included: the rest of the website, its UI components (`MyBoard`, `AiPlate`), the catalog data, and the admin tools. So `src/` doesn't build on its own; it is here to read and review.

`src/` is never edited by hand. The site is the source of truth, and `node sync.mjs <path to the site>` copies these files again and refuses to finish if anything looks like a secret (keys, tokens, connection strings). Settings come only from environment variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_CONTACT_EMAIL`, `NEXT_PUBLIC_FEATURED_URL`. It runs on Next.js 16 with `@supabase/supabase-js` 2.117 and `@supabase/ssr` 0.12.

## Security and support

Found a security problem? Email hello@plugbarn.com. See [SECURITY.md](SECURITY.md).

Support: hello@plugbarn.com · [Privacy](https://plugbarn.com/privacy) · [Terms](https://plugbarn.com/terms)

## License

[MIT](LICENSE). The names PlugBarn and Sparkle by PlugBarn and the logos are not covered by the license; see [TRADEMARKS.md](TRADEMARKS.md).

Sparkle and PlugBarn are not made by, endorsed by or affiliated with Anthropic, OpenAI, Google, Microsoft, xAI, Anysphere or the makers of the plugins in the catalog. Claude, ChatGPT, Codex, Gemini, VS Code, Grok, Cursor and all plugin names are trademarks of their owners, used only to say which product an install is for. Brand owners: hello@plugbarn.com.
