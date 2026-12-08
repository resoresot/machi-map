import { useSyncExternalStore } from 'react';
import { parse, type Route } from './router-parse';
import { stripBase, withBase } from './base';
export type { Route } from './router-parse';
export { parse } from './router-parse';
const subs = new Set<() => void>();
window.addEventListener('popstate', () => subs.forEach((f) => f()));
const getSnapshot = () => location.pathname + location.search;
export function navigate(to: string, opts: { replace?: boolean; state?: unknown } = {}) {
  const target = withBase(to);
  if (target === getSnapshot()) return;
  if (opts.replace) history.replaceState(opts.state ?? null, '', target); else history.pushState(opts.state ?? null, '', target);
  subs.forEach((f) => f());
}
function subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; }
export function useRoute(): Route {
  const s = useSyncExternalStore(subscribe, getSnapshot);
  const u = new URL(s, location.origin);
  return parse(stripBase(u.pathname), u.search);
}
