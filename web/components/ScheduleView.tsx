"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";

import { bookingWindows, type Opening, type Schedule } from "@/lib/schedule";
import { daysInMonth, fmtDate, fmtDateTime, fmtRelative, kstDateKey, kstHourMinute, WEEKDAYS, weekdayOf } from "@/lib/time";

type State = { schedule: Schedule } | { error: string } | null;

const noop = () => () => {};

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

  return (
    <div className="mx-auto max-w-3xl px-4 pt-4 pb-[calc(2.5rem+env(safe-area-inset-bottom))]">
      <header className="mb-4 flex items-center gap-2">
        <span aria-hidden className="h-3 w-3 rounded-full bg-lime-400 ring-2 ring-emerald-700" />
        <h1 className="text-lg font-bold">Tennis Watch</h1>
        <span className="text-sm text-stone-500 dark:text-stone-400">예약 오픈 달력</span>
      </header>
      {!mounted || state === null ? (
        <p className="text-sm text-stone-500">불러오는 중…</p>
      ) : "error" in state ? (
        <Note tone="bad">일정을 불러오지 못했습니다: {state.error}. 잠시 뒤 새로고침해 보세요.</Note>
      ) : (
        <Calendar schedule={state.schedule} />
      )}
    </div>
  );
}

function Calendar({ schedule }: { schedule: Schedule }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const today = kstDateKey(now);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [facility, setFacility] = useState<string>("all");

  const openings = useMemo(
    () => schedule.openings.filter((o) => facility === "all" || o.facility === facility),
    [schedule.openings, facility],
  );
  const byDay = useMemo(() => {
    const map = new Map<string, Opening[]>();
    for (const o of openings) {
      const key = kstDateKey(o.opensAt);
      map.set(key, [...(map.get(key) ?? []), o]);
    }
    return map;
  }, [openings]);

  // 전체 보기에서는 시설마다 가장 가까운 오픈을 하나씩 보여 준다. 매일 열리는 시설이 목록을 다 차지하지 않게 한다.
  const future = openings.filter((o) => o.opensAt >= now);
  const upcoming =
    facility === "all"
      ? schedule.facilities.flatMap((f) => future.filter((o) => o.facility === f.label).slice(0, 2)).sort((a, b) => a.opensAt - b.opensAt)
      : future.slice(0, 5);
  const [y, m] = month.split("-").map(Number);
  const days = Array.from({ length: daysInMonth(y, m) }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  const moveMonth = (delta: number) => {
    const index = y * 12 + (m - 1) + delta;
    const next = `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
    setMonth(next);
    setSelected(next === today.slice(0, 7) ? today : `${next}-01`);
  };
  const windows = bookingWindows(schedule, selected).filter((w) => facility === "all" || w.facility === facility);

  return (
    <div className="space-y-4">
      {schedule.warnings.length > 0 && (
        <Note tone="warn">
          {schedule.warnings.map((w) => (
            <span key={w} className="block">{w}</span>
          ))}
        </Note>
      )}

      <Card title="다가오는 오픈" hint={facility === "all" ? "시설마다 가까운 2건씩 보여 줍니다." : undefined}>
        {upcoming.length === 0 ? (
          <p className="text-sm text-stone-500">예정된 오픈이 없습니다.</p>
        ) : (
          <ul className="divide-y divide-stone-200 dark:divide-stone-800">
            {upcoming.map((o) => (
              <OpeningItem key={o.key} opening={o} now={now} showDate onPick={() => { setMonth(kstDateKey(o.opensAt).slice(0, 7)); setSelected(kstDateKey(o.opensAt)); }} />
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <Button onClick={() => moveMonth(-1)} label="이전 달">‹</Button>
            <h2 className="w-28 text-center text-lg font-bold tabular-nums">{y}년 {m}월</h2>
            <Button onClick={() => moveMonth(1)} label="다음 달">›</Button>
          </div>
          <Button onClick={() => { setMonth(today.slice(0, 7)); setSelected(today); }}>오늘</Button>
          {/* 시설이 늘어나도 좁은 화면에서 가려지지 않게 줄을 바꿔 놓는다. */}
          <div className="flex w-full flex-wrap gap-1 sm:ml-auto sm:w-auto sm:justify-end" role="group" aria-label="시설">
            {["all", ...schedule.facilities.map((f) => f.label)].map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={facility === name}
                onClick={() => setFacility(name)}
                className={`min-h-9 rounded-full border px-3 text-sm whitespace-nowrap ${
                  facility === name
                    ? "border-emerald-700 bg-emerald-700 text-white"
                    : "border-stone-300 bg-white dark:border-stone-700 dark:bg-stone-900"
                }`}
              >
                {name === "all" ? "전체" : name}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-7 gap-1 text-center text-xs font-medium text-stone-500 dark:text-stone-400">
          {WEEKDAYS.map((name, i) => (
            <div key={name} className={i === 5 ? "text-sky-700 dark:text-sky-400" : i === 6 ? "text-rose-700 dark:text-rose-400" : ""}>{name}</div>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {Array.from({ length: weekdayOf(days[0]) }, (_, i) => <div key={`b${i}`} />)}
          {days.map((day) => {
            const list = byDay.get(day) ?? [];
            const kinds = new Set(list.map((o) => o.kind));
            return (
              <button
                key={day}
                type="button"
                onClick={() => setSelected(day)}
                aria-pressed={day === selected}
                aria-label={`${fmtDate(day)}${list.length ? `, 오픈 ${list.length}건` : ""}`}
                className={`flex min-h-14 flex-col rounded-lg border p-1 text-left sm:min-h-16 sm:p-1.5 ${
                  day === selected
                    ? "border-emerald-700 bg-emerald-50 dark:bg-emerald-950"
                    : "border-stone-200 bg-white hover:bg-stone-50 dark:border-stone-800 dark:bg-stone-900 dark:hover:bg-stone-800"
                } ${day < today ? "opacity-50" : ""}`}
              >
                <span className={`text-sm tabular-nums ${day === today ? "font-bold text-emerald-700 dark:text-emerald-400" : ""}`}>{Number(day.slice(8))}</span>
                <span className="mt-auto flex flex-wrap gap-1">
                  {kinds.has("notice") && <Dot className="bg-sky-500" />}
                  {kinds.has("rolling") && <Dot className="bg-emerald-500" />}
                  {kinds.has("rule") && <Dot className="bg-violet-500" />}
                  {kinds.has("inferred") && <Dot className="border border-sky-500 bg-transparent" />}
                </span>
              </button>
            );
          })}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
          <li className="flex items-center gap-1.5"><Dot className="bg-emerald-500" />매일 열림 (마루공원)</li>
          <li className="flex items-center gap-1.5"><Dot className="bg-sky-500" />공고 오픈</li>
          <li className="flex items-center gap-1.5"><Dot className="bg-violet-500" />사이트 안내 규칙 (송파구·대치유수지·올림픽·성남)</li>
          <li className="flex items-center gap-1.5"><Dot className="border border-sky-500 bg-transparent" />추정 (공고 전)</li>
        </ul>
      </Card>

      <Card title={`${fmtDate(selected)}에 열리는 예약`}>
        {(byDay.get(selected) ?? []).length === 0 ? (
          <p className="text-sm text-stone-500">이 날 열리는 예약이 없습니다.</p>
        ) : (
          <ul className="divide-y divide-stone-200 dark:divide-stone-800">
            {(byDay.get(selected) ?? []).map((o) => <OpeningItem key={o.key} opening={o} now={now} />)}
          </ul>
        )}
      </Card>

      <Card title={`${fmtDate(selected)}에 치려면`} hint="그 날짜를 예약할 수 있게 되는 시각입니다. 공휴일은 구분하지 못합니다.">
        <ul className="divide-y divide-stone-200 dark:divide-stone-800">
          {windows.map((w, i) => (
            <li key={`${w.facility}-${i}`} className="py-2.5 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{w.facility}</span>
                {w.opensAt === null ? (
                  <span className="text-sm text-stone-500">공고가 없어 알 수 없습니다</span>
                ) : (
                  <>
                    <span className="tabular-nums">{fmtDateTime(w.opensAt)}</span>
                    <Badge tone={w.opensAt > now ? "info" : "muted"}>{w.opensAt > now ? `${fmtRelative(w.opensAt, now)} 오픈` : "열림"}</Badge>
                    {w.kind === "inferred" && <Badge tone="info">추정</Badge>}
                  </>
                )}
              </div>
              {w.kind === "inferred" && <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">{w.description} · 아직 공고가 없어 지난 회차로 추정한 시각입니다.</p>}
              {w.kind === "rule" && (
                <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                  {w.description} · 사이트 안내 규칙
                  {schedule.facilities.find((f) => f.label === w.facility)?.note && ` · ${schedule.facilities.find((f) => f.label === w.facility)!.note}`}
                </p>
              )}
              {w.targets.length > 0 && (
                <ul className="mt-1 space-y-0.5">
                  {w.targets.map((t) => (
                    <li key={t.url} className="flex flex-wrap items-center gap-x-2 text-sm">
                      <a href={t.url} target="_blank" rel="noreferrer" className="text-emerald-700 underline underline-offset-2 dark:text-emerald-400">{t.title}</a>
                      {t.rawStatus && <span className="text-xs text-stone-500">{t.rawStatus}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <p className="text-xs leading-relaxed text-stone-500 dark:text-stone-400">
        서울시 공공서비스예약 데이터(출처: 서울특별시, 서울 열린데이터광장)와 송파구공공체육시설 통합사이트·대치유수지체육공원·
        올림픽테니스장·성남도시개발공사의 예약 안내로 만든 일정입니다. 날짜·시간대별 빈자리는 예약 사이트에서 확인하세요. 데이터 기준 {fmtDateTime(schedule.generatedAt)}
        {schedule.source === "html" && " · 예약 사이트 목록 사용"}
      </p>
    </div>
  );
}

function OpeningItem({ opening: o, now, showDate, onPick }: { opening: Opening; now: number; showDate?: boolean; onPick?: () => void }) {
  const range = o.useStart && (o.useStart === o.useEnd ? `이용일 ${fmtDate(o.useStart)}` : `이용 ${fmtDate(o.useStart)} ~ ${fmtDate(o.useEnd!)}`);
  const label =
    o.kind === "rolling" ? `${o.targets.length}개 코트`
    : o.kind === "inferred" || o.kind === "rule" ? o.description
    : o.targets.map((t) => t.title).join(", "); // prettier-ignore
  // 한 곳으로 가는 바로가기는 버튼으로, 여러 곳(송파구 4곳)은 이름마다 링크로 보여 준다.
  const multiSite = o.kind === "rule" && o.targets.length > 1;
  const link = !multiSite && o.targets.length > 0 ? o.targets[0].url : null;
  const past = o.opensAt < now;
  return (
    <li className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
      <button type="button" onClick={onPick} disabled={!onPick} className="min-w-0 text-left disabled:cursor-default">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold tabular-nums">{showDate ? fmtDateTime(o.opensAt) : kstHourMinute(o.opensAt)}</span>
          <span className="font-medium">{o.facility}</span>
          <Badge tone={past ? "muted" : "info"}>{fmtRelative(o.opensAt, now)}</Badge>
          {o.kind === "inferred" && <Badge tone="info">추정</Badge>}
        </span>
        <span className="mt-0.5 block text-xs text-stone-500 dark:text-stone-400">
          {range}
          {range && label && " · "}
          {label}
        </span>
      </button>
      {multiSite && (
        <span className="flex max-w-[45%] shrink-0 flex-wrap justify-end gap-x-2 gap-y-1 text-sm">
          {o.targets.map((t) => (
            <a key={t.url} href={t.url} target="_blank" rel="noreferrer" className="whitespace-nowrap text-emerald-700 underline underline-offset-2 dark:text-emerald-400">
              {t.title.replace("테니스장", "")}
            </a>
          ))}
        </span>
      )}
      {link && (
        <a href={link} target="_blank" rel="noreferrer" className="inline-flex min-h-9 shrink-0 items-center rounded-lg bg-emerald-700 px-3 text-sm font-medium whitespace-nowrap text-white hover:bg-emerald-800">
          예약
        </a>
      )}
    </li>
  );
}

function Card({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
      {title && <h2 className="font-semibold">{title}</h2>}
      {hint && <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">{hint}</p>}
      <div className={title ? "mt-3" : ""}>{children}</div>
    </section>
  );
}

function Badge({ tone, children }: { tone: "info" | "muted"; children: ReactNode }) {
  const style = tone === "info" ? "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300" : "bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300";
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${style}`}>{children}</span>;
}

function Button({ onClick, label, children }: { onClick: () => void; label?: string; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-lg border border-stone-300 bg-white px-3 text-sm font-medium whitespace-nowrap hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800">
      {children}
    </button>
  );
}

function Dot({ className }: { className: string }) {
  return <span aria-hidden className={`inline-block h-2 w-2 rounded-full ${className}`} />;
}

function Note({ tone, children }: { tone: "warn" | "bad"; children: ReactNode }) {
  const style = tone === "warn" ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200" : "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200";
  return <div className={`rounded-lg border px-3 py-2 text-sm ${style}`}>{children}</div>;
}

