"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { bookingWindows, type BookingWindow, type Facility, type Opening, type Schedule } from "@/lib/schedule";
import {
  addDays, daysInMonth, fmtCountdown, fmtDate, fmtDateTime, fmtRelative, fmtShortDate, kstDateKey, kstHourMinute,
  WEEKDAYS, weekdayOf,
} from "@/lib/time"; // prettier-ignore

import { paletteOf } from "./palette";
import { holidayDataCovers, holidayNames, HOLIDAY_DATA_UNTIL } from "@/lib/holidays";

type State = { schedule: Schedule } | { error: string } | null;

const noop = () => () => {};
const FILTER_KEY = "tw.filter";
const DAY = 86400000;

/* ------------------------------------------------------------------ 최상위 */

export function ScheduleView() {
  // 화면은 현재 시각과 한국 날짜에 따라 달라지므로 브라우저에서만 그린다.
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const [state, setState] = useState<State>(null);

  useEffect(() => {
    fetch("/api/schedule")
      .then(async (r) => {
        const body = await r.json();
        setState(r.ok ? { schedule: body } : { error: body.error ?? `HTTP ${r.status}` });
      })
      .catch(() => setState({ error: "서버에 연결할 수 없습니다" }));
  }, []);

  if (!mounted || state === null) return <Skeleton />;
  if ("error" in state) {
    return (
      <Shell>
        <div className="rounded-2xl bg-rose-50 p-4 text-sm text-rose-900 dark:bg-rose-500/10 dark:text-rose-200">
          일정을 불러오지 못했습니다: {state.error}. 잠시 뒤 새로고침해 보세요.
        </div>
      </Shell>
    );
  }
  return <Dashboard schedule={state.schedule} />;
}

function Shell({ header, actions, children }: { header?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-stone-200/70 bg-stone-100/85 pt-[env(safe-area-inset-top)] backdrop-blur-xl dark:border-stone-800/70 dark:bg-stone-950/85">
        <div className="mx-auto flex max-w-5xl items-center gap-2.5 px-4 pt-3 pb-2">
          <Logo />
          <span className="text-[17px] font-bold tracking-tight">Tennis Watch</span>
          {actions && <div className="ml-auto">{actions}</div>}
        </div>
        {header}
      </header>
      <main className="mx-auto max-w-5xl px-4 pt-4 pb-[calc(3rem+env(safe-area-inset-bottom))]">{children}</main>
    </div>
  );
}

function Logo() {
  return (
    <svg aria-hidden viewBox="0 0 64 64" className="h-7 w-7 shrink-0">
      <defs>
        <clipPath id="logo-ball">
          <circle cx="32" cy="32" r="21" />
        </clipPath>
      </defs>
      <rect width="64" height="64" rx="16" fill="#1c1917" />
      <circle cx="32" cy="32" r="21" fill="#d4f04a" />
      <g clipPath="url(#logo-ball)" fill="none" stroke="#fafaf9" strokeWidth="3.4" strokeLinecap="round">
        <path d="M17 12c9 8 9 32 0 40" />
        <path d="M47 12c-9 8-9 32 0 40" />
      </g>
    </svg>
  );
}

function Skeleton() {
  const block = "skeleton rounded-2xl bg-stone-200/80 dark:bg-stone-800/70";
  return (
    <Shell header={<div className="mx-auto flex max-w-5xl gap-2 px-4 pb-3">{[0, 1, 2, 3, 4].map((i) => <div key={i} className={`${block} h-9 w-16 rounded-full`} />)}</div>}>
      <div className="grid gap-4 lg:grid-cols-[1fr_1.15fr]">
        <div className="space-y-4">
          <div className={`${block} h-48`} />
          <div className={`${block} h-64`} />
        </div>
        <div className="space-y-4">
          <div className={`${block} h-56`} />
          <div className={`${block} h-96`} />
        </div>
      </div>
      <span className="sr-only">불러오는 중</span>
    </Shell>
  );
}

/* ------------------------------------------------------------------ 본문 */

function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

