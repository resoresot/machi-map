import { programs, type Program } from './programs';

const KEY = 'ryokuen:parenting-reg:v1';

type State = {
  seen: string[];
  collapsed: boolean;
};

let state: State = { seen: [], collapsed: false };
const listeners = new Set<() => void>();

function read(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { seen: [], collapsed: false };
    const parsed = JSON.parse(raw) as Partial<State>;
    return {
      seen: Array.isArray(parsed.seen) ? parsed.seen.filter((x): x is string => typeof x === 'string') : [],
      collapsed: Boolean(parsed.collapsed),
    };
  } catch {
    return { seen: [], collapsed: false };
  }
}

function save(next: State) {
  state = next;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
  listeners.forEach((fn) => fn());
}

state = read();

export function registrationKey(p: Program): string {
  return `${p.id}:${p.registration?.from ?? ''}:${p.registration?.through ?? ''}`;
}

export function openRegistrationsFor(today: string): Program[] {
  return programs.filter(
    (p) => p.registration && today >= p.registration.from && today <= p.registration.through,
  );
}

export const registrationState = {
  snapshot: () => state,
  unseenCount(today: string): number {
    const open = openRegistrationsFor(today);
    return open.filter((p) => !state.seen.includes(registrationKey(p))).length;
  },
  markSeen(today: string) {
    const openKeys = openRegistrationsFor(today).map(registrationKey);
    if (!openKeys.length) return;
    const merged = [...new Set([...state.seen, ...openKeys])];
    if (merged.length === state.seen.length) return;
    save({ ...state, seen: merged });
  },
  setCollapsed(collapsed: boolean) {
    if (state.collapsed === collapsed) return;
    save({ ...state, collapsed });
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  },
};
