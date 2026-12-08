export const BASE = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
export const withBase = (p: string): string => (BASE && p.startsWith('/') ? `${BASE}${p}` : p);
export const stripBase = (p: string): string => (BASE && p.startsWith(BASE) ? p.slice(BASE.length) || '/' : p);
