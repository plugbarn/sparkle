/** Keep the last value and refresh it in the background once it is older than `ms`, so no request waits on a slow read
 *  (the catalog read takes ~5 s). Only the very first read, or one right after forget(), waits. */
export function fresh<T>(load: () => Promise<T>, ms = 60_000) {
  let v: Promise<T> | null = null;
  let at = 0;
  return {
    get(): Promise<T> {
      if (!v) {
        at = Date.now();
        const p = load();
        v = p;
        p.catch(() => { if (v === p) v = null; });
      } else if (Date.now() - at >= ms) {
        at = Date.now(); // one refresh at a time
        const n = load();
        n.then(() => { v = n; }, () => { at = 0; });
      }
      return v;
    },
    forget() { v = null; },
  };
}
