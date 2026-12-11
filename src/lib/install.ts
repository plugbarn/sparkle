import type { AiId, Plugin } from "./types.ts";
import { aiById } from "./ais.ts";
import { pinArgs } from "./guard.ts";
import { BUILTIN_REQ, CLAUDE_BUILTIN, CLAUDE_HELP } from "./claude-facts.ts";
import { claudeOnly } from "./filter.ts";

export type Install = {
  /** deeplink: opens the app. chat: opens a new web chat. copy: copies `copyText`. download: the skill zip. buy: seller's checkout. */
  method: "deeplink" | "chat" | "copy" | "download" | "buy";
  href?: string;
  copyText?: string;
  button: string;
  note: string;
  code: string;
  codeLabel: string;
  steps: string[];
  requirement?: string;
};

const DEFAULT_REQ: Partial<Record<AiId, string>> = {
  chatgpt: "Before you start: you need ChatGPT Plus, Pro, Business or Enterprise, with Developer mode on. The free plan can't add connectors.",
  claude: "Claude: custom connectors work on every plan; the free plan allows one.",
  "vscode": "VS Code: needs GitHub Copilot Chat in Agent mode.",
};

const b64 = (s: string) => (typeof btoa === "function" ? btoa(s) : Buffer.from(s).toString("base64"));

/** The server entry as mcp.json / Cursor expect it (no name inside). */
export function serverConfig(p: Plugin, withType = false): Record<string, unknown> {
  if (p.remote) return withType ? { type: p.remote.transport, url: p.remote.url } : { url: p.remote.url };
  const l = p.local!;
  return { ...(withType ? { type: "stdio" } : {}), command: l.command, args: pinArgs(l, p.guard), ...(l.env ? { env: l.env } : {}) };
}

const localCmd = (p: Plugin) => [p.local!.command, ...pinArgs(p.local!, p.guard)].join(" ");
/** Zorian, 2026-12-11: every message we hand to an AI makes it ask before it installs anything.
 *  One line on what and from where (name, maker, source, keys, paid plan), then "Install it?", nothing run until a yes. */
export const ASK_FIRST = (what: string) =>
  `Before you run anything, tell me in one line what you will install and from where (${what}), then ask "Install it?" and wait for my yes.`;
/** "Notion by Notion, https://mcp.notion.com/mcp, needs a Notion account" style facts for ASK_FIRST. */
export function askWhat(p: Plugin) {
  const keys = Object.keys(p.local?.env ?? {});
  const c = p.cost?.model;
  const paid = c === "paid" ? `, needs a paid ${p.maker} plan` : c === "trial" ? `, has a free trial, then a paid ${p.maker} plan` : c === "usage" ? `, ${p.maker} charges per use` : "";
  // skills and prompts have no remote/local: point at the pack or the PlugBarn page
  const src = p.remote?.url ?? (p.local ? localCmd(p) : p.pack ? `https://github.com/${p.pack.repo}` : `https://plugbarn.com/plugins/${p.slug}`);
  return `${p.name} by ${p.maker}, ${src}${keys.length ? `, needs my ${keys.join(" and ")}` : ""}${paid}`;
}
const envFlags = (p: Plugin, flag: string) =>
  Object.keys(p.local?.env ?? {}).map((k) => `${flag} ${k}=YOUR_${k}`).join(" ");

/** The `claude mcp add` line, user scope so the server works in every folder; the Claude Code card wraps it in a chat message, the set page and PlugBarn's own card reuse it. */
export const claudeCodeCmd = (p: Plugin) =>
  p.remote
    // quoted only when the shell would read ? & * as wildcards or operators (zsh: "no matches found")
    ? `claude mcp add --scope user --transport ${p.remote.transport} ${p.slug} ${/[?&*\s]/.test(p.remote.url) ? `'${p.remote.url}'` : p.remote.url}`
    : `claude mcp add --scope user ${p.slug} ${envFlags(p, "-e")} -- ${localCmd(p)}`.replace(/\s+/g, " ");

/** Beginners use Claude Code in the Claude desktop app, so the main path is a message for its chat, not a terminal. */
export const CC_CHAT_STEPS = [
  "Open Claude Code: the **Code** tab in the Claude desktop app, or `claude` in a terminal.",
  "Paste the message into the chat, send it, and approve it (**Allow** or **Yes**) when Claude asks to run the command.",
];

