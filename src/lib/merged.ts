/** Duplicate listings of one project (same repo, moved org or a mirror): the second slug 301s to the kept one and
 *  stays out of the catalog (SEO audit F7). The DB rows are left alone; same-name but different projects get renamed instead. */
export const MERGED: Record<string, string> = {
  "agent-device-callstackincubator": "agent-device",
  "arc-1-arc-mcp": "arc-1",
  "delimit-delimit-ai": "delimit",
  hyperframes: "heygen",
  "raytrace-cli": "raytrace",
};

/** /plugins/<old> and /install/<old>/<ai> → the kept listing's same page. */
export function mergedPath(path: string): string | undefined {
  const m = path.match(/^\/(plugins|install)\/([^/]+)(\/.*)?$/);
  const to = m && MERGED[m[2]];
  return to ? `/${m[1]}/${to}${m[3] ?? ""}` : undefined;
}
