import { describe, expect, it } from "vitest";

import { HOLIDAY_DATA_UNTIL, holidayDataCovers, holidayNames, isHoliday, isOffDay } from "../lib/holidays";
import { buildOpenings, covers, HOLIDAY_CAUTION, ruleDay, type Facility, type WatchedNotice } from "../lib/schedule";
import { kstToMs } from "../lib/time";
import type { MonthlyRule } from "../watch.config";

describe("공휴일 데이터", () => {
  it("대체공휴일과 선거일을 포함한다", () => {
    expect(holidayNames("2026-12-25")).toEqual(["기독탄신일"]);
    expect(isHoliday("2026-10-05")).toBe(true); // 대체공휴일(개천절)
    expect(isHoliday("2026-06-03")).toBe(true); // 전국동시지방선거
    expect(isHoliday("2026-12-24")).toBe(false);
  });

  it("토·일과 공휴일을 쉬는 날로 본다", () => {
    expect(isOffDay("2026-12-05")).toBe(true); // 토
    expect(isOffDay("2026-12-25")).toBe(true); // 금, 공휴일
    expect(isOffDay("2026-12-24")).toBe(false); // 목
  });

  it("데이터가 없는 해를 알려 준다", () => {
    expect(HOLIDAY_DATA_UNTIL).toBeGreaterThanOrEqual(2027);
    expect(holidayDataCovers(`${HOLIDAY_DATA_UNTIL}-12-31`)).toBe(true);
    expect(holidayDataCovers(`${HOLIDAY_DATA_UNTIL + 1}-01-01`)).toBe(false);
  });
});

describe("서울시 평일 / 주말 및 공휴일 공고", () => {
  const notice = (dayType: WatchedNotice["dayType"]): WatchedNotice => ({
    id: dayType, facility: "동부도로사업소", title: "", url: "", rawStatus: null, status: "UNKNOWN", dayType,
    receptionStart: null, receptionEnd: null, useStart: "2026-10-01", useEnd: "2026-10-15", rolling: null,
  }); // prettier-ignore

  it("평일에 든 공휴일은 주말 공고가 맡는다", () => {
    expect(covers(notice("WEEKDAY"), "2026-10-05")).toBe(false); // 월, 대체공휴일
    expect(covers(notice("WEEKEND"), "2026-10-05")).toBe(true);
    expect(covers(notice("WEEKDAY"), "2026-10-06")).toBe(true); // 화
    expect(covers(notice("WEEKEND"), "2026-10-06")).toBe(false);
  });
});

describe("오픈일과 공휴일", () => {
  const rule = (extra: Partial<MonthlyRule>): MonthlyRule => ({
    dayOfMonth: 25, time: "10:00", covers: { monthOffset: 1, startDay: 1, endDay: 31 }, description: "다음 달 이용분", ...extra,
  }); // prettier-ignore

  it("사이트가 '주말·공휴일이면 다음 평일'이라 한 규칙은 공휴일도 건너뛴다", () => {
    expect(ruleDay(rule({ offDayToNextWeekday: true }), 2026, 12)).toBe("2026-12-28"); // 25일 금(공휴일) → 26 토 → 27 일 → 28 월
    expect(ruleDay(rule({ dayOfMonth: 5, offDayToNextWeekday: true }), 2026, 10)).toBe("2026-10-06"); // 5일 월(대체공휴일) → 6일 화
    expect(ruleDay(rule({}), 2026, 12)).toBe("2026-12-25"); // 안내가 없으면 그대로
  });

  it("공휴일 처리를 모르는 규칙이 공휴일에 걸리면 주의 문구를 붙인다", () => {
    const facility = (r: MonthlyRule): Facility => ({ label: "시험", place: null, rules: [r], ruleKind: "rule", links: [] });
    const from = kstToMs("2026-12-01");
    const to = kstToMs("2026-12-31");
    const [plain] = buildOpenings([], [facility(rule({}))], from, from, to);
    expect(plain.description).toBe(`다음 달 이용분 · ${HOLIDAY_CAUTION}`);
    const [shifted] = buildOpenings([], [facility(rule({ offDayToNextWeekday: true }))], from, from, to);
    expect(shifted.description).toBe("다음 달 이용분");
    const [normal] = buildOpenings([], [facility(rule({ dayOfMonth: 24 }))], from, from, to);
    expect(normal.description).toBe("다음 달 이용분");
  });
});