export function chatPrompt(p: Plugin, ai: AiId): string {
  const where =
    ai === "chatgpt"
      ? "In ChatGPT this is under Settings → Apps (Advanced settings → Developer mode, then Create)."
      : "In Claude this is under Customize → Connectors → Add custom connector.";
  return `Help me connect the ${p.name} MCP connector to ${aiById(ai)!.label}. Its official address is ${p.remote!.url} (made by ${p.maker}). ${where} First tell me in one line what we are adding and from where (${askWhat(p)}) and ask "Add it?". Only after my yes, walk me through it one short step at a time and tell me what I should see on screen after each step.`;
}

/** Where each AI keeps skills (checked 2026-12-09 in Claude Help, Claude Code docs, Codex docs). */
export const SKILL_AIS: AiId[] = ["claude", "claude-code", "codex"];

/** Something the page can show: an MCP to connect, a free skill/prompt to take, or a paid one to buy. */
export const isListable = (p: Plugin) =>
    // a package Guard found gone from npm/PyPI would only fail to install
  p.type === "skill" || p.type === "prompt" ? (p.price > 0 ? !!p.checkoutUrl : !!p.content || !!p.pack?.skills.length) : !!(p.remote || p.local) && p.guard?.status !== "missing";

const money = (n: number) => `$${n % 1 ? n.toFixed(2) : n}`;

/** A GitHub skill pack: Claude Code installs it as a plugin when the repo is a marketplace, otherwise you copy the folders. */
function packInstall(p: Plugin, ai: AiId): Install {
  const pack = p.pack!;
  const m = pack.marketplace;
  const clone = `git clone --depth 1 https://github.com/${pack.repo}.git`;
  const dir = ai === "codex" ? "~/.agents/skills/" : "~/.claude/skills/";
  const app = ai === "codex" ? "codex" : "claude";
  if (ai === "claude-code" && m) {
    const one = m.plugins.length === 1 ? m.plugins[0] : undefined;
    // several plugins: never guess which one; Claude Code's /plugin menu lists them
    const code = one ? `/plugin marketplace add ${pack.repo}\n/plugin install ${one}@${m.name}` : `/plugin marketplace add ${pack.repo}`;
    return {
      method: "copy", copyText: `/plugin marketplace add ${pack.repo}`, button: one ? "Copy the first command" : "Copy the command", note: one ? "Paste it into Claude Code, then run the second one below." : "Paste it into Claude Code, then pick what you want in /plugin.",
      code, codeLabel: "commands",
      steps: [
        `In Claude Code run \`/plugin marketplace add ${pack.repo}\`.`,
        one ? `Run \`/plugin install ${one}@${m.name}\`.` : "Type **/plugin**, open the new marketplace and install the parts you want.",
        "Restart `claude`. Ask for the job, and Claude uses the skill when it fits.",
      ],
    };
  }
  if (ai === "claude-code") {
    const msg = `Install the skills from https://github.com/${pack.repo} for me. ${ASK_FIRST(`the ${p.name} skills by ${p.maker}, https://github.com/${pack.repo}`)} On yes, download them to a temporary folder (for example with \`${clone}\`), show me the list, and copy the ones I pick into ${dir} (each skill is a folder with a SKILL.md inside).`;
    return {
      method: "copy", copyText: msg, button: "Copy message for Claude Code", note: "Paste it into the Claude Code chat. Claude downloads the skills after you approve it.",
      code: msg, codeLabel: "Message for Claude Code",
      steps: [
        ...CC_CHAT_STEPS,
        "Start a new Claude Code chat. Ask for the job, and Claude uses the skill when it fits.",
        `Prefer the terminal? Run \`${clone}\` and copy each skill folder you want into **${dir}**.`,
      ],
    };
  }
  return {
    method: "copy", copyText: clone, button: "Copy the download command", note: "Paste it into your terminal. It downloads the skills from GitHub.",
    code: clone, codeLabel: "download command",
    steps: [
      "Run the command in your terminal. It makes a folder with the skills.",
      `Copy each skill you want (a folder with a SKILL.md inside) into **${dir}**.`,
      `Restart \`${app}\`. Ask for the job, and it uses the skill when it fits.`,
    ],
  };
}

