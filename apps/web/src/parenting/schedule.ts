import { utcDate } from '../lib/civil-date';
import { programs, type Program } from './programs';
export { japanDate } from '../lib/civil-date';

export type ScheduleEntry = {
  program: Program;
  status: 'published' | 'regular';
  time: string;
  note?: string;
};

// 令和8年度内の祝休日。https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html
const holidays = new Set([
  '2026-04-29', '2026-05-03', '2026-05-04', '2026-05-05', '2026-05-06',
  '2026-07-20', '2026-08-11', '2026-09-21', '2026-09-22', '2026-09-23',
  '2026-10-12', '2026-11-03', '2026-11-23', '2027-01-01', '2027-01-11',
  '2027-02-11', '2027-02-23', '2027-03-21', '2027-03-22',
]);

export function isHoliday(date: string): boolean {
  return holidays.has(date);
}

function startMinutes(time: string): number {
  const m = time.match(/(\d{1,2}):(\d{2})/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  if (time.includes('午前')) return 9 * 60 + 50;
  return 24 * 60;
}

export function scheduleFor(date: string): ScheduleEntry[] {
  const day = utcDate(date).getUTCDay();
  const regularClosed = isHoliday(date) || (date >= '2026-12-29' && date <= '2027-01-03');
  const entries: ScheduleEntry[] = [];
  for (const program of programs) {
    const published = program.dates?.find((item) => item.date === date);
    if (published) {
      const note = published.note && program.note && published.note !== program.note
        ? `${published.note}／${program.note}`
        : (published.note ?? program.note);
      entries.push({ program, status: 'published', time: published.time ?? program.time, note });
      continue;
    }
    const rule = program.rule;
    if (rule && !regularClosed && date >= rule.from && date <= rule.through
      && rule.days.includes(day) && !rule.except?.includes(date)) {
      entries.push({ program, status: 'regular', time: program.time, note: program.note });
    }
  }
  return entries.sort((a, b) =>
    startMinutes(a.time) - startMinutes(b.time)
    || (a.program.admission === 'walk-in' ? 0 : 1) - (b.program.admission === 'walk-in' ? 0 : 1)
    || a.program.title.localeCompare(b.program.title, 'ja'),
  );
}

export const annualSchedule: { date: string; entries: ScheduleEntry[] }[] = [];
const endOfYear = utcDate('2027-03-31');
for (const day = utcDate('2026-04-01'); day <= endOfYear; day.setUTCDate(day.getUTCDate() + 1)) {
  const date = day.toISOString().slice(0, 10);
  const entries = scheduleFor(date).filter((entry) => !entry.program.todayOnly);
  if (entries.length) annualSchedule.push({ date, entries });
}
