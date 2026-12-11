import type { AiId } from "./types.ts";

export const AIS: { id: AiId; label: string; short: string; web: boolean }[] = [
  { id: "chatgpt", label: "ChatGPT", short: "ChatGPT", web: true },
  { id: "claude", label: "Claude", short: "Claude", web: true },
  { id: "claude-code", label: "Claude Code", short: "Claude Code", web: false },
  // Cursor was renamed Grok Build; its docs and deep link still use the cursor:// scheme.
  { id: "grok-build", label: "Grok Build (Cursor)", short: "Grok Build", web: false },
  { id: "vscode", label: "VS Code", short: "VS Code", web: false },
  { id: "gemini-cli", label: "Gemini CLI", short: "Gemini CLI", web: false },
  { id: "codex", label: "Codex", short: "Codex", web: false },
];

export const aiById = (id: string) => AIS.find((a) => a.id === id);

export const NICHES = ["business", "marketing", "sales", "design", "development", "data", "productivity"] as const;

/** The "what will you use it for?" question when you add an AI, one answer per niche. */
export const USES: { niche: (typeof NICHES)[number]; label: string; hint: string }[] = [
  { niche: "sales", label: "Win clients", hint: "Leads, CRM, follow-ups" },
  { niche: "marketing", label: "Get found", hint: "Social, ads, email, SEO" },
  { niche: "design", label: "Make pictures and video", hint: "Graphics, video, audio" },
  { niche: "business", label: "Money and admin", hint: "Payments, invoices, shop" },
  { niche: "productivity", label: "Organise my work", hint: "Docs, tasks, meetings" },
  { niche: "data", label: "Research and numbers", hint: "Reports, analytics, search" },
  { niche: "development", label: "Build sites and apps", hint: "Code, websites, deploys" },
];

export const NICHE_BLURB: Record<string, string> = {
  business: "Invoices, payments and the paperwork around them, handled by asking your AI.",
  marketing: "Emails, social posts, websites and SEO, done from the chat you already use.",
  sales: "Customers, leads and conversations, looked up and answered faster.",
  design: "Graphics and design files your AI can read, make and turn into code.",
  development: "Docs, databases, errors and browsers wired into your coding agent.",
  data: "Datasets, models and SQL your AI can search and query.",
  productivity: "Docs, tasks and files, kept in order without switching apps.",
};
export const nicheLabel = (n: string) => n[0].toUpperCase() + n.slice(1);
