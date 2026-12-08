import { Fragment, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { IPin } from '../components/icons';
import { formatJaDate, utcDate } from '../lib/civil-date';
import { navigate } from '../lib/router';
import type { ParentingView } from '../lib/router-parse';
import { PARENTING_CHECKED_AT, programs, programsById, type Program, type Venue } from './programs';
import { openRegistrationsFor, registrationState } from './registrations';
import { annualSchedule, isHoliday, japanDate, scheduleFor, type ScheduleEntry } from './schedule';
import './parenting.css';

type Selection = { view: ParentingView; date: string | null };
const weekdays = ['日', '月', '火', '水', '木', '金', '土'];
const formatDate = (date: string) => {
  const d = utcDate(date);
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日（${weekdays[d.getUTCDay()]}）`;
};
const admissionLabels = { 'walk-in': '予約不要', call: '電話予約', 'call-same-day': '電話予約・当日相談可', booking: '要予約' } as const;
const isWalkIn = ({ program }: ScheduleEntry) => program.admission === 'walk-in';
function shortAge(ages: string): string | null {
  if (/小学/.test(ages)) return '小学生';
  if (/どなたでも|地域の方/.test(ages)) return 'どなたでも';
  if (/4歳以上/.test(ages)) return '4歳〜未就学';
  if (/0歳|歩き始め|0〜1歳/.test(ages)) return '赤ちゃん';
  if (/1〜3歳/.test(ages)) return '1〜3歳';
  if (/0〜5歳|乳幼児|未就学|会員親子/.test(ages)) return '未就学';
  return null;
}

function go(view: ParentingView, date?: string) {
  if (view === 'today') { navigate('/parenting'); return; }
  navigate(date ? `/parenting?view=${view}&date=${date}` : `/parenting?view=${view}`);
}

function markMapOrigin(program: Program, view: ParentingView, date: string, scroller: HTMLElement | null) {
  const path = location.pathname + location.search;
  history.replaceState({
    ...history.state,
    parentingScroll: scroller?.scrollTop ?? 0,
    parentingDate: date,
    parentingFocus: program.id,
  }, '', path);
  const query = new URLSearchParams({ venue: program.id, view, date });
  navigate(`/?${query}`, { state: { parentingOrigin: path } });
}

function ProgramCard({ entry, onMap, compact = false }: {
  entry: ScheduleEntry; onMap: () => void; compact?: boolean;
}) {
  const { program, status, time, note } = entry;
  return (
    <article className={compact ? "parenting-card is-compact" : "parenting-card"}>
      <div className="parenting-card-tags">
        {!compact && <span className={isWalkIn(entry) ? 'walk-in' : ''}>{admissionLabels[program.admission]}</span>}
        <span className={status === 'regular' ? 'regular' : ''}>{status === 'published' ? '日付公表済み' : '定例・変更あり'}</span>
      </div>
      {!compact && <><h3>{program.title}</h3><p className="parenting-time">{time}</p></>}
      <p className="parenting-venue-name">{program.venue.name}{program.room && <span>{program.room}</span>}</p>
      <dl>
        <div><dt>対象</dt><dd>{program.ages}</dd></div>
        <div><dt>参加</dt><dd>{program.how}</dd></div>
        {program.fee && <div><dt>料金</dt><dd>{program.fee}</dd></div>}
      </dl>
      {note && <p className="parenting-note">{note}</p>}
      <div className="parenting-card-actions">
        <button type="button" className="btn-ghost" data-parenting-map-button={program.id} onClick={onMap}><IPin size={17} />マップで見る</button>
        {program.source.url
          ? <a href={program.source.url} target="_blank" rel="noopener noreferrer">{program.source.label}</a>
          : <span className="parenting-source-note">{program.source.label}</span>}
        {program.booking && <a href={program.booking.url} target="_blank" rel="noopener noreferrer">{program.booking.label}</a>}
        {program.phone && program.admission !== 'walk-in' && <a href={`tel:${program.phone}`}>電話する</a>}
      </div>
    </article>
  );
}

function AnnualCalendar({ selected, today }: { selected: string | null; today: string }) {
  const list = useRef<HTMLDivElement>(null);
  const date = selected ?? today;
  const target = annualSchedule.find((day) => day.date >= date) ?? annualSchedule.at(-1);
  const [expanded, setExpanded] = useState(() => {
    const state = history.state;
    const day = annualSchedule.find((row) => row.date === (state?.parentingDate ?? selected));
    const programId = state?.parentingFocus ?? day?.entries[0]?.program.id;
    return day && programId ? `${day.date}-${programId}` : null;
  });

  const scrollToDate = (date: string | undefined) => {
    const scroller = list.current;
    const row = date && scroller?.querySelector<HTMLElement>(`[data-schedule-date="${date}"]`);
    if (!scroller || !row) return;
    const offset = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    scroller.scrollTop += offset - (scroller.clientHeight - row.offsetHeight) / 2;
  };

  useLayoutEffect(() => {
    const state = history.state;
    if (typeof state?.parentingScroll === 'number' && list.current) {
      list.current.scrollTop = state.parentingScroll;
      list.current.querySelector<HTMLElement>('[data-parenting-map-button]')?.focus({ preventScroll: true });
    } else {
      scrollToDate(target?.date);
    }
  }, [target?.date]);

  const openRegistrations = openRegistrationsFor(today);
  const regSnap = useSyncExternalStore(registrationState.subscribe, registrationState.snapshot);
  const [regOpen, setRegOpen] = useState(() => registrationState.unseenCount(today) > 0 || !regSnap.collapsed);
  useEffect(() => {
    if (registrationState.unseenCount(today) > 0) {
      setRegOpen(true);
      registrationState.markSeen(today);
    }
  }, [today]);
  const currentMonth = today.slice(0, 7);
  const jumpMonths = [...new Set(annualSchedule.map((row) => row.date.slice(0, 7)))]
    .filter((ym) => ym >= currentMonth);

  return (
    <div className="parenting-calendar">
      <div className="parenting-calendar-nav">
        {jumpMonths.length > 1 && (
          <div className="parenting-month-jumps" role="navigation" aria-label="月へ移動">
            {jumpMonths.map((ym) => {
              const first = annualSchedule.find((row) => row.date.startsWith(ym))?.date;
              return (
                <button key={ym} type="button" onClick={() => scrollToDate(first)}>
                  {Number(ym.slice(5))}月
                </button>
              );
            })}
          </div>
        )}
        <button type="button" className="btn-ghost" onClick={() => {
          if (selected) go('calendar');
          else scrollToDate(target?.date);
        }}>今日へ</button>
      </div>
      {openRegistrations.length > 0 && (
        <details
          className="parenting-open-reg"
          open={regOpen}
          onToggle={(e) => {
            const isOpen = e.currentTarget.open;
            setRegOpen(isOpen);
            registrationState.setCollapsed(!isOpen);
            if (isOpen) registrationState.markSeen(today);
          }}
        >
          <summary className="parenting-open-reg-head">いま申込受付中（{openRegistrations.length}件）</summary>
          <ul>
            {openRegistrations.map((p) => {
              const firstDate = p.dates?.[0]?.date;
              return (
                <li key={p.id}>
                  <button type="button" onClick={() => {
                    if (!firstDate) return;
                    setExpanded(`${firstDate}-${p.id}`);
                    scrollToDate(firstDate);
                  }}>
                    <span className="parenting-reg-tag">{p.registration!.label}</span>
                    <span className="parenting-open-reg-title">{p.title}</span>
                    <span className="parenting-age-tag">{p.ages}</span>
                    <span className="parenting-venue-tag">{p.venue.name}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      )}
      <div className="parenting-calendar-list" ref={list} tabIndex={0} role="region" aria-label="年間の予定">
        {annualSchedule.map(({ date, entries }, i) => {
          const day = utcDate(date);
          const weekday = day.getUTCDay();
          const dayStyle = weekday === 0 || isHoliday(date) ? ' is-holiday' : weekday === 6 ? ' is-saturday' : '';
          return (
            <Fragment key={date}>
              {date.slice(0, 7) !== annualSchedule[i - 1]?.date.slice(0, 7) &&
                <h2 className="parenting-calendar-month">{day.getUTCFullYear()}年{day.getUTCMonth() + 1}月</h2>}
              <div className={`parenting-calendar-day${date < today ? ' is-past' : ''}`} data-schedule-date={date}>
                <time className={`parenting-calendar-date${dayStyle}`} dateTime={date} aria-current={date === today ? 'date' : undefined}>
                  {day.getUTCMonth() + 1}/{day.getUTCDate()}<small>{weekdays[weekday]}</small>
                </time>
                <div className="parenting-calendar-events">
                  {entries.map((entry) => {
                    const { program, time } = entry;
                    const id = `${date}-${program.id}`;
                    const open = expanded === id;
                    return (
                      <div key={program.id} className="parenting-calendar-event">
                        <button type="button" aria-expanded={open} aria-controls={open ? id : undefined}
                          onClick={() => setExpanded(open ? null : id)}>
                          <span className="parenting-event-head">
                            <span className="parenting-event-title">{program.title}</span>
                            <span className="parenting-venue-tag">{program.venue.name}</span>
                          </span>
                          <span className="parenting-event-meta">
                            <span>{time}</span>
                            {shortAge(program.ages) && <span className="parenting-age-tag">{shortAge(program.ages)}</span>}
                            {program.registration && <span className="parenting-reg-tag">{program.registration.label}</span>}
                            <span className={`parenting-admission${isWalkIn(entry) ? ' walk-in' : ''}`}>{admissionLabels[program.admission]}</span>
                          </span>
                        </button>
                        {open && <div id={id}>
                          <ProgramCard entry={entry} compact onMap={() => markMapOrigin(program, 'calendar', date, list.current)} />
                        </div>}
                      </div>
                    );
                  })}
                </div>
              </div>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

export function ParentingPage({ view, date: selected }: Selection) {
  const [today, setToday] = useState(japanDate);
  useEffect(() => {
    const update = () => setToday(japanDate());
    update();
    const timer = window.setInterval(update, 30_000);
    window.addEventListener('focus', update);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', update); };
  }, []);
  const section = useRef<HTMLElement>(null);
  const todayView = view === 'today';

  useLayoutEffect(() => {
    const state = history.state;
    if (todayView && typeof state?.parentingScroll === 'number') {
      const layer = section.current?.closest('.page-layer');
      if (layer) layer.scrollTop = state.parentingScroll;
      section.current?.querySelector<HTMLElement>(`[data-parenting-map-button="${state.parentingFocus}"]`)?.focus({ preventScroll: true });
    } else if (typeof state?.parentingScroll !== 'number') {
      section.current?.querySelector('h1')?.focus({ preventScroll: true });
    }
  }, [todayView]);

  const entries = todayView ? scheduleFor(today) : [];
  const next = todayView && !entries.length
    ? annualSchedule.find(({ date }) => date > today)?.date
    : undefined;
  const cards = (items: ScheduleEntry[]) => (
    <div className="parenting-cards">
      {items.map((entry) => <ProgramCard key={entry.program.id} entry={entry}
        onMap={() => markMapOrigin(entry.program, 'today', today, section.current?.closest('.page-layer') ?? null)} />)}
    </div>
  );

  const unseenReg = useSyncExternalStore(
    registrationState.subscribe,
    () => registrationState.unseenCount(today),
  );

  return (
    <section className={`page parenting-page${todayView ? '' : ' is-calendar'}`} ref={section}>
      <div className="page-head parenting-head">
        <h1 id="page-title" tabIndex={-1}>子育て</h1>
        <div className="parenting-tabs" role="group" aria-label="予定の表示">
          <button type="button" aria-pressed={todayView} onClick={() => go('today')}>今日</button>
          <button type="button" aria-pressed={!todayView} onClick={() => { if (todayView) go('calendar'); }}>
            年間カレンダー
            {unseenReg > 0 && <span className="parenting-tab-badge" aria-label={`新着の受付中イベント${unseenReg}件`}>{unseenReg}</span>}
          </button>
        </div>
      </div>
      {todayView ? <>
        <div className="parenting-date-head">
          <h2><time dateTime={today}>{formatDate(today)}</time></h2>
          <p>開始時間順に表示しています</p>
        </div>
        {entries.length ? cards(entries) : (
          <div className="parenting-empty">
            <p>今日掲載している子育て施設・イベントの予定はありません</p>
            <div className="parenting-empty-actions">
              {next && <button type="button" className="btn-ghost" onClick={() => go('calendar', next)}>次のイベント · {formatDate(next)}</button>}
              <button type="button" className="btn-ghost" onClick={() => go('calendar')}>年間カレンダーを見る</button>
            </div>
          </div>
        )}
        <details className="parenting-info">
          <summary>定例・掲載期間について</summary>
          <p>定例は普段の曜日で表示しています。祝日・年末年始・公表済みのお休みには定例を表示しません。園行事や天候でも変わる場合があります。</p>
          {programs.filter((p) => p.scheduleNote).map((p) => <p key={p.id}>{p.venue.name}の{p.title}。{p.scheduleNote}</p>)}
          <p>掲載内容の確認日 {formatJaDate(PARENTING_CHECKED_AT)}</p>
        </details>
      </> : <AnnualCalendar key={selected ?? ''} selected={selected} today={today} />}
    </section>
  );
}

export function ParentingMapDetail({ programId, date, onVenue, onReturn }: {
  programId: string;
  date: string | null;
  onVenue: (venue: Venue | null) => void;
  onReturn: () => void;
}) {
  const program = programsById.get(programId);
  const heading = useRef<HTMLHeadingElement>(null);
  const entry = date ? scheduleFor(date).find((item) => item.program.id === programId) : undefined;
  useLayoutEffect(() => {
    onVenue(program?.venue ?? null);
    heading.current?.focus({ preventScroll: true });
    return () => onVenue(null);
  }, [program, onVenue]);

  return (
    <div className="parenting-map-detail">
      <button type="button" className="btn-ghost" onClick={onReturn}>‹ 予定に戻る</button>
      <h2 ref={heading} tabIndex={-1}>{program?.venue.name ?? '会場が見つかりません'}</h2>
      {program && <>
        <p className="parenting-map-room">{program.room ?? program.venue.address}</p>
        {program.room && <p>{program.venue.address}</p>}
        <p className="parenting-map-event">{program.title}{entry && date ? ` · ${formatDate(date)} ${entry.time}` : ''}</p>
        {program.source.url
          ? <a href={program.source.url} target="_blank" rel="noopener noreferrer">{program.source.label}</a>
          : <span className="parenting-source-note">{program.source.label}</span>}
      </>}
    </div>
  );
}

