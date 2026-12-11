import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { authClient, currentUser } from "@/lib/auth";
import { db, hasDb } from "@/lib/db";
import { aiById } from "@/lib/ais";
import AiPlate from "@/components/AiPlate";
import { guessAi, parseInstances, cleanClient, returnTo } from "@/lib/instances";
import ConsentForm, { ConsentMsg } from "@/components/ConsentForm";
import { SparkleMark } from "@/components/MyBoard";

export const metadata: Metadata = { title: "Add Sparkle to your AI", robots: { index: false } };
export const dynamic = "force-dynamic";

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const SEARCH = "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm10 17-4.35-4.35";
const LIST = "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01";
const PLUG = "M9 2v6m6-6v6M6 8h12v4a6 6 0 0 1-12 0zm6 10v4";
const USER = "M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z";
const LOCK = "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4";

const Page = ({ children }: { children: React.ReactNode }) => (
  <section className="page">
    <div className="wrap">{children}</div>
  </section>
);

/** Supabase sends AI apps here (?authorization_id=…) to ask you before they can use your PlugBarn account. */
export default async function Consent({ searchParams }: PageProps<"/oauth/consent">) {
  const id = String((await searchParams).authorization_id ?? "");
  if (!/^[\w-]{8,100}$/.test(id)) return <Page><div className="cnst"><ConsentMsg title="This link doesn't work" text="Open your AI app and add Sparkle from there. It brings you back here with a fresh link." /></div></Page>;
  const u = await currentUser();
  if (!u) redirect(`/signin?next=${encodeURIComponent(`/oauth/consent?authorization_id=${id}`)}`);

  const { data, error } = await (await authClient()).auth.oauth.getAuthorizationDetails(id);
  if (error || !data) return <Page><div className="cnst"><ConsentMsg title="This request timed out" text="Requests to connect only last a short time. Go back to your AI app and add Sparkle again." /></div></Page>;
  if (!("authorization_id" in data)) redirect(data.redirect_url); // you allowed this app before

  const [prefs, linked] = hasDb()
    ? await Promise.all([
        db().from("user_prefs").select("instances").eq("user_id", u.id).maybeSingle().then((r) => r.data),
        db().from("user_connections").select("instance_id").eq("user_id", u.id).then((r) => new Set((r.data ?? []).map((x) => x.instance_id))),
      ])
    : [null, new Set<string>()];
  const mine = parseInstances(prefs?.instances);
  const raw = data.client.name ?? "";
  const guess = guessAi(raw, data.client.uri);
  const ret = returnTo(data.redirect_uri, guess);
  const kind = ret.fits ? guess : undefined; // the name is the app's own claim: trust it only when the return address fits
  const name = cleanClient(raw);
  const label = kind ? aiById(kind)!.label : `“${name}”`;
  const backTo = kind ? (ret.local ? `${label} on this computer` : `${label} at ${ret.where}`) : ret.local ? "an app on this computer" : ret.where;
  const options = [
    ...mine.map((i) => ({ value: i.id, label: `${i.name} (${aiById(i.ai)!.short})${linked.has(i.id) ? " · connected" : ""}` })),
    ...(kind ? [{ value: `new:${kind}`, label: `Add as a new ${aiById(kind)!.short}` }] : [{ value: "", label: "Don't link it to one of my AIs" }]),
  ];
  const initial = kind ? ([...mine].reverse().find((i) => i.ai === kind && !linked.has(i.id))?.id ?? `new:${kind}`) : "";

  return (
    <Page>
      <div className="cnst">
        <div className="cnst-link" aria-hidden>
          <AiPlate ai={kind} className={kind ? undefined : "cnst-unknown"} fallback="?" />
          <span className="cnst-wire"><SparkleMark /></span>
          <span className="plate cnst-pb"><i /><i /></span>
        </div>
        <span className="cnst-kicker">Add Sparkle</span>
        <h1>Let {label} use your PlugBarn account?</h1>
        <p className="cnst-lead">Sparkle is PlugBarn&apos;s free connector. With it, {label} can find tools for you and add them.</p>
        <form className="cnst-who" action="/auth/signout" method="post">
          <span>Signed in as <b>{u.email}</b></span>
          <button type="submit" className="link">Not you?</button>
        </form>
        <h2>{label} will be able to</h2>
        <ul className="cnst-can">
          <li><Icon d={SEARCH} />Search the PlugBarn catalog and give you install steps</li>
          <li><Icon d={LIST} />See and change your list</li>
          <li><Icon d={PLUG} />See your AIs and tools, and update which tools it has installed</li>
          <li><Icon d={USER} />See your PlugBarn name and email</li>
        </ul>
        <p className="cnst-cant"><Icon d={LOCK} />PlugBarn never gets your chats, your files, or your GitHub or Google password, only what Sparkle&apos;s tools send.</p>
        <ConsentForm
          id={id}
          label={label}
          options={options}
          initial={initial}
          warn={!kind}
          raw={raw}
          where={ret.where}
          back={
            kind ? (
              <>After you answer, you go back to <b>{backTo}</b>. Only allow it if you just started this there.</>
            ) : (
              <>PlugBarn doesn&apos;t know this app.{guess && <> It calls itself “{name}”, but it doesn&apos;t go back to {aiById(guess)!.short}.</>} After you answer, you go to <b>{backTo}</b>. Only allow it if you started this there yourself.</>
            )
          }
        />
      </div>
    </Page>
  );
}
