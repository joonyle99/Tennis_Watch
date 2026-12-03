// 예약 오픈 일정 계산. 서버(데이터 만들기)와 브라우저(날짜 조회) 양쪽에서 쓴다.
import type { FacilityColor, MonthlyRule, RollingRule, WatchedPlace } from "../watch.config";
import type { DayType, Notice, NoticeDetail, Status } from "./seoul";
import { dayTypeOf } from "./seoul";
import { isHoliday, isOffDay } from "./holidays";
import { addDays, daysInMonth, kstDateKey, kstToMs, weekdayOf } from "./time";

export interface WatchedNotice {
  id: string;
  facility: string;
  title: string;
  url: string;
  rawStatus: string | null;
  status: Status;
  dayType: DayType;
  receptionStart: number | null;
  receptionEnd: number | null;
  useStart: string | null;
  useEnd: string | null;
  rolling: { daysBefore: number; hour: number } | null;
}

/** notice: 공고의 접수 시작 / rolling: 매일 열림 / rule: 사이트에 안내된 규칙 / inferred: 관측으로 추정 */
export type OpeningKind = "notice" | "rolling" | "rule" | "inferred";

export interface Facility {
  label: string;
  short?: string;
  color?: FacilityColor;
  /** 서울시 공고를 찾을 장소명. 규칙만으로 계산하는 시설은 null */
  place: string | null;
  rules: MonthlyRule[];
  /** "이용일 N일 전" 규칙. 공고 없이 규칙만으로 매일 열리는 시설에 쓴다. */
  rolling?: RollingRule;
  /** 규칙의 종류. rule이면 사이트 안내, inferred면 관측 추정 */
  ruleKind: "rule" | "inferred";
  links: { title: string; url: string }[];
  note?: string;
  /** 오픈 규칙의 근거 페이지(이용안내) */
  infoUrl?: string;
  site?: { name: string; url: string };
}

export interface Opening {
  key: string;
  facility: string;
  opensAt: number;
  kind: OpeningKind;
  useStart: string | null;
  useEnd: string | null;
  targets: { title: string; url: string }[];
  description?: string;
}

export interface Schedule {
  generatedAt: number;
  source: "openapi" | "html";
  facilities: Facility[];
  notices: WatchedNotice[];
  openings: Opening[];
  warnings: string[];
}

