/** PlugBarn Guard: local servers install a pinned version. npm and PyPI never let a published version change,
 *  so a pinned command installs the code we checked, and a later (maybe hijacked) release can't reach users
 *  until an admin approves it. */
export type Registry = "npm" | "pypi";
export type Guard = {
  registry: Registry;
  pkg: string;
  status: "ok" | "missing";
  version?: string;
  /** npm dist.integrity (sha512) or PyPI file sha256 of the pinned version */
  hash?: string;
  /** npm pre/post-install scripts: code that runs the moment you install */
  scripts?: boolean;
  deprecated?: boolean;
  /** a newer release, waiting for review; users keep the pinned one */
  latest?: { version: string; scripts?: boolean; seen: string };
  at: string;
};

type Local = { command: string; args: string[] };

/** Where the package name sits in the args, and its bare name, or null when it can't be pinned (git, paths, docker). */
export function packageOf(l?: Local): { registry: Registry; pkg: string; i: number; extras: string } | null {
  if (!l) return null;
  const { command, args } = l;
  if (command === "npx") {
    const i = args.findIndex((a) => !a.startsWith("-"));
    const spec = args[i];
    if (i < 0 || spec.startsWith(".") || spec.startsWith("~") || spec.includes(":") || (spec.includes("/") && !spec.startsWith("@"))) return null;
    const at = spec.indexOf("@", 1);
    return { registry: "npm", pkg: at > 0 ? spec.slice(0, at) : spec, i, extras: "" };
  }
  if (command === "uvx") {
    const from = args.indexOf("--from");
    const i = from >= 0 ? from + 1 : args.findIndex((a) => !a.startsWith("-"));
    const spec = args[i];
    if (!spec || /[:/]/.test(spec) || spec.includes("\\")) return null; // git+https://, local paths
    const m = spec.match(/^([A-Za-z0-9._-]+)(\[[^\]]+\])?/);
    return m ? { registry: "pypi", pkg: m[1], i, extras: m[2] ?? "" } : null;
  }
  return null;
}

/** The install args with the guarded version pinned in. Unchanged when there's nothing to pin. */
export function pinArgs(l: Local, g?: Guard): string[] {
  const at = packageOf(l);
  if (!at || !g || g.status !== "ok" || !g.version || g.pkg !== at.pkg) return l.args;
  const args = [...l.args];
  args[at.i] = at.registry === "npm" ? `${at.pkg}@${g.version}` : `${at.pkg}${at.extras}==${g.version}`;
  return args;
}
