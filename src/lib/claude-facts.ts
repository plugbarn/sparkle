/** Facts about Claude connectors, from Anthropic's help pages (read 2026-12-10). Keep CHECKED true when you re-read them. */
export const CLAUDE_HELP = {
  use: "https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities",
  custom: "https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp",
  directory: "https://claude.ai/connectors",
};
export const CHECKED = "2026-12-10";
export const CHECKED_LABEL = "December 10, 2026";

/** Google's own connectors that Claude has built in: added from Claude's directory, not by address.
 *  Read 2026-12-11 at claude.com/docs/connectors/google/gmail and /calendar. Both read-only; Pro, Max, Ultra, Team, Enterprise. */
export const CLAUDE_BUILTIN: Record<string, { doc: string; faq: { q: string; a: string } }> = {
  gmail: {
    doc: "https://claude.com/docs/connectors/google/gmail",
    faq: { q: "Can Claude send email from Gmail?", a: "No. Anthropic's Gmail connector lets Claude search and read your mail and answer with links to the emails, but it can't create, send or change emails (Anthropic's docs, read December 11, 2026)." },
  },
  "google-calendar": {
    doc: "https://claude.com/docs/connectors/google/calendar",
    faq: { q: "Can Claude add events to Google Calendar?", a: "No. Anthropic's Google Calendar connector lets Claude read your calendar, but it can't create, change or delete events or send invitations (Anthropic's docs, read December 11, 2026)." },
  },
};
export const BUILTIN_REQ = "You need Claude Pro, Max, Ultra, Team or Enterprise. On Team and Enterprise an owner turns it on for the organization first.";
