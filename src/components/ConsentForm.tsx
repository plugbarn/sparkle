"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { SparkleMark } from "./MyBoard";

/** Invalid / timed-out request: a dim firefly and the way back. */
export function ConsentMsg({ title, text }: { title: string; text: string }) {
  return (
    <div className="cnst-state dim">
      <SparkleMark />
      <h1>{title}</h1>
      <p className="cnst-lead">{text}</p>
      <Link className="btn-ghost" href="/account#connect">How to connect your AI</Link>
    </div>
  );
}

// only real app addresses; a javascript:/data: redirect would run on plugbarn.com
const safeRedirect = (u: unknown) => typeof u === "string" && /^[a-z][\w+.-]*:/i.test(u) && !/^(javascript|data|vbscript|file):/i.test(u);

/** Allow / Don't allow. Posts with fetch and then leaves the page, because the CSP's form-action would block a redirect to the AI's site. */
export default function ConsentForm({ id, label, options, initial, back, warn, raw, where }: { id: string; label: string; options: { value: string; label: string }[]; initial: string; back: ReactNode; warn: boolean; raw: string; where: string }) {
  const [instance, setInstance] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<"" | "allow" | "deny" | "expired">("");
  const send = async (decision: "allow" | "deny") => {
    setBusy(true);
    setErr("");
    const r = await fetch("/api/oauth/decision", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, decision, instance }) }).catch(() => null);
    const d = await r?.json().catch(() => null);
    if (r?.ok && safeRedirect(d?.redirect)) {
      setDone(decision);
      return location.assign(d.redirect);
    }
    if (r?.status === 410) return setDone("expired");
    setBusy(false);
    setErr(decision === "allow" ? `We couldn't connect ${label}. Check your internet and press Allow again.` : "We couldn't send your answer. Try again.");
  };
  if (done === "expired") return <ConsentMsg title="This request timed out" text="Requests to connect only last a short time. Go back to your AI app and connect PlugBarn again." />;
  if (done)
    return (
      <div className="cnst-state" role="status">
        <SparkleMark />
        <h1>{done === "allow" ? "Connected" : "Not connected"}</h1>
        <p className="cnst-lead">Taking you back to {label}…</p>
        {done === "allow" && <p className="soft-note">If nothing happens, close this tab and go back to {label}. It&apos;s ready to use.</p>}
      </div>
    );
  const onlyNew = options.length === 1 && options[0].value.startsWith("new:");
  return (
    <>
      <div className="cnst-pick">
        {onlyNew ? (
          <p className="soft-note">We&apos;ll add it to My AIs as {options[0].label.replace("Add as a new ", "")}.</p>
        ) : (
          <>
            <label htmlFor="which">Which of your AIs is this?</label>
            <select id="which" className="input" aria-describedby="which-hint" value={instance} onChange={(e) => setInstance(e.target.value)}>
              {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <small id="which-hint">Its tools will show on this AI in My AIs.</small>
          </>
        )}
      </div>
      <p className={warn ? "cnst-back warn" : "cnst-back"}>{back}</p>
      <details className="cnst-tech">
        <summary>Technical details</summary>
        <dl><dt>App name</dt><dd>{raw || "(none)"}</dd><dt>Goes back to</dt><dd>{where}</dd></dl>
      </details>
      {err && <p className="msg err" role="alert">{err}</p>}
      <div className="cnst-btns">
        <button type="button" className="btn-primary" disabled={busy} aria-busy={busy} data-umami-event="connect_ai" onClick={() => send("allow")}>{busy ? "Connecting…" : "Allow"}</button>
        <button type="button" className="btn-ghost" disabled={busy} data-umami-event="connect_ai_deny" onClick={() => send("deny")}>Don&apos;t allow</button>
      </div>
      <p className="cnst-legal">
        By allowing, you agree to the <Link className="link" href="/terms">Terms</Link> and <Link className="link" href="/privacy">Privacy policy</Link>. Disconnect any time on <Link className="link" href="/my">My AIs</Link> or <Link className="link" href="/settings">Settings</Link>.
      </p>
    </>
  );
}
