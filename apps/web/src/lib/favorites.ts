const KEY = 'ryokuen:favorites:v1';
type Stored = { ids: string[]; version: 1 };
let memory: Stored = { ids: [], version: 1 };
let persistent = true;
const listeners = new Set<() => void>();

function read(): Stored {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ids: [], version: 1 };
    const v = JSON.parse(raw);
    if (v && v.version === 1 && Array.isArray(v.ids) && v.ids.every((x: unknown) => typeof x === 'string' && /^[a-z0-9-]{1,80}$/.test(x as string))) return { ids: [...new Set(v.ids as string[])], version: 1 };
    return { ids: [], version: 1 };
  } catch { persistent = false; return memory; }
}
memory = read();

export const favorites = {
  ids: () => memory.ids,
  has: (id: string) => memory.ids.includes(id),
  persistent: () => persistent,
  toggle(id: string): boolean {
    const on = !memory.ids.includes(id);
    memory = { ids: on ? [...memory.ids, id] : memory.ids.filter((x) => x !== id), version: 1 };
    try { localStorage.setItem(KEY, JSON.stringify(memory)); persistent = true; } catch { persistent = false; }
    listeners.forEach((f) => f());
    return on;
  },
  move(id: string, delta: -1 | 1): void {
    const idx = memory.ids.indexOf(id);
    const next = idx + delta;
    if (idx < 0 || next < 0 || next >= memory.ids.length) return;
    const ids = [...memory.ids];
    [ids[idx], ids[next]] = [ids[next], ids[idx]];
    memory = { ids, version: 1 };
    try { localStorage.setItem(KEY, JSON.stringify(memory)); persistent = true; } catch { persistent = false; }
    listeners.forEach((f) => f());
  },
  subscribe(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; },
};
