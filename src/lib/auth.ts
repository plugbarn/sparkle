import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

/** Sign-in needs the public (anon) key; without it the site runs as before and sign-in is closed. */
export const hasAuth = () => !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

/** Supabase client bound to this request's cookies (the session lives in httpOnly-less sb-* cookies set by @supabase/ssr). */
export async function authClient() {
  const jar = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => jar.getAll(),
      // proxy.ts refreshes and saves the session first; this only lets route handlers and actions write cookies too
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => jar.set(name, value, options));
        } catch {}
      },
    },
  });
}

/** Like currentUser, but says when Supabase could not answer (network or its own error),
 *  so callers don't take a hiccup for "signed out" (the header would then forget the device's AIs). */
export async function userOrFailure(): Promise<{ user: Awaited<ReturnType<typeof currentUser>>; failed: boolean }> {
  if (!hasAuth()) return { user: null, failed: false };
  const { data, error } = await (await authClient()).auth.getUser();
  return { user: data.user ?? null, failed: !!error && (error.name === "AuthRetryableFetchError" || (error.status ?? 0) >= 500) };
}

/** The signed-in user, checked with Supabase (not just the cookie), or null. */
export async function currentUser() {
  if (!hasAuth()) return null;
  const { data } = await (await authClient()).auth.getUser();
  return data.user ?? null;
}

export { safeNext } from "@/lib/site";

export const PROVIDERS = ["github", "google"] as const;