function skillInstall(p: Plugin, ai: AiId): Install {
  if (p.pack) return packInstall(p, ai);
  const paid = p.price > 0;
  const file = paid ? "the skill file the seller sends you" : `**${p.slug}.zip**`;
  const steps =
    ai === "claude"
      ? ["In Claude open **Customize → Skills**.", `Press **Upload skill** and pick ${file}.`, "Turn the skill on. Claude uses it when your request matches."]
      : ai === "claude-code"
        ? [`Unzip ${file} into **~/.claude/skills/**, so you get \`~/.claude/skills/${p.slug}/SKILL.md\`.`, "Restart `claude`.", `Ask for the job, or type **/${p.slug}**.`]
        : [`Unzip ${file} into **~/.agents/skills/**, so you get \`~/.agents/skills/${p.slug}/SKILL.md\`.`, "Restart `codex`.", "Ask for the job; Codex picks the skill when it fits."];
  const requirement = ai === "claude" ? "Claude: skills need Code execution turned on in Settings → Capabilities." : undefined;
  if (paid)
    return { method: "buy", href: p.checkoutUrl, button: `Buy for ${money(p.price)} →`, note: `Opens ${p.maker}'s checkout in a new tab. They send you the skill.`, code: "", codeLabel: "", steps: ["Buy it on the seller's page.", ...steps], requirement };
  return { method: "download", href: `/download/${p.slug}`, button: "Download skill (.zip)", note: "One small zip with the SKILL.md inside.", code: p.content!, codeLabel: "SKILL.md", steps, requirement };
}

function promptInstall(p: Plugin, ai: AiId): Install {
  const label = aiById(ai)!.label;
  const steps = ["Copy the prompt.", `Paste it into a new chat in ${label} and fill in anything in [brackets].`, "Send it."];
  if (p.price > 0)
    return { method: "buy", href: p.checkoutUrl, button: `Buy for ${money(p.price)} →`, note: `Opens ${p.maker}'s checkout in a new tab. They send you the prompt.`, code: "", codeLabel: "", steps: ["Buy it on the seller's page.", ...steps] };
  const chat = ai === "chatgpt" ? "https://chatgpt.com/" : ai === "claude" ? "https://claude.ai/new" : undefined;
  return chat
    ? { method: "chat", href: chat, copyText: p.content, button: `Copy and open ${label} →`, note: "Copies the prompt and opens a new chat. Paste it there.", code: p.content!, codeLabel: "Prompt", steps }
    : { method: "copy", copyText: p.content, button: "Copy prompt", note: `Paste it into ${label}.`, code: p.content!, codeLabel: "Prompt", steps };
}