/** 목록과 상세를 합쳐 관심 시설의 공고만 남긴다. 상세 값이 있으면 상세가 우선한다. */
export function mergeNotices(list: Notice[], details: Map<string, NoticeDetail>, places: WatchedPlace[]): WatchedNotice[] {
  const labelOf = new Map(places.map((p) => [p.place, p.label]));
  return list
    .filter((n) => n.place && labelOf.has(n.place))
    .map((n) => {
      const d = details.get(n.id);
      const rolling = d?.openDaysBefore != null && d.openHour != null ? { daysBefore: d.openDaysBefore, hour: d.openHour } : null;
      return {
        id: n.id,
        facility: labelOf.get(n.place!)!,
        title: n.title,
        url: n.url,
        // 목록이 더 자주 갱신되므로 상태는 목록 값을 쓴다.
        rawStatus: n.rawStatus,
        status: n.status,
        dayType: dayTypeOf(n.title),
        receptionStart: d?.receptionStart ?? n.receptionStart,
        receptionEnd: d?.receptionEnd ?? n.receptionEnd,
        useStart: d?.useStart ?? n.useStart,
        useEnd: d?.useEnd ?? n.useEnd,
        rolling,
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title, "ko"));
}

/**
 * 이 공고로 그 날짜를 이용할 수 있는지(이용 기간과 평일/주말 구분).
 * 서울시 공고는 "평일"과 "주말 및 공휴일"로 나뉘므로, 평일에 든 공휴일은 주말 공고로 본다.
 */
export function covers(notice: WatchedNotice, dateKey: string): boolean {
  if (!notice.useStart || !notice.useEnd || dateKey < notice.useStart || dateKey > notice.useEnd) return false;
  if (notice.dayType === "WEEKDAY") return !isOffDay(dateKey);
  if (notice.dayType === "WEEKEND") return isOffDay(dateKey);
  return true;
}

export function rollingOpensAt(dateKey: string, rolling: { daysBefore: number; hour: number }): number {
  return kstToMs(addDays(dateKey, -rolling.daysBefore), rolling.hour);
}

function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function shiftMonth(year: number, month: number, delta: number): [number, number] {
  const index = year * 12 + (month - 1) + delta;
  return [Math.floor(index / 12), (index % 12) + 1];
}

/** 추정 규칙의 오픈 하나가 여는 이용일 범위 */
function ruleRange(rule: MonthlyRule, year: number, month: number): [string, string] {
  const [uy, um] = shiftMonth(year, month, rule.covers.monthOffset);
  const last = daysInMonth(uy, um);
  const day = (d: number) => `${monthKey(uy, um)}-${String(Math.min(d, last)).padStart(2, "0")}`;
  return [day(rule.covers.startDay), day(rule.covers.endDay)];
}

/** 그달의 "N째 주 X요일" 날짜. 1일이 든 주가 첫째 주이고 주는 일요일에 시작한다. 그달을 벗어나면 null. */
export function nthWeekDay(year: number, month: number, week: number, weekday: number): string | null {
  const first = `${monthKey(year, month)}-01`;
  // 1일이 든 주의 일요일. weekdayOf는 월요일 0 ~ 일요일 6이다.
  const sunday = addDays(first, -((weekdayOf(first) + 1) % 7));
  const day = addDays(sunday, 7 * (week - 1) + ((weekday + 1) % 7));
  return day.slice(0, 7) === monthKey(year, month) ? day : null;
}

export function ruleDay(rule: MonthlyRule, year: number, month: number): string | null {
  if (rule.weekOfMonth !== undefined && rule.weekday !== undefined) return nthWeekDay(year, month, rule.weekOfMonth, rule.weekday);
  if (rule.dayOfMonth === undefined || rule.dayOfMonth > daysInMonth(year, month)) return null;
  const day = `${monthKey(year, month)}-${String(rule.dayOfMonth).padStart(2, "0")}`;
  if (!rule.offDayToNextWeekday) return day;
  let next = day;
  while (isOffDay(next)) next = addDays(next, 1);
  return next;
}

export const HOLIDAY_CAUTION = "공휴일이라 실제 오픈일이 다를 수 있음";

/** 사이트가 공휴일 처리를 안내하지 않은 규칙이 공휴일에 걸리면 설명에 주의 문구를 붙인다. */
function withHolidayCaution(rule: MonthlyRule, at: number): string {
  if (rule.offDayToNextWeekday || !isHoliday(kstDateKey(at))) return rule.description;
  return `${rule.description} · ${HOLIDAY_CAUTION}`;
}

function ruleOpensAt(rule: MonthlyRule, year: number, month: number): number | null {
  const day = ruleDay(rule, year, month);
  if (day === null) return null;
  const [h, m] = rule.time.split(":").map(Number);
  return kstToMs(day, h, m);
}

/** from ~ to 사이의 예약 오픈. 같은 시설·같은 시각의 오픈은 하나로 묶는다. */
export function buildOpenings(
  notices: WatchedNotice[],
  facilities: Schedule["facilities"],
  now: number,
  from: number,
  to: number,
): Opening[] {
  const groups = new Map<string, Opening>();
  const add = (
    facility: string, opensAt: number, kind: OpeningKind, useStart: string | null, useEnd: string | null,
    targets: { title: string; url: string }[] = [], description?: string,
  ) => {
    const key = `${facility}|${opensAt}|${kind}`;
    const group = groups.get(key) ?? { key, facility, opensAt, kind, useStart, useEnd, targets: [], description };
    for (const target of targets) {
      if (!group.targets.some((t) => t.url === target.url)) group.targets.push({ title: target.title, url: target.url });
    }
    groups.set(key, group);
  };

  for (const notice of notices) {
    if (notice.rolling) {
      // 매일 열리는 공고: 이용일마다 N일 전 H시에 열린다.
      const first = addDays(kstDateKey(from), notice.rolling.daysBefore);
      const last = addDays(kstDateKey(to), notice.rolling.daysBefore);
      for (let day = first; day <= last; day = addDays(day, 1)) {
        if (!covers(notice, day)) continue;
        const at = rollingOpensAt(day, notice.rolling);
        if (at < from || at > to) continue;
        if (notice.receptionStart !== null && at < notice.receptionStart) continue;
        if (notice.receptionEnd !== null && at > notice.receptionEnd) continue;
        add(notice.facility, at, "rolling", day, day, [notice]);
      }
    } else if (notice.receptionStart !== null && notice.receptionStart >= from && notice.receptionStart <= to) {
      add(notice.facility, notice.receptionStart, "notice", notice.useStart, notice.useEnd, [notice]);
    }
  }

  // 규칙만으로 매일 열리는 시설(올림픽테니스장 등)
  for (const facility of facilities) {
    if (!facility.rolling) continue;
    const rolling = { daysBefore: facility.rolling.daysBefore, hour: facility.rolling.hour };
    const last = addDays(kstDateKey(to), rolling.daysBefore);
    for (let day = addDays(kstDateKey(from), rolling.daysBefore); day <= last; day = addDays(day, 1)) {
      const at = rollingOpensAt(day, rolling);
      if (at >= from && at <= to) add(facility.label, at, facility.ruleKind, day, day, facility.links, facility.rolling.description);
    }
  }

  // 반복 규칙. 추정 규칙은 아직 공고가 없는 앞으로의 회차만, 사이트에 안내된 규칙은 지난 회차도 보여 준다.
  for (const facility of facilities) {
    const inferred = facility.ruleKind === "inferred";
    for (const rule of facility.rules) {
      const start = kstDateKey(from);
      let [y, m] = [Number(start.slice(0, 4)), Number(start.slice(5, 7))];
      const endMonth = kstDateKey(to).slice(0, 7);
      for (; monthKey(y, m) <= endMonth; [y, m] = shiftMonth(y, m, 1)) {
        const at = ruleOpensAt(rule, y, m);
        if (at === null || at < from || at > to || (inferred && at < now)) continue;
        const [useStart, useEnd] = ruleRange(rule, y, m);
        const posted = notices.some(
          (n) => n.facility === facility.label && !n.rolling && n.useStart && n.useEnd && n.useStart <= useEnd && n.useEnd >= useStart,
        );
        if (!posted) add(facility.label, at, facility.ruleKind, useStart, useEnd, facility.links, withHolidayCaution(rule, at));
      }
    }
  }

  return [...groups.values()].sort((a, b) => a.opensAt - b.opensAt || a.facility.localeCompare(b.facility, "ko"));
}

export interface BookingWindow {
  facility: string;
  kind: OpeningKind | "none";
  opensAt: number | null;
  targets: { title: string; url: string; rawStatus: string | null; status: Status }[];
  description?: string;
}

/** 그 날짜에 치려면 언제 예약이 열리는지, 시설별로. */
export function bookingWindows(schedule: Schedule, dateKey: string): BookingWindow[] {
  const result: BookingWindow[] = [];
  for (const facility of schedule.facilities) {
    const matching = schedule.notices.filter((n) => n.facility === facility.label && covers(n, dateKey));
    const byTime = new Map<string, BookingWindow>();
    for (const notice of matching) {
      const opensAt = notice.rolling ? rollingOpensAt(dateKey, notice.rolling) : notice.receptionStart;
      const kind: OpeningKind = notice.rolling ? "rolling" : "notice";
      const key = `${opensAt}|${kind}`;
      const entry = byTime.get(key) ?? { facility: facility.label, kind, opensAt, targets: [] };
      entry.targets.push({ title: notice.title, url: notice.url, rawStatus: notice.rawStatus, status: notice.status });
      byTime.set(key, entry);
    }
    if (byTime.size > 0) {
      result.push(...byTime.values());
      continue;
    }
    const links = facility.links.map((l) => ({ ...l, rawStatus: null, status: "UNKNOWN" as Status }));
    if (facility.rolling) {
      const opensAt = rollingOpensAt(dateKey, facility.rolling);
      result.push({ facility: facility.label, kind: facility.ruleKind, opensAt, targets: links, description: facility.rolling.description });
      continue;
    }
    // 공고가 없으면 반복 규칙으로 계산한다.
    const [y, m, d] = dateKey.split("-").map(Number);
    let fromRule: BookingWindow | null = null;
    for (const rule of facility.rules) {
      if (d < rule.covers.startDay || d > rule.covers.endDay) continue;
      const [oy, om] = shiftMonth(y, m, -rule.covers.monthOffset);
      const at = ruleOpensAt(rule, oy, om);
      if (at !== null) {
        const targets = facility.links.map((l) => ({ ...l, rawStatus: null, status: "UNKNOWN" as Status }));
        fromRule = { facility: facility.label, kind: facility.ruleKind, opensAt: at, targets, description: withHolidayCaution(rule, at) };
      }
    }
    result.push(fromRule ?? { facility: facility.label, kind: "none", opensAt: null, targets: [] });
  }
  return result;
}
