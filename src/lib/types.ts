import type { Guard } from "./guard.ts";

export type AiId = "chatgpt" | "claude" | "claude-code" | "grok-build" | "vscode" | "gemini-cli" | "codex";

/** What the service behind it costs. Missing = we have not checked; show "check their site". */
export type Cost = { model: "free" | "free-plan" | "trial" | "paid" | "usage"; price?: string; url?: string };

export type PluginType = "connector" | "plugin" | "skill" | "prompt";

export type Plugin = {
  slug: string;
  name: string;
  maker: string;
  tagline: string;
  description: string;
  type: PluginType;
  niches: string[];
  tasks: string[];
  ais: AiId[];
  official: boolean;
  /** Official remote MCP endpoint. Present = "Works in the browser". */
  remote?: { url: string; transport: "http" | "sse" };
  /** Runs on the user's machine (npx / uvx). */
  local?: { command: string; args: string[]; env?: Record<string, string> };
  /** Free skill (the SKILL.md text) or free prompt. Paid ones are delivered by the seller, never stored here. */
  content?: string;
  /** Honest per-AI caveats, e.g. a paid plan. */
  requirements?: Partial<Record<AiId, string>>;
  useCases: string[];
  faq: { q: string; a: string }[];
  homepage: string;
  repo?: string;
  /** public numbers from GitHub / npm / PyPI (scripts/metrics.mjs) */
  /** logo in our own storage (scripts/logos.mjs, or uploaded with a submission) */
  logo?: string;
  /** A set of skills that lives in a GitHub repo (scripts/github-skills.mjs). */
  pack?: { repo: string; skills: string[]; scripts: boolean; marketplace?: { name: string; plugins: string[] } };
  metrics?: { stars?: number; pushedAt?: string; downloads?: number; downloadsFrom?: "npm" | "pypi"; at: string };
  /** Our affiliate link for the service behind the plugin (FTC: always labelled). */
  affiliateUrl?: string;
  cost?: Cost;
  /** 0 = free. USD. */
  price: number;
  checkoutUrl?: string;
  featuredUntil?: string;
  checkedAt: string;
  createdAt: string;
  /** PlugBarn Guard: the pinned release of a local server. */
  guard?: Guard;
};

export type Stats = Record<string, { total: number; last30: number; worked?: number; failed?: number }>;