export function installFor(p: Plugin, ai: AiId): Install {
  if (!p.ais.includes(ai)) throw new Error(`${p.slug} does not support ${ai}`);
  if (p.type === "skill") return skillInstall(p, ai);
  if (p.type === "prompt") return promptInstall(p, ai);
  const label = aiById(ai)!.label;
  const requirement = p.requirements?.[ai] ?? DEFAULT_REQ[ai];
  const name = p.slug;
  const remote = p.remote;

  switch (ai) {
    case "chatgpt": {
      const prompt = chatPrompt(p, ai);
      return {
        method: "chat",
        // Verified 2026-12-09: chatgpt.com/?q= opens a new chat and sends the prompt.
        href: `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`,
        button: "Install in ChatGPT →",
        note: "Opens a new ChatGPT chat that walks you through it. About a minute.",
        code: remote!.url,
        codeLabel: "Connector address",
        steps: [
          "In ChatGPT open **Settings → Apps** and, under Advanced settings, turn on **Developer mode**. It is the setting that lets ChatGPT use apps from outside OpenAI; ChatGPT may show a warning, that's expected.",
          `Press **Create**, name it ${p.name} and paste the address above.`,
          `Sign in to ${p.maker} when asked, then pick it from the **+** menu in a chat.`,
        ],
        requirement,
      };
    }
    case "claude": {
      // built into Claude (Gmail, Google Calendar): Connect from the directory; the address stays as the by-hand route
      if (CLAUDE_BUILTIN[p.slug])
        return {
          method: "deeplink",
          href: "https://claude.ai/customize/connectors",
          button: "Open Claude's connectors →",
          note: `Opens Claude's connector directory. Find ${p.name} there and press Connect.`,
          code: p.remote!.url,
          codeLabel: "Connector address",
          steps: [
            "Open Claude's connector directory with the button above (Customize → Connectors).",
            `Find **${p.name}**, select it and press **Connect**.`,
            `Sign in with Google when asked. To use it in a chat, press **+** under the message box and turn ${p.name} on under Connectors.`,
            "Not in your directory? Press **Add custom connector** in Customize → Connectors and paste the address above.",
          ],
          requirement: BUILTIN_REQ,
        };
      // listed for Claude only (scripts/claude-directory.mjs): its server lets in partner AI apps, so add it from Claude's directory
      if (claudeOnly(p))
        return {
          method: "deeplink",
          href: CLAUDE_HELP.directory,
          button: "Find it in Claude's directory →",
          note: `Opens Claude's connector directory. Search for ${p.name} there and press Connect.`,
          code: p.remote!.url,
          codeLabel: "Connector address",
          steps: [
            "Open Claude's connector directory with the button above (claude.ai/connectors).",
            `Search for **${p.name}** and press **Connect**.`,
            `Sign in to ${p.maker} when asked. It works the same in the Claude desktop app.`,
          ],
          requirement,
        };
      const prompt = chatPrompt(p, ai);
      return {
        method: "chat",
        // claude.ai/new?q= is reported broken on the web since Oct 2025 (anthropics/claude-code#8827),
        // so the button copies the prompt first and the user pastes it if the box is empty.
        href: `https://claude.ai/new?q=${encodeURIComponent(prompt)}`,
        copyText: prompt,
        button: "Install in Claude →",
        note: "Copies a ready-made prompt and opens a new Claude chat. Paste it if the box is empty.",
        code: remote!.url,
        codeLabel: "Connector address",
        steps: [
          "In Claude open **Customize → Connectors**.",
          "Press **Add custom connector**, name it and paste the address above.",
          `Press **Connect** and sign in to ${p.maker}. It works the same in the Claude desktop app.`,
        ],
        requirement,
      };
    }
    case "claude-code": {
      const cmd = claudeCodeCmd(p);
      const keys = Object.keys(p.local?.env ?? {});
      const list = keys.length > 1 ? `${keys.slice(0, -1).join(", ")} and ${keys.at(-1)}` : keys[0];
      const msg = `Add ${p.name} to Claude Code for me. ${ASK_FIRST(askWhat(p))} On yes, run this command: \`${cmd}\`${keys.length ? `. First ask me for my ${list} and put ${keys.length > 1 ? "them" : "it"} in place of the YOUR_ placeholder${keys.length > 1 ? "s" : ""}. Don't repeat my key back to me` : ""}. When it's done, tell me to start a new Claude Code chat and type /mcp${remote ? ` to sign in to ${p.maker} if it asks` : " to check it is connected"}.`;
      return {
        method: "copy",
        copyText: msg,
        button: "Copy message for Claude Code",
        note: `Paste it into the Claude Code chat. Claude runs the install command after you approve it.${keys.length ? " Your key goes into this chat and into Claude Code's settings file on your computer. Rather not paste it in a chat? Use the terminal way in the last step." : ""}`,
        code: msg,
        codeLabel: "Message for Claude Code",
        steps: [
          ...CC_CHAT_STEPS,
          remote ? `Start a new Claude Code chat, type **/mcp**, pick ${p.name} and sign in to ${p.maker} when asked.` : "Start a new Claude Code chat and type **/mcp** to check it is connected.",
          `Prefer the terminal? Run \`${cmd}\`${keys.length ? " with your keys in place of YOUR_…" : ""}, then start \`claude\` and type **/mcp**.`,
        ],
        requirement,
      };
    }
    case "grok-build": {
      const cfg = serverConfig(p);
      // Verified 2026-12-09 at docs.grok.com/build/agents-window/mcp/install-links: name is its own param,
      // config is base64 JSON of the server entry without the name.
      const href = `cursor://anysphere.cursor-deeplink/mcp/install?name=${encodeURIComponent(name)}&config=${encodeURIComponent(b64(JSON.stringify(cfg)))}`;
      const json = JSON.stringify({ mcpServers: { [name]: cfg } }, null, 2);
      return {
        method: "deeplink",
        href,
        button: "Install in Grok Build →",
        note: "Opens Grok Build (Cursor) and asks you to confirm. Nothing installs without your OK.",
        code: json,
        codeLabel: "Or paste into .cursor/mcp.json",
        steps: [
          "Press the button and allow your browser to open Grok Build.",
          "Check the server details and press **Install**.",
          remote ? `Sign in to ${p.maker} when Grok Build asks.` : "Fill in any keys it asks for, then turn the server on.",
        ],
        requirement,
      };
    }
    case "vscode": {
      // Documented (checked 2026-12-10, code.visualstudio.com/api/extension-guides/ai/mcp): vscode:mcp/install?{json}
      // opens the server in VS Code for the user to review and press Install. Nothing installs without that click.
      const entry = { name, ...serverConfig(p, true) };
      const cmd = `code --add-mcp '${JSON.stringify(entry)}'`;
      const json = JSON.stringify({ servers: { [name]: serverConfig(p, true) } }, null, 2);
      return {
        method: "deeplink",
        href: `vscode:mcp/install?${encodeURIComponent(JSON.stringify(entry))}`,
        button: "Install in VS Code →",
        note: "Opens VS Code and shows the server. Check it and press Install.",
        code: json,
        codeLabel: "Or paste into .vscode/mcp.json",
        steps: [
          "Press the button and allow your browser to open VS Code.",
          "Check the server details and press **Install**.",
          remote ? `In **Copilot Chat** (Agent mode) press **Start** on the server and sign in to ${p.maker}.` : "In **Copilot Chat** (Agent mode) press **Start** on the server and fill in any keys it asks for.",
          `No button? Run \`${cmd}\` in a terminal (macOS or Linux), or save the JSON as **.vscode/mcp.json** in your project.`,
        ],
        requirement,
      };
    }
    case "gemini-cli": {
      const cmd = remote
        ? `gemini mcp add --transport ${remote.transport} ${name} ${remote.url}`
        : `gemini mcp add ${envFlags(p, "-e")} ${name} ${localCmd(p)}`.replace(/\s+/g, " ");
      return {
        method: "copy",
        copyText: cmd,
        button: "Copy install command",
        note: "Paste it into your terminal.",
        code: cmd,
        codeLabel: "Terminal command",
        steps: ["Open a terminal.", "Paste the command and press **Enter**.", "Start `gemini` and type **/mcp** to see it listed."],
        requirement,
      };
    }
    case "codex": {
      // `--url` is documented with OAuth flags only; plain `--url` is our best reading (flagged in the plan).
      const cmd = remote
        ? `codex mcp add ${name} --url ${remote.url}`
        : `codex mcp add ${name} ${envFlags(p, "--env")} -- ${localCmd(p)}`.replace(/\s+/g, " ");
      return {
        method: "copy",
        copyText: cmd,
        button: "Copy install command",
        note: "Paste it into your terminal.",
        code: cmd,
        codeLabel: "Terminal command",
        steps: [
          "Open a terminal.",
          "Paste the command and press **Enter**.",
          remote ? "Run `codex mcp login " + name + "` if it asks you to sign in." : "Start `codex` and type **/mcp** to check it.",
        ],
        requirement,
      };
    }
  }
}

