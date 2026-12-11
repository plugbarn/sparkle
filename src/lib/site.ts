export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://plugbarn.com").replace(/\/$/, "");
export const SITE_NAME = "PlugBarn";
export const FEATURED_URL = process.env.NEXT_PUBLIC_FEATURED_URL || "/submit#featured";
/** "December 10, 2026": visible dates always carry the year and match the JSON-LD dateModified. */
export const dateLabel = (d?: string) => (d ? new Date(d).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");
/** Meta descriptions over ~155 characters get cut in Google: end on a whole word. */
export const metaCap = (s: string, n = 155) => (s.length <= n ? s : s.slice(0, n - 1).replace(/[\s,;:]+\S*$/, "") + "…");
export const jsonLd = (data: object) => ({ __html: JSON.stringify(data).replace(/</g, "\u003c") });
export const OG_IMAGES = ["/opengraph-image"]; // child openGraph objects replace the parent one, so each page repeats it
/** Umami Cloud website id (public). Empty = analytics off. */
export const UMAMI_ID = "e7b147b3-9365-4ba2-9643-fe81d6563346";
/** Only same-site paths, so ?next= can't send people to another site. Parsed the way a browser will (it drops tabs and
 *  newlines and reads "\\" as "/"), so "/\t/evil.com" can't turn into "//evil.com". */
export function safeNext(n: unknown) {
  if (typeof n !== "string" || !n.startsWith("/")) return "/";
  try {
    const u = new URL(n, "https://plugbarn.invalid");
    // "/.//evil.com" stays same-origin here but its path "//evil.com" is another site once used as a link
    return u.origin === "https://plugbarn.invalid" && !u.pathname.startsWith("//") ? u.pathname + u.search + u.hash : "/";
  } catch {
    return "/";
  }
}
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "hello@plugbarn.com";

/** IndexNow key (public by design: it is served at /<key>.txt so Bing can confirm we own the site). */
export const INDEXNOW_KEY = "aec9e75bb73c9765bc02adb330d8c3c4";

/** Same-site check for cookie-authed POSTs: exact site origin; localhost (exact host) only outside production. */
export const sameOrigin = (origin: string | null, dev = process.env.NODE_ENV !== "production") =>
  !origin || origin === SITE_URL || (dev && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));

/** Sparkle's public source code (github repo, mirrored from this site). Empty = the footer link stays hidden. */
export const SPARKLE_REPO = "https://github.com/plugbarn/sparkle";
export const FOUNDER_LINKEDIN = "https://www.linkedin.com/in/zorian-volochii-9a75a538b/";
export const ORG_ID = `${SITE_URL}/#org`;
/** PlugBarn's own profiles (GitHub, LinkedIn page, X, Bluesky…). They feed the Organization sameAs, the footer and /about;
 *  empty = none of those render anything. Order = display order. */
export const PROFILES: { name: string; url: string }[] = [
  { name: "LinkedIn", url: "https://www.linkedin.com/company/plugbarn" },
  { name: "X", url: "https://x.com/plugbarn" },
  { name: "Instagram", url: "https://www.instagram.com/plugbarn" },
  { name: "Facebook", url: "https://www.facebook.com/profile.php?id=61597583305250" },
  { name: "TikTok", url: "https://www.tiktok.com/@plugbarnhq" },
];
/** The one PlugBarn entity (GEO): every page carries it, and WebSite, install pages and the guide name it as publisher by @id. */
export const ORG = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": ORG_ID,
  name: SITE_NAME,
  url: SITE_URL,
  email: CONTACT_EMAIL,
  logo: { "@type": "ImageObject", url: `${SITE_URL}/logo-512.png`, width: 512, height: 512 },
  image: `${SITE_URL}/opengraph-image`,
  description: "A free catalog of checked connectors (MCP servers), skills and prompts for ChatGPT, Claude and coding AIs, with install steps for each AI.",
  founder: { "@type": "Person", name: "Zorian Volochii", sameAs: [FOUNDER_LINKEDIN] },
  address: { "@type": "PostalAddress", addressCountry: "US" },
  ...(PROFILES.length ? { sameAs: PROFILES.map((p) => p.url) } : {}),
};
export const PUBLISHER = { "@id": ORG_ID };
