import { validDate } from './civil-date';

export const COURSE_SPOT_LIMIT = 10;
const SPOT_ID = /^[a-z0-9-]{1,80}$/;

export type ParentingView = 'today' | 'calendar' | 'year';
type ParentingSelection = { view: ParentingView; date: string | null };

export type Route =
  | (ParentingSelection & { name: 'parenting' })
  | (ParentingSelection & { name: 'parenting-map'; programId: string })
  | { name: 'map'; spotId: string | null; featureId: string | null; courseIds?: string[] }
  | { name: 'features' } | { name: 'feature'; id: string }
  | { name: 'favorites' } | { name: 'list'; q: string } | { name: 'about' } | { name: 'report'; spotId: string | null };

export function parse(pathname: string, search: string): Route {
  const sp = new URLSearchParams(search);
  const programId = pathname === '/' ? sp.get('venue') : null;
  const parentingPage = pathname === '/parenting' || pathname === '/parenting/';
  if (parentingPage || (programId && SPOT_ID.test(programId))) {
    const tab = sp.get('view');
    const view = tab === 'calendar' || tab === 'year' ? tab : 'today';
    const date = validDate(sp.get('date'));
    return parentingPage ? { name: 'parenting', view, date }
      : { name: 'parenting-map', programId: programId!, view, date };
  }
  let m;
  if ((m = pathname.match(/^\/s\/([a-z0-9-]{1,80})\/?$/))) return { name: 'map', spotId: m[1], featureId: null };
  if ((m = pathname.match(/^\/f\/([a-z0-9-]{1,80})\/?$/))) return { name: 'feature', id: m[1] };
  if (pathname === '/features') return { name: 'features' };
  if (pathname === '/favorites') return { name: 'favorites' };
  if (pathname === '/list') return { name: 'list', q: sp.get('q') ?? '' };
  if (pathname === '/about') return { name: 'about' };
  if (pathname === '/report') { const s = sp.get('spot'); return { name: 'report', spotId: s && /^[a-z0-9-]{1,80}$/.test(s) ? s : null }; }
  const courseIds = pathname === '/' ? sp.get('spots')?.split(',') : undefined;
  if (courseIds?.every((id) => SPOT_ID.test(id))) {
    return { name: 'map', spotId: null, featureId: null, courseIds: [...new Set(courseIds)].slice(0, COURSE_SPOT_LIMIT) };
  }
  const f = sp.get('feature');
  if (pathname === '/' && f === 'scenic-spots') return { name: 'feature', id: f };
  return { name: 'map', spotId: null, featureId: f && /^[a-z0-9-]{1,80}$/.test(f) ? f : null };
}