/** One sentence that answers "how do I connect X to Y" at the top of an install page (AEO), built from the install data. */
export function directAnswer(p: Plugin, ai: AiId): string | undefined {
  if (p.type === "skill" || p.type === "prompt") return;
  const label = aiById(ai)!.label, n = p.name, url = p.remote?.url;
  const how: Partial<Record<AiId, string | undefined>> = {
    claude: CLAUDE_BUILTIN[p.slug]
      ? `find ${n} in Claude's connector directory (Customize → Connectors) and press Connect`
      : claudeOnly(p)
      ? `open Claude's connector directory (claude.ai/connectors), search for ${n} and press Connect`
      : url && `add it as a custom connector in Customize → Connectors with the address ${url}`,
    chatgpt: url && `turn on Developer mode in Settings → Apps, press Create and paste the address ${url}`,
    "claude-code": `run \`${claudeCodeCmd(p)}\` or paste our ready-made message into Claude Code`,
  };
  let step = how[ai];
  if (!step) {
    const ins = installFor(p, ai);
    const file = ins.codeLabel.match(/\S+\.json/)?.[0];
    step = ins.codeLabel === "Terminal command" ? `run \`${ins.code.trim()}\` in a terminal` : file ? `press the install button on this page, or paste the server into ${file}` : undefined;
  }
  if (!step) return;
  const sign = ai === "claude" && CLAUDE_BUILTIN[p.slug] ? ", then sign in with Google" : p.remote ? `, then sign in to ${p.maker} if it asks` : "";
  const c = p.cost?.model;
  const cost = p.price > 0 ? "" : c === "free" ? " It's free." : c === "free-plan" ? ` The connector is free and ${p.maker} has a free plan.`
    : c === "paid" ? ` The connector is free, but ${p.maker} needs a paid plan.` : c === "trial" ? ` The connector is free; ${p.maker} is paid after a free trial.`
    : c === "usage" ? ` The connector is free; ${p.maker} charges per use.` : "";
  const plan = ai === "chatgpt" ? " You need ChatGPT Plus, Pro, Business or Enterprise." : "";
  return `To connect ${n} to ${label}, ${step}${sign}.${cost}${plan}`;
}

