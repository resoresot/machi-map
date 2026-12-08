import { describe, expect, it } from 'vitest';
import { parse } from '../../apps/web/src/lib/router-parse';
import { annualSchedule, isHoliday, japanDate, scheduleFor } from '../../apps/web/src/parenting/schedule';
import { openRegistrationsFor } from '../../apps/web/src/parenting/registrations';

describe('子育ての予定', () => {
  it('日本時間の午前0時から今日を切り替える', () => {
    expect(japanDate(new Date('2026-12-05T14:59:59Z'))).toBe('2026-12-05');
    expect(japanDate(new Date('2026-12-05T15:00:00Z'))).toBe('2026-12-06');
  });

  it('公表された営業日を表示し、年末休館日を開催扱いしない', () => {
    expect(scheduleFor('2026-12-07').some(({ program, status }) => program.id === 'pikkoro-play' && status === 'published')).toBe(true);
    expect(scheduleFor('2026-12-28').some(({ program }) => program.id === 'pikkoro-play')).toBe(false);
  });

  it('開催曜日だけ分かる催しを日付公表済みと区別する', () => {
    expect(scheduleFor('2026-12-11').find(({ program }) => program.id === 'penguin')?.status).toBe('regular');
    expect(scheduleFor('2027-01-01').some(({ program }) => program.id === 'penguin')).toBe(false);
  });

  it('年度前後の予定を日付順で一覧にし、予定のない日を除く', () => {
    expect(annualSchedule[0]?.date.slice(0, 7)).toBe('2026-04');
    expect(annualSchedule.at(-1)?.date.slice(0, 7)).toBe('2027-03');
    expect(annualSchedule.every(({ date, entries }, i) =>
      entries.length > 0 && (i === 0 || date > annualSchedule[i - 1].date))).toBe(true);
    expect(annualSchedule.find(({ date }) => date === '2026-12-07')?.entries).toEqual(
      scheduleFor('2026-12-07').filter(({ program }) => !program.todayOnly),
    );
    expect(annualSchedule.every(({ entries }) => entries.every(({ program }) => !program.todayOnly))).toBe(true);
    expect(scheduleFor('2026-12-07').some(({ program }) => program.id === 'kashiwa-yard')).toBe(true);
    expect(annualSchedule.some(({ date }) => date === '2026-12-06')).toBe(false);
    expect(isHoliday('2026-11-23')).toBe(true);
    expect(isHoliday('2026-12-07')).toBe(false);
  });

  it('地図を再読み込みしても元のカレンダー日付を復元する', () => {
    expect(parse('/', '?venue=penguin&view=calendar&date=2026-12-11')).toEqual({
      name: 'parenting-map', programId: 'penguin', view: 'calendar', date: '2026-12-11',
    });
    expect(parse('/parenting', '?view=calendar&date=2026-02-30')).toEqual({
      name: 'parenting', view: 'calendar', date: null,
    });
  });

  it('受付期間中のイベントだけを抽出し、期間外は除外する', () => {
    expect(openRegistrationsFor('2026-12-07').map((p) => p.id)).toEqual(['kodomo-ohisama']);
    expect(openRegistrationsFor('2026-12-20').map((p) => p.id)).toEqual(['kodomo-eco-camp']);
    expect(openRegistrationsFor('2027-01-10')).toEqual([]);
  });

  it('個別日程のnoteと共通noteを両方保持し、当日相談可フラグを正確に区別する', () => {
    const tsukushi = scheduleFor('2026-12-08').find(({ program }) => program.id === 'naeba-tsukushi');
    expect(tsukushi?.note).toContain('クリスマスリース作り');
    expect(tsukushi?.note).toContain('給食');
    expect(tsukushi?.program.admission).toBe('call-same-day');

    const rumbiny = scheduleFor('2026-12-15').find(({ program }) => program.id === 'rumbiny-yard');
    expect(rumbiny?.program.admission).toBe('call');
  });
});