function Dashboard({ schedule }: { schedule: Schedule }) {
  const now = useNow(30000);
  const today = kstDateKey(now);
  const facilityByLabel = useMemo(() => new Map(schedule.facilities.map((f) => [f.label, f])), [schedule.facilities]);

  // 시설 필터. 아무것도 고르지 않으면 전체다. 고른 값은 이 기기에만 기억한다.
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(FILTER_KEY) ?? "[]");
      if (Array.isArray(saved)) setPicked(saved.filter((l) => facilityByLabel.has(l)));
    } catch {
      /* 저장소를 쓸 수 없어도 화면은 동작한다 */
    }
  }, [facilityByLabel]);
  const updatePicked = (next: string[]) => {
    setPicked(next);
    try {
      localStorage.setItem(FILTER_KEY, JSON.stringify(next));
    } catch {
      /* 무시 */
    }
  };
  const shown = (label: string) => picked.length === 0 || picked.includes(label);

  const openings = useMemo(() => schedule.openings.filter((o) => shown(o.facility)), [schedule.openings, picked]); // eslint-disable-line react-hooks/exhaustive-deps
  const future = openings.filter((o) => o.opensAt >= now);
  const next = future[0] ?? null;
  const simultaneous = next ? future.filter((o) => o.opensAt === next.opensAt && o.key !== next.key) : [];

  const [sheetDay, setSheetDay] = useState<string | null>(null);
  const [sitesOpen, setSitesOpen] = useState(false);

  return (
    <Shell
      header={<FilterBar facilities={schedule.facilities} picked={picked} onChange={updatePicked} />}
      actions={
        <button
          type="button"
          onClick={() => setSitesOpen(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-sm font-semibold ring-1 ring-stone-200 hover:bg-stone-50 dark:bg-stone-900 dark:ring-stone-800 dark:hover:bg-stone-800"
        >
          <GlobeIcon /> 예약 사이트
        </button>
      }
    >
      {schedule.warnings.length > 0 && (
        <div className="mb-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
          {schedule.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </div>
      )}

      {/* 격자 칸은 기본 최소 너비가 내용 너비라, 가로 스크롤 줄이 칸을 넓히지 않게 min-w-0을 준다. */}
      <div className="grid gap-4 lg:grid-cols-[1fr_1.15fr] lg:items-start">
        <div className="min-w-0 space-y-4">
          {next ? (
            <NextOpening opening={next} also={simultaneous} facility={facilityByLabel.get(next.facility)} facilities={facilityByLabel} />
          ) : (
            <Card>
              <p className="text-sm text-stone-500">앞으로 예정된 오픈이 없습니다.</p>
            </Card>
          )}
          <Finder schedule={schedule} facilities={facilityByLabel} shown={shown} now={now} today={today} />
        </div>
        <div className="min-w-0 space-y-4">
          <Upcoming openings={future.filter((o) => o.key !== next?.key)} facilities={facilityByLabel} now={now} today={today} onPickDay={setSheetDay} />
          <MonthCalendar openings={openings} facilities={facilityByLabel} today={today} onPickDay={setSheetDay} />
          <Footer schedule={schedule} />
        </div>
      </div>

      {sitesOpen && <SitesSheet schedule={schedule} onClose={() => setSitesOpen(false)} />}

      {sheetDay && (
        <DaySheet
          day={sheetDay}
          onClose={() => setSheetDay(null)}
          openings={openings.filter((o) => kstDateKey(o.opensAt) === sheetDay)}
          windows={bookingWindows(schedule, sheetDay).filter((w) => shown(w.facility))}
          facilities={facilityByLabel}
          now={now}
        />
      )}
    </Shell>
  );
}

/* ------------------------------------------------------------------ 필터 */

function FilterBar({ facilities, picked, onChange }: { facilities: Facility[]; picked: string[]; onChange: (next: string[]) => void }) {
  const toggle = (label: string) => onChange(picked.includes(label) ? picked.filter((l) => l !== label) : [...picked, label]);
  const chip = (active: boolean) =>
    `flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors ${
      active
        ? "bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900"
        : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-50 dark:bg-stone-900 dark:text-stone-300 dark:ring-stone-800"
    }`;
  return (
    <div className="mx-auto max-w-5xl">
      <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-3" role="group" aria-label="시설 선택 (여러 개 선택 가능)">
        <button type="button" aria-pressed={picked.length === 0} onClick={() => onChange([])} className={chip(picked.length === 0)}>
          전체
        </button>
        {facilities.map((f) => {
          const active = picked.includes(f.label);
          return (
            <button key={f.label} type="button" aria-pressed={active} aria-label={f.label} onClick={() => toggle(f.label)} className={chip(active)}>
              <Dot facility={f} />
              {f.short ?? f.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 다음 오픈 */

function NextOpening({ opening, also, facility, facilities }: { opening: Opening; also: Opening[]; facility?: Facility; facilities: Map<string, Facility> }) {
  const now = useNow(1000);
  const left = opening.opensAt - now;
  const urgent = left < 3600000;
  const single = opening.targets.length === 1 ? opening.targets[0] : null;

  return (
    <section
      aria-label="다음 오픈"
      className={`relative overflow-hidden rounded-3xl bg-stone-900 p-5 text-white shadow-sm dark:bg-stone-800 ${urgent ? "ring-2 ring-lime-300" : "dark:ring-1 dark:ring-lime-300/25"}`}
    >
      <div aria-hidden className="pointer-events-none absolute -top-16 -right-16 h-48 w-48 rounded-full bg-lime-300/15 blur-2xl" />
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold tracking-wider text-lime-300 uppercase">다음 오픈</span>
        {opening.kind === "inferred" && <Pill tone="dark">추정</Pill>}
      </div>
      <div className="mt-3 flex items-center gap-2 text-[15px] font-semibold">
        <Dot facility={facility} kind={opening.kind} />
        {opening.facility}
      </div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-3">
        <span className="text-5xl leading-tight font-bold tracking-tight tabular-nums">{kstHourMinute(opening.opensAt)}</span>
        <span className="text-base text-stone-300">{fmtDate(kstDateKey(opening.opensAt))}</span>
      </div>
      <p className={`mt-1 text-sm font-medium tabular-nums ${urgent ? "text-lime-300" : "text-stone-300"}`} aria-live="off">
        {fmtCountdown(left)} 남음
      </p>
      <p className="mt-3 text-sm text-stone-400">{rangeText(opening)}</p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {single ? (
          <a href={single.url} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-1.5 rounded-full bg-lime-300 px-5 text-sm font-semibold text-stone-900 hover:bg-lime-200">
            예약하러 가기 <ArrowIcon />
          </a>
        ) : (
          opening.targets.map((t) => (
            <a key={t.url} href={t.url} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1 rounded-full bg-white/10 px-3.5 text-sm font-medium hover:bg-white/20">
              {t.title.replace("테니스장", "")} <ArrowIcon />
            </a>
          ))
        )}
      </div>
      {also.length > 0 && (
        <p className="mt-4 border-t border-white/10 pt-3 text-xs text-stone-400">
          같은 시각:{" "}
          {also.map((o, i) => (
            <span key={o.key} className="inline-flex items-center gap-1">
              {i > 0 && ", "}
              <Dot facility={facilities.get(o.facility)} kind={o.kind} small />
              {o.facility}
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ 이 날 치려면 */

function upcomingWeekend(today: string, weekday: 5 | 6, weeksAhead = 0): string {
  const diff = (weekday - weekdayOf(today) + 7) % 7;
  return addDays(today, diff + 7 * weeksAhead);
}

function Finder({ schedule, facilities, shown, now, today }: {
  schedule: Schedule; facilities: Map<string, Facility>; shown: (label: string) => boolean; now: number; today: string;
}) { // prettier-ignore
  const presets = [
    { label: "오늘", day: today },
    { label: "내일", day: addDays(today, 1) },
    { label: "이번 토", day: upcomingWeekend(today, 5) },
    { label: "이번 일", day: upcomingWeekend(today, 6) },
    { label: "다음 토", day: upcomingWeekend(today, 5, 1) },
  ];
  const [day, setDay] = useState(presets[2].day);
  const windows = bookingWindows(schedule, day)
    .filter((w) => shown(w.facility))
    .sort((a, b) => (a.opensAt ?? Infinity) - (b.opensAt ?? Infinity));

  return (
    <Card title="치고 싶은 날" hint="그 날짜를 예약할 수 있게 되는 시각">
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            aria-pressed={day === p.day}
            onClick={() => setDay(p.day)}
            className={`flex h-10 shrink-0 flex-col items-center justify-center rounded-xl px-3 leading-tight ${
              day === p.day ? "bg-lime-300 text-stone-900" : "bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300"
            }`}
          >
            <span className="text-[13px] font-semibold">{p.label}</span>
            <span className="text-[10px] opacity-70 tabular-nums">{fmtShortDate(p.day)}</span>
          </button>
        ))}
        <label className="relative flex h-10 shrink-0 items-center rounded-xl bg-stone-100 px-3 text-[13px] font-semibold text-stone-700 dark:bg-stone-800 dark:text-stone-300">
          <span>{presets.some((p) => p.day === day) ? "날짜 선택" : fmtShortDate(day)}</span>
          <input
            type="date"
            aria-label="날짜 직접 선택"
            min={today}
            value={day}
            onChange={(e) => e.target.value && setDay(e.target.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
      </div>

      <p className="mt-4 text-lg font-bold tracking-tight">{dateTitle(day)}</p>
      <ul className="mt-2 space-y-2">
        {windows.map((w, i) => (
          <WindowRow key={`${w.facility}-${i}`} window={w} facility={facilities.get(w.facility)} now={now} />
        ))}
      </ul>
      <p className="mt-3 text-xs text-stone-500 dark:text-stone-400">공휴일은 구분하지 못합니다. 빈자리는 예약 사이트에서 확인하세요.</p>
    </Card>
  );
}

function WindowRow({ window: w, facility, now }: { window: BookingWindow; facility?: Facility; now: number }) {
  const [open, setOpen] = useState(false);
  const chips = (facility?.note ?? "").split(" · ").filter(Boolean);
  const links = w.targets;
  const opened = w.opensAt !== null && w.opensAt <= now;

  return (
    <li className="rounded-2xl bg-stone-50 p-3 dark:bg-stone-800/50">
      <div className="flex items-start gap-3">
        <span className="mt-1.5">
          <Dot facility={facility} kind={w.kind === "none" ? undefined : w.kind} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold">{facility?.short ?? w.facility}</span>
            {w.opensAt === null ? (
              <span className="text-sm text-stone-500">공고 없음</span>
            ) : opened ? (
              <Pill tone="good">예약 열림</Pill>
            ) : (
              <Pill tone="info">{fmtRelative(w.opensAt, now)} 오픈</Pill>
            )}
            {w.kind === "inferred" && <Pill tone="muted">추정</Pill>}
          </div>
          {w.opensAt !== null && <p className="mt-0.5 text-sm text-stone-600 tabular-nums dark:text-stone-300">{fmtDateTime(w.opensAt)}</p>}
          {(chips.length > 0 || w.description || links.length > 1) && (
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="mt-1 text-xs font-medium text-stone-500 underline-offset-2 hover:underline dark:text-stone-400">
              {open ? "접기" : "자세히"}
            </button>
          )}
          {open && (
            <div className="mt-2 space-y-2">
              {w.description && <p className="text-xs text-stone-500 dark:text-stone-400">{w.description}{w.kind === "inferred" && " · 아직 공고가 없어 지난 회차로 추정"}</p>}
              {chips.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {chips.map((c) => (
                    <span key={c} className="rounded-md bg-white px-2 py-0.5 text-xs text-stone-600 ring-1 ring-stone-200 dark:bg-stone-900 dark:text-stone-300 dark:ring-stone-700">{c}</span>
                  ))}
                </div>
              )}
              {links.length > 1 && (
                <ul className="space-y-1">
                  {links.map((t) => (
                    <li key={t.url} className="flex items-center gap-2 text-sm">
                      <a href={t.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium hover:underline">
                        {t.title} <ArrowIcon />
                      </a>
                      {t.rawStatus && <span className="text-xs text-stone-500">{t.rawStatus}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
        {links.length === 1 && <LinkButton href={links[0].url} label={`${w.facility} 예약 사이트`} />}
      </div>
    </li>
  );
}

/* ------------------------------------------------------------------ 다가오는 오픈 */

function Upcoming({ openings, facilities, now, today, onPickDay }: {
  openings: Opening[]; facilities: Map<string, Facility>; now: number; today: string; onPickDay: (day: string) => void;
}) { // prettier-ignore
  const [expanded, setExpanded] = useState(false);
  const groups = useMemo(() => {
    const map = new Map<string, Opening[]>();
    for (const o of openings.filter((o) => o.opensAt < now + 7 * DAY)) {
      const key = kstDateKey(o.opensAt);
      map.set(key, [...(map.get(key) ?? []), o]);
    }
    return [...map.entries()];
  }, [openings, now]);
  const visible = expanded ? groups : groups.slice(0, 3);

  const dayLabel = (day: string) => (day === today ? "오늘" : day === addDays(today, 1) ? "내일" : dateTitle(day));

  return (
    <Card title="다가오는 오픈" hint="앞으로 7일">
      {groups.length === 0 ? (
        <p className="text-sm text-stone-500">7일 안에 예정된 오픈이 없습니다.</p>
      ) : (
        <div className="space-y-4">
          {visible.map(([day, list]) => (
            <div key={day}>
              <h3 className="mb-1 flex items-baseline gap-2 text-sm font-semibold">
                {dayLabel(day)}
                {(day === today || day === addDays(today, 1)) && <span className="text-xs font-normal text-stone-500">{fmtShortDate(day)}</span>}
              </h3>
              <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                {list.map((o) => {
                  const facility = facilities.get(o.facility);
                  return (
                    <li key={o.key} className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onPickDay(day)}
                        className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 text-left"
                        aria-label={`${fmtDateTime(o.opensAt)} ${o.facility} ${rangeText(o)} 자세히`}
                      >
                        <span className="w-12 shrink-0 text-[15px] font-bold tabular-nums">{kstHourMinute(o.opensAt)}</span>
                        <Dot facility={facility} kind={o.kind} />
                        <span className="shrink-0 font-medium">{facility?.short ?? o.facility}</span>
                        <span className="min-w-0 truncate text-sm text-stone-500 dark:text-stone-400">→ {rangeText(o)}</span>
                        {o.kind === "inferred" && <Pill tone="muted">추정</Pill>}
                      </button>
                      {o.targets.length === 1 && <LinkButton href={o.targets[0].url} label={`${o.facility} 예약 사이트`} subtle />}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {groups.length > 3 && (
            <button type="button" onClick={() => setExpanded(!expanded)} className="h-10 w-full rounded-xl bg-stone-100 text-sm font-medium text-stone-700 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:hover:bg-stone-700">
              {expanded ? "접기" : `${groups.length - 3}일 더 보기`}
            </button>
          )}
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ 달력 */

function MonthCalendar({ openings, facilities, today, onPickDay }: {
  openings: Opening[]; facilities: Map<string, Facility>; today: string; onPickDay: (day: string) => void;
}) { // prettier-ignore
  const [month, setMonth] = useState(today.slice(0, 7));
  const [y, m] = month.split("-").map(Number);
  const days = Array.from({ length: daysInMonth(y, m) }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  const byDay = useMemo(() => {
    const map = new Map<string, Opening[]>();
    for (const o of openings) {
      const key = kstDateKey(o.opensAt);
      map.set(key, [...(map.get(key) ?? []), o]);
    }
    return map;
  }, [openings]);
  const move = (delta: number) => {
    const index = y * 12 + (m - 1) + delta;
    setMonth(`${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`);
  };

  return (
    <Card>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold tracking-tight tabular-nums">
          {y}년 {m}월
        </h2>
        <div className="flex items-center gap-1">
          <IconButton label="이전 달" onClick={() => move(-1)}>‹</IconButton>
          <button type="button" onClick={() => setMonth(today.slice(0, 7))} className="h-9 rounded-full px-3 text-sm font-medium text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800">
            오늘
          </button>
          <IconButton label="다음 달" onClick={() => move(1)}>›</IconButton>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-7 text-center text-xs font-medium text-stone-400">
        {WEEKDAYS.map((name, i) => (
          <div key={name} className={`pb-2 ${i === 5 ? "text-sky-600 dark:text-sky-400" : i === 6 ? "text-rose-600 dark:text-rose-400" : ""}`}>{name}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: weekdayOf(days[0]) }, (_, i) => <div key={`b${i}`} />)}
        {days.map((day) => {
          const list = byDay.get(day) ?? [];
          // 시설마다 막대 하나. 같은 날 여러 번 열려도 한 번만 그린다.
          const bars = [...new Map(list.map((o) => [o.facility, o])).values()];
          const isToday = day === today;
          const weekday = weekdayOf(day);
          const holiday = holidayNames(day);
          return (
            <button
              key={day}
              type="button"
              onClick={() => onPickDay(day)}
              aria-label={`${dateTitle(day)}${list.length ? `, ${bars.map((b) => b.facility).join(", ")} 오픈` : ""}`}
              className={`flex aspect-[1/1.15] flex-col items-center rounded-xl pt-1.5 transition-colors lg:aspect-auto lg:h-16 hover:bg-stone-100 dark:hover:bg-stone-800 ${day < today ? "opacity-40" : ""}`}
            >
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full text-sm tabular-nums ${
                  isToday ? "bg-lime-300 font-bold text-stone-900" : weekday === 6 || holiday ? "text-rose-600 dark:text-rose-400" : weekday === 5 ? "text-sky-600 dark:text-sky-400" : ""
                }`}
              >
                {Number(day.slice(8))}
              </span>
              <span className="mt-auto mb-1.5 flex w-full flex-col items-center gap-[3px] px-1.5">
                {bars.slice(0, 4).map((o) => {
                  const p = paletteOf(facilities.get(o.facility)?.color);
                  return <span key={o.facility} className={`h-[3px] w-full rounded-full ${o.kind === "inferred" ? `border ${p.border} bg-transparent` : p.dot}`} />;
                })}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-stone-500 dark:text-stone-400">막대 색은 시설, 테두리만 있는 막대는 추정입니다. 빨간 날짜는 일요일·공휴일입니다. 날짜를 누르면 자세히 봅니다.</p>
      {!holidayDataCovers(`${month}-01`) && (
        <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">{HOLIDAY_DATA_UNTIL + 1}년 공휴일 정보가 아직 없어 공휴일을 표시하지 않습니다.</p>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ 날짜 상세 시트 */

function DaySheet({ day, onClose, openings, windows, facilities, now }: {
  day: string; onClose: () => void; openings: Opening[]; windows: BookingWindow[]; facilities: Map<string, Facility>; now: number;
}) { // prettier-ignore
  const sorted = [...windows].sort((a, b) => (a.opensAt ?? Infinity) - (b.opensAt ?? Infinity));

  return (
    <Sheet title={dateTitle(day)} onClose={onClose}>
        <h3 className="mt-5 mb-2 text-sm font-semibold text-stone-500 dark:text-stone-400">이 날 열리는 예약</h3>
        {openings.length === 0 ? (
          <p className="text-sm text-stone-500">없습니다.</p>
        ) : (
          <ul className="space-y-2">
            {openings.map((o) => {
              const facility = facilities.get(o.facility);
              return (
                <li key={o.key} className="rounded-2xl bg-stone-50 p-3 dark:bg-stone-800/50">
                  <div className="flex items-center gap-3">
                    <span className="w-12 shrink-0 text-[15px] font-bold tabular-nums">{kstHourMinute(o.opensAt)}</span>
                    <Dot facility={facility} kind={o.kind} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{o.facility}</span>
                        {o.kind === "inferred" && <Pill tone="muted">추정</Pill>}
                        {o.opensAt > now && <Pill tone="info">{fmtRelative(o.opensAt, now)}</Pill>}
                      </div>
                      <p className="text-sm text-stone-500 dark:text-stone-400">{rangeText(o)}</p>
                    </div>
                    {o.targets.length === 1 && <LinkButton href={o.targets[0].url} label={`${o.facility} 예약 사이트`} />}
                  </div>
                  {o.targets.length > 1 && (
                    <div className="mt-2 flex flex-wrap gap-1.5 pl-[3.75rem]">
                      {o.targets.map((t) => (
                        <a key={t.url} href={t.url} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-full bg-white px-3 text-xs font-medium ring-1 ring-stone-200 dark:bg-stone-900 dark:ring-stone-700">
                          {t.title.length > 24 ? `${t.title.slice(0, 24)}…` : t.title} <ArrowIcon />
                        </a>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <h3 className="mt-6 mb-2 text-sm font-semibold text-stone-500 dark:text-stone-400">이 날 치려면</h3>
        <ul className="space-y-2">
          {sorted.map((w, i) => (
            <WindowRow key={`${w.facility}-${i}`} window={w} facility={facilities.get(w.facility)} now={now} />
          ))}
        </ul>
    </Sheet>
  );
}

/** 휴대폰은 아래에서 올라오는 시트, 넓은 화면은 가운데 창 */
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="닫기" tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" />
      <div className="relative max-h-[88dvh] w-full overflow-y-auto rounded-t-3xl bg-white px-4 pt-2 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl sm:max-w-lg sm:rounded-3xl sm:pt-4 dark:bg-stone-900">
        <div aria-hidden className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-stone-300 sm:hidden dark:bg-stone-700" />
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold tracking-tight">{title}</h2>
          <button ref={closeRef} type="button" onClick={onClose} className="h-9 rounded-full bg-stone-100 px-3.5 text-sm font-medium dark:bg-stone-800">
            닫기
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 예약 사이트 바로가기 */

const WEEK_NAMES = ["첫째", "둘째", "셋째", "넷째", "다섯째"];

/** "매일 14:00 · 14일 뒤 하루치" 같은 오픈 규칙 한 줄 요약 */
function ruleSummary(facility: Facility, notices: Schedule["notices"]): string {
  const rolling = facility.rolling ?? notices.find((n) => n.facility === facility.label && n.rolling)?.rolling;
  if (rolling) return `매일 ${String(rolling.hour).padStart(2, "0")}:00 · ${rolling.daysBefore}일 뒤 하루치`;
  if (facility.rules.length === 0) return "공고마다 다름";
  const days = facility.rules.map((r) =>
    r.weekOfMonth !== undefined && r.weekday !== undefined ? `${WEEK_NAMES[r.weekOfMonth - 1]} 주 ${WEEKDAYS[r.weekday]}요일 ${r.time}` : `${r.dayOfMonth}일 ${r.time}`,
  );
  const covers = facility.rules.length === 1 && facility.rules[0].covers.monthOffset === 1 && facility.rules[0].covers.startDay === 1 ? " · 다음 달 전체" : "";
  return `매월 ${days.join(", ")}${covers}${facility.ruleKind === "inferred" ? " (추정)" : ""}`;
}

function SitesSheet({ schedule, onClose }: { schedule: Schedule; onClose: () => void }) {
  return (
    <Sheet title="예약 사이트" onClose={onClose}>
      <ul className="mt-4 space-y-2">
        {schedule.facilities.map((f) => {
          // 서울시 시설은 공고마다 예약 페이지가 따로 있다. 지금 목록에 있는 공고를 바로가기로 쓴다.
          const pages = f.links.length > 0 ? f.links : schedule.notices.filter((n) => n.facility === f.label).map((n) => ({ title: n.title, url: n.url }));
          const chips = (f.note ?? "").split(" · ").filter(Boolean);
          return (
            <li key={f.label} className="rounded-2xl bg-stone-50 p-3.5 dark:bg-stone-800/50">
              <div className="flex items-center gap-2">
                <Dot facility={f} />
                <span className="font-semibold">{f.label}</span>
              </div>
              <p className="mt-1 text-sm font-medium text-stone-700 tabular-nums dark:text-stone-200">{ruleSummary(f, schedule.notices)}</p>
              {chips.length > 0 && <p className="mt-1 text-xs leading-relaxed text-stone-500 dark:text-stone-400">{chips.join(" · ")}</p>}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {pages.map((t) => (
                  <a key={t.url} href={t.url} target="_blank" rel="noreferrer" className="inline-flex h-9 max-w-full items-center gap-1 rounded-full bg-stone-900 px-3.5 text-sm font-medium text-white hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900">
                    <span className="truncate">{shortTitle(t.title, f.label)}</span> <ArrowIcon />
                  </a>
                ))}
                {f.infoUrl && (
                  <a href={f.infoUrl} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1 rounded-full bg-white px-3.5 text-sm font-medium ring-1 ring-stone-200 hover:bg-stone-100 dark:bg-stone-900 dark:ring-stone-700">
                    이용안내 <ArrowIcon />
                  </a>
                )}
                {f.site && (
                  <a href={f.site.url} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1 rounded-full bg-white px-3.5 text-sm font-medium ring-1 ring-stone-200 hover:bg-stone-100 dark:bg-stone-900 dark:ring-stone-700">
                    사이트 첫 화면 <ArrowIcon />
                  </a>
                )}
              </div>
              {f.site && <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">{f.site.name}</p>}
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-xs text-stone-500 dark:text-stone-400">예약 페이지는 대부분 로그인이 필요합니다. 오픈 직전에 미리 로그인해 두세요.</p>
    </Sheet>
  );
}

/** 공고명에서 시설 이름을 빼 바로가기 버튼을 짧게 만든다. 예: "동부 도로사업소 테니스장 A코트 평일주간 12월1일~15일" → "A코트 평일주간 12월1일~15일" */
function shortTitle(title: string, facility: string): string {
  const cleaned = title
    .replace(/^.*?테니스장\s*/, "")
    .replace(facility, "")
    .trim();
  return cleaned || title;
}

/* ------------------------------------------------------------------ 바닥글 */

function Footer({ schedule }: { schedule: Schedule }) {
  return (
    <details className="group rounded-2xl px-1 text-xs text-stone-500 dark:text-stone-400">
      <summary className="flex cursor-pointer list-none items-center justify-between py-2">
        <span>데이터 기준 {fmtDateTime(schedule.generatedAt)}</span>
        <span className="underline-offset-2 group-open:hidden hover:underline">출처와 안내</span>
      </summary>
      <p className="leading-relaxed">
        서울시 공공서비스예약 데이터(출처: 서울특별시, 서울 열린데이터광장)와 송파구공공체육시설 통합사이트·대치유수지체육공원·올림픽테니스장·성남도시개발공사의
        예약 안내로 만든 일정입니다. 날짜·시간대별 빈자리는 예약 사이트에서 확인하세요.
        {schedule.source === "html" && " 지금은 Open API 대신 예약 사이트 목록을 사용했습니다."}
      </p>
    </details>
  );
}

/* ------------------------------------------------------------------ 작은 부품 */

function rangeText(o: Opening): string {
  if (!o.useStart || !o.useEnd) return o.description ?? "";
  if (o.useStart === o.useEnd) return `${fmtShortDate(o.useStart)} 이용`;
  const [sy, sm] = o.useStart.split("-").map(Number);
  const wholeMonth = o.useStart.endsWith("-01") && o.useEnd === `${o.useStart.slice(0, 8)}${String(daysInMonth(sy, sm)).padStart(2, "0")}`;
  if (wholeMonth) return `${sm}월 전체 이용`;
  return `${fmtShortDate(o.useStart)}~${fmtShortDate(o.useEnd)} 이용`;
}

function Card({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl bg-white p-4 shadow-[0_1px_2px_rgb(0_0_0/0.04)] ring-1 ring-stone-200/70 sm:p-5 dark:bg-stone-900 dark:ring-stone-800">
      {title && (
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold tracking-tight">{title}</h2>
          {hint && <span className="text-xs text-stone-500 dark:text-stone-400">{hint}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

/** 시설 색 점. 추정은 테두리만 그린다. */
function Dot({ facility, kind, small }: { facility?: Facility; kind?: Opening["kind"] | BookingWindow["kind"]; small?: boolean }) {
  const p = paletteOf(facility?.color);
  const size = small ? "h-2 w-2" : "h-2.5 w-2.5";
  return <span aria-hidden className={`inline-block shrink-0 rounded-full ${size} ${kind === "inferred" ? `border-2 ${p.border}` : p.dot}`} />;
}

function Pill({ tone, children }: { tone: "good" | "info" | "muted" | "dark"; children: ReactNode }) {
  const styles = {
    good: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
    info: "bg-sky-500/12 text-sky-700 dark:text-sky-300",
    muted: "bg-stone-500/12 text-stone-600 dark:text-stone-300",
    dark: "bg-white/10 text-stone-200",
  }[tone];
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${styles}`}>{children}</span>;
}

function GlobeIcon() {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6">
      <circle cx="8" cy="8" r="6.2" />
      <path d="M1.8 8h12.4M8 1.8c1.8 1.9 2.6 4 2.6 6.2S9.8 12.3 8 14.2M8 1.8C6.2 3.7 5.4 5.8 5.4 8s.8 4.3 2.6 6.2" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 11 11 5M6 5h5v5" />
    </svg>
  );
}

function LinkButton({ href, label, subtle }: { href: string; label: string; subtle?: boolean }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
        subtle ? "text-stone-400 hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-stone-800 dark:hover:text-stone-100" : "bg-stone-900 text-white hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900"
      }`}
    >
      <ArrowIcon />
    </a>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="flex h-9 w-9 items-center justify-center rounded-full text-xl text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800">
      {children}
    </button>
  );
}

/** "12월 25일 (금) · 기독탄신일" */
function dateTitle(day: string): string {
  const names = holidayNames(day);
  return names ? `${fmtDate(day)} · ${names.join(", ")}` : fmtDate(day);
}