/** Page title for one AI: skills and prompts are used, MCP servers connected. */
export const howTo = (p: Plugin, ai: AiId) =>
  `How to ${p.type === "skill" || p.type === "prompt" ? `use ${p.name} in` : `connect ${p.name} to`} ${aiById(ai)!.label}`;

/** Two AIs with identical steps share one page; the later one points its canonical at the first. */
export function canonicalAi(p: Plugin, ai: AiId): AiId {
  const key = (a: AiId) => JSON.stringify(installFor(p, a).steps);
  const mine = key(ai);
  return p.ais.find((a) => key(a) === mine) ?? ai;
}

/** The page an install page counts as for search. A prompt works the same in every chat, and only Claude and Claude Code load skill files,
 *  so the other per-AI pages for those are near-copies: they point at the plugin page instead (SEO audit F6). */
export function installCanonical(p: Plugin, ai: AiId): string {
  const native = (a: AiId) => a === "claude" || a === "claude-code";
  if (p.type === "prompt" || (p.type === "skill" && !native(ai))) return `/plugins/${p.slug}`;
  const twin = canonicalAi(p, ai);
  // a skill twin on another AI would point at a page that itself points at /plugins: no chains
  return p.type === "skill" && !native(twin) ? `/plugins/${p.slug}` : `/install/${p.slug}/${twin}`;
}

const RUNTIME: Record<string, string> = { npx: "Node.js", uvx: "uv (a Python tool)", docker: "Docker" };

/** Questions people ask about one plugin in one AI, built only from facts we already hold (plan note, where it runs). */
export function aiFaq(p: Plugin, ai: AiId): { q: string; a: string }[] {
  const label = aiById(ai)!.label;
  const out: { q: string; a: string }[] = [];
  const req = installFor(p, ai).requirement?.replace(/^(Before you start|[^:]{1,20}):\s*/, "");
  if (req) out.push({ q: `What do I need in ${label} to use ${p.name}?`, a: req[0].toUpperCase() + req.slice(1) });
  if (p.type === "prompt" || p.type === "skill") return out;
  if (ai === "claude" && CLAUDE_BUILTIN[p.slug]) out.push(CLAUDE_BUILTIN[p.slug].faq);
  if (p.remote) out.push({ q: "Do I need to install anything on my computer?", a: `No. ${p.name} runs on ${p.maker}'s servers and ${label} connects to it by its web address, so nothing is installed on your computer.` });
  else if (p.local && RUNTIME[p.local.command]) out.push({ q: "Do I need to install anything on my computer?", a: `Yes. ${p.name} runs on your computer, so you need ${RUNTIME[p.local.command]} installed first. ${label} starts it for you after that.` });
  return out;
}
