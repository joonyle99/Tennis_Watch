import { describe, expect, it } from "vitest";

import { RULE_FACILITIES, WATCHED_PLACES } from "../watch.config";
import { bookingWindows, buildOpenings, mergeNotices, nthWeekDay, type Facility, type Schedule, type WatchedNotice } from "../lib/schedule";
import type { Notice, NoticeDetail } from "../lib/seoul";
import { fmtDateTime, kstToMs } from "../lib/time";

const FACILITIES: Facility[] = [
  ...WATCHED_PLACES.map((p) => ({ label: p.label, place: p.place, rules: p.rules ?? p.inferredRules ?? [], ruleKind: p.rules ? ("rule" as const) : ("inferred" as const), links: [] })),
  ...RULE_FACILITIES.map((f) => ({ label: f.label, place: null, rules: f.rules, rolling: f.rolling, ruleKind: "rule" as const, links: f.links })),
];
const NOW = kstToMs("2026-11-14", 12); // 11월 14일(토) 12:00 KST
const DAY = 86400000;

function maru(id: string, name: string): WatchedNotice {
  return {
    id, facility: "마루공원", title: `마루공원 테니스장 ${name}`, url: `https://x/${id}`, rawStatus: "접수중", status: "AVAILABLE",
    dayType: "UNKNOWN", receptionStart: kstToMs("2026-10-08", 14), receptionEnd: kstToMs("2026-12-31", 23, 59),
    useStart: "2025-06-01", useEnd: "2026-12-31", rolling: { daysBefore: 14, hour: 14 },
  }; // prettier-ignore
}

function dongbu(id: string, label: string, useStart: string, useEnd: string, opens: number, rawStatus = "접수중"): WatchedNotice {
  return {
    id, facility: "동부도로사업소", title: `동부 도로사업소 테니스장 A코트 ${label}`, url: `https://x/${id}`, rawStatus,
    status: rawStatus === "접수중" ? "AVAILABLE" : "UNAVAILABLE", dayType: label.includes("평일") ? "WEEKDAY" : "WEEKEND",
    receptionStart: opens, receptionEnd: null, useStart, useEnd, rolling: null,
  }; // prettier-ignore
}

const NOTICES = [
  maru("M1", "1면"),
  maru("M2", "2면"),
  maru("M3", "3면 (조명)"),
  dongbu("D1", "평일주간 11월16일~30일", "2026-11-16", "2026-11-30", kstToMs("2026-11-10", 0)),
  dongbu("D2", "주말 및 공휴일 11월16일~30일", "2026-11-16", "2026-11-30", kstToMs("2026-11-10", 0), "예약마감"),
];

function schedule(notices = NOTICES): Schedule {
  return {
    generatedAt: NOW, source: "openapi", facilities: FACILITIES, notices,
    openings: buildOpenings(notices, FACILITIES, NOW, NOW - 30 * DAY, NOW + 45 * DAY), warnings: [],
  }; // prettier-ignore
}

describe("오픈 일정", () => {
  const openings = schedule().openings;

  it("마루공원은 이용일 14일 전 14시마다 열리고, 같은 시각의 코트는 하나로 묶는다", () => {
    const today = openings.find((o) => o.facility === "마루공원" && o.opensAt === kstToMs("2026-11-14", 14))!;
    expect(today.kind).toBe("rolling");
    expect([today.useStart, today.useEnd]).toEqual(["2026-11-28", "2026-11-28"]);
    expect(today.targets.map((t) => t.title)).toEqual(["마루공원 테니스장 1면", "마루공원 테니스장 2면", "마루공원 테니스장 3면 (조명)"]);
    expect(fmtDateTime(today.opensAt)).toBe("11월 14일 (토) 14:00");
  });

  it("롤링 오픈은 접수 기간(10월 8일 14시 ~ 12월 31일) 안에서만 만든다", () => {
    const rolling = openings.filter((o) => o.kind === "rolling");
    expect(Math.min(...rolling.map((o) => o.opensAt))).toBe(kstToMs("2026-10-15", 14)); // 창의 시작(30일 전)
    expect(rolling.every((o) => o.useEnd! <= "2026-12-31")).toBe(true);
    expect(rolling.some((o) => o.useStart === "2026-12-31")).toBe(true); // 12월 17일 14시에 열림
    expect(rolling.some((o) => o.useStart === "2027-01-01")).toBe(false);
  });

  it("동부도로사업소는 공고의 접수 시작 일시로 열리고, 공고 두 개가 한 줄로 묶인다", () => {
    const nov10 = openings.filter((o) => o.facility === "동부도로사업소" && o.opensAt === kstToMs("2026-11-10", 0));
    expect(nov10).toHaveLength(1);
    expect(nov10[0].kind).toBe("notice");
    expect(nov10[0].targets).toHaveLength(2);
  });

  it("공고가 없는 회차는 추정 규칙으로 보여 주고, 이미 공고가 있는 회차는 뺀다", () => {
    const inferred = openings.filter((o) => o.kind === "inferred").map((o) => [fmtDateTime(o.opensAt), o.useStart, o.useEnd]);
    expect(inferred).toEqual([
      ["11월 25일 (수) 00:00", "2026-12-01", "2026-12-15"],
      ["12월 10일 (목) 00:00", "2026-12-16", "2026-12-31"],
      ["12월 25일 (금) 00:00", "2027-01-01", "2027-01-15"],
    ]);
    // 11월 10일 회차는 실제 공고가 있으므로 추정을 따로 만들지 않는다. 지난 회차도 만들지 않는다.
  });

  it("다음 회차 공고가 올라오면 그 회차의 추정은 사라진다(접수 시작이 하루 달라도)", () => {
    const posted = dongbu("D3", "주말 및 공휴일 12월1일~15일", "2026-12-01", "2026-12-15", kstToMs("2026-11-24", 9), "안내중");
    const openings = schedule([...NOTICES, posted]).openings;
    expect(openings.some((o) => o.kind === "inferred" && o.useStart === "2026-12-01")).toBe(false);
    expect(openings.some((o) => o.kind === "notice" && o.opensAt === kstToMs("2026-11-24", 9))).toBe(true);
  });

  it("송파구는 매월 20일 10:00에 다음 달 전체가 열리고, 사이트 안내라 지난 회차도 보여 준다", () => {
    const songpa = openings.filter((o) => o.facility === "송파구 테니스장").map((o) => [fmtDateTime(o.opensAt), o.kind, o.useStart, o.useEnd]);
    expect(songpa).toEqual([
      ["10월 20일 (화) 10:00", "rule", "2026-11-01", "2026-11-30"],
      ["11월 20일 (금) 10:00", "rule", "2026-12-01", "2026-12-31"],
      ["12월 20일 (일) 10:00", "rule", "2027-01-01", "2027-01-31"],
    ]);
    const dec20 = openings.find((o) => o.facility === "송파구 테니스장" && o.useStart === "2027-01-01")!;
    expect(dec20.targets).toHaveLength(4);
    expect(dec20.description).toBe("다음 달 전체 이용분");
  });

  it("2월처럼 짧은 달도 말일까지 덮는다", () => {
    const later = buildOpenings([], FACILITIES, kstToMs("2027-01-01"), kstToMs("2027-01-01"), kstToMs("2027-02-28"));
    const jan20 = later.find((o) => o.facility === "송파구 테니스장" && o.opensAt === kstToMs("2027-01-20", 10))!;
    expect([jan20.useStart, jan20.useEnd]).toEqual(["2027-02-01", "2027-02-28"]);
  });

  it("시각 순으로 정렬한다", () => {
    const times = openings.map((o) => o.opensAt);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });
});

describe("이 날 치려면 언제 열리나", () => {
  it("마루공원은 그날의 14일 전 14시", () => {
    const [windowMaru] = bookingWindows(schedule(), "2026-12-05");
    expect(windowMaru.facility).toBe("마루공원");
    expect(fmtDateTime(windowMaru.opensAt!)).toBe("11월 21일 (토) 14:00");
    expect(windowMaru.targets).toHaveLength(3);
  });

  it("동부도로사업소는 평일·주말 공고 중 맞는 것만 고른다", () => {
    const weekday = bookingWindows(schedule(), "2026-11-18").find((w) => w.facility === "동부도로사업소")!;
    expect(weekday.targets.map((t) => t.title)).toEqual(["동부 도로사업소 테니스장 A코트 평일주간 11월16일~30일"]);
    const weekend = bookingWindows(schedule(), "2026-11-21").find((w) => w.facility === "동부도로사업소")!;
    expect(weekend.targets.map((t) => [t.title, t.rawStatus])).toEqual([["동부 도로사업소 테니스장 A코트 주말 및 공휴일 11월16일~30일", "예약마감"]]);
    expect(fmtDateTime(weekend.opensAt!)).toBe("11월 10일 (화) 00:00");
  });

  it("공고가 아직 없으면 추정 규칙으로 계산한다", () => {
    const early = bookingWindows(schedule(), "2026-12-07").find((w) => w.facility === "동부도로사업소")!;
    expect(early.kind).toBe("inferred");
    expect(fmtDateTime(early.opensAt!)).toBe("11월 25일 (수) 00:00");
    const late = bookingWindows(schedule(), "2027-02-20").find((w) => w.facility === "동부도로사업소")!;
    expect(fmtDateTime(late.opensAt!)).toBe("2월 10일 (수) 00:00");
  });

  it("송파구는 전달 20일 10:00, 4곳 예약 바로가기와 함께", () => {
    const songpa = bookingWindows(schedule(), "2027-01-15").find((w) => w.facility === "송파구 테니스장")!;
    expect(songpa.kind).toBe("rule");
    expect(fmtDateTime(songpa.opensAt!)).toBe("12월 20일 (일) 10:00");
    expect(songpa.targets.map((t) => t.title)).toEqual(["오륜테니스장", "성내천테니스장", "송파테니스장", "오금공원테니스장"]);
    expect(songpa.targets[0].url).toBe("https://spc.esongpa.or.kr/page/rent/s04.od.list.php");

    // 이번 달 날짜는 지난달 20일에 이미 열렸다(남은 코트는 언제든 예약 가능).
    const thisMonth = bookingWindows(schedule(), "2026-11-28").find((w) => w.facility === "송파구 테니스장")!;
    expect(fmtDateTime(thisMonth.opensAt!)).toBe("10월 20일 (화) 10:00");
    // 말일(31일)까지 덮는다.
    expect(fmtDateTime(bookingWindows(schedule(), "2027-01-31").find((w) => w.facility === "송파구 테니스장")!.opensAt!)).toBe("12월 20일 (일) 10:00");
  });

  it("마루공원의 접수 기간이 끝난 날짜는 정보 없음", () => {
    expect(bookingWindows(schedule(), "2027-01-05")[0]).toMatchObject({ facility: "마루공원", kind: "none", opensAt: null });
  });
});

describe("목록과 상세 합치기", () => {
  it("관심 시설만 남기고, 상세의 롤링 규칙과 접수 시각을 붙인다", () => {
    const list: Notice[] = [
      { id: "M1", title: "마루공원 테니스장 1면", place: "마루공원", area: "강남구", rawStatus: "접수중", status: "AVAILABLE", receptionStart: null, receptionEnd: null, useStart: "2025-06-01", useEnd: "2026-12-31", url: "u1" },
      { id: "H1", title: "홍은테니스장 평일 주간", place: "홍은테니스장", area: "서대문구", rawStatus: "접수중", status: "AVAILABLE", receptionStart: null, receptionEnd: null, useStart: null, useEnd: null, url: "u2" },
    ]; // prettier-ignore
    const detail: NoticeDetail = {
      id: "M1", rawStatus: "예약마감", status: "UNAVAILABLE", receptionStart: 1, receptionEnd: 2,
      useStart: "2025-06-01", useEnd: "2026-12-31", openDaysBefore: 14, openHour: 14,
    }; // prettier-ignore
    const merged = mergeNotices(list, new Map([["M1", detail]]), WATCHED_PLACES);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ facility: "마루공원", rolling: { daysBefore: 14, hour: 14 }, receptionStart: 1, rawStatus: "접수중" });
  });
});

describe("N째 주 요일 계산 (대치유수지 \"셋째 주 월요일\")", () => {
  it.each([
    // [연, 월, 기대값, 설명]
    [2026, 9, "2026-09-14", "사이트 예시: 10월 예약은 9월 셋째 주 월요일 (1일 화요일)"],
    [2026, 12, "2026-12-14", "1일 화요일 → 1월 예약"],
    [2027, 1, "2027-01-11", "1일 금요일: 1일이 든 주가 첫째 주라 '셋째 월요일'(18일)보다 이르다"],
    [2026, 6, "2026-06-15", "1일 월요일"],
    [2026, 11, "2026-11-16", "1일 일요일: 일요일 시작 주 기준"],
    [2026, 10, "2026-10-12", "1일 목요일: '셋째 월요일'(19일)보다 한 주 이르다"],
  ])("%i년 %i월 → %s (%s)", (year, month, expected) => {
    expect(nthWeekDay(year, month, 3, 0)).toBe(expected);
  });

  it("대치유수지는 셋째 주 월요일 09:00에 다음 달 전체가 열린다", () => {
    const openings = schedule().openings.filter((o) => o.facility === "대치유수지").map((o) => [fmtDateTime(o.opensAt), o.kind, o.useStart, o.useEnd]);
    // 10월은 1일이 목요일이라 셋째 주 월요일이 12일이다. 시험 기간(10월 15일부터) 밖이라 나오지 않는다.
    expect(openings).toEqual([
      ["11월 16일 (월) 09:00", "rule", "2026-12-01", "2026-12-31"],
      ["12월 14일 (월) 09:00", "rule", "2027-01-01", "2027-01-31"],
    ]);
    const window = bookingWindows(schedule(), "2027-02-10").find((w) => w.facility === "대치유수지")!;
    expect(fmtDateTime(window.opensAt!)).toBe("1월 11일 (월) 09:00");
    expect(window.targets.map((t) => t.title)).toEqual(["대치유수지 테니스장"]);
  });
});

describe("올림픽테니스장 (이용일 6일 전 09:00)", () => {
  it("사이트 예시: 9월 7일 코트는 9월 1일 09:00에 열린다", () => {
    const window = bookingWindows(schedule(), "2026-09-07").find((w) => w.facility === "올림픽테니스장")!;
    expect(window.kind).toBe("rule");
    expect(fmtDateTime(window.opensAt!)).toBe("9월 1일 (화) 09:00");
    expect(window.targets.map((t) => t.url)).toEqual(["https://www.ksponco.or.kr/online/tennis/resrvtn_aplictn.do"]);
  });

  it("매일 09:00에 6일 뒤 하루치가 열린다", () => {
    const openings = schedule().openings.filter((o) => o.facility === "올림픽테니스장" && o.opensAt >= NOW);
    expect(openings.slice(0, 3).map((o) => [fmtDateTime(o.opensAt), o.kind, o.useStart])).toEqual([
      ["11월 15일 (일) 09:00", "rule", "2026-11-21"], // 오늘(14일) 09:00은 이미 지났다
      ["11월 16일 (월) 09:00", "rule", "2026-11-22"],
      ["11월 17일 (화) 09:00", "rule", "2026-11-23"],
    ]);
    expect(openings[0].targets).toHaveLength(1);
  });
});

describe("성남 시립테니스장 (관외 주민: 이용일 2일 전 07:00)", () => {
  it("12월 5일(토)에 치려면 12월 3일(목) 07:00", () => {
    const window = bookingWindows(schedule(), "2026-12-05").find((w) => w.facility === "성남 시립테니스장")!;
    expect(window.kind).toBe("rule");
    expect(fmtDateTime(window.opensAt!)).toBe("12월 3일 (목) 07:00");
    expect(window.targets[0].url).toBe("https://res.isdc.co.kr/facilityList.do?facType=29");
  });

  it("매일 07:00에 2일 뒤 하루치가 열린다", () => {
    const next = schedule().openings.filter((o) => o.facility === "성남 시립테니스장" && o.opensAt >= NOW)[0];
    // 지금은 14일 12:00이라 오늘 07:00은 지났다.
    expect([fmtDateTime(next.opensAt), next.useStart]).toEqual(["11월 15일 (일) 07:00", "2026-11-17"]);
  });
});

describe("잠실유수지 (서울시 공고 + 사이트 안내 규칙)", () => {
  const jamsil = (useStart: string, useEnd: string, opens: number): WatchedNotice => ({
    id: `J${useStart}`, facility: "잠실유수지", title: "(송파구민전용) 잠실유수지 테니스장 평일주간", url: `https://x/J${useStart}`, rawStatus: "접수중",
    status: "AVAILABLE", dayType: "WEEKDAY", receptionStart: opens, receptionEnd: null, useStart, useEnd, rolling: null,
  }); // prettier-ignore

  it("공고가 없으면 매월 20일 10:00 규칙으로 다음 달분을 보여 준다", () => {
    const openings = buildOpenings([], FACILITIES, NOW, NOW, NOW + 45 * DAY).filter((o) => o.facility === "잠실유수지");
    expect(openings.map((o) => [fmtDateTime(o.opensAt), o.kind, o.useStart, o.useEnd])).toEqual([
      [fmtDateTime(kstToMs("2026-11-20", 10)), "rule", "2026-12-01", "2026-12-31"],
      [fmtDateTime(kstToMs("2026-12-20", 10)), "rule", "2027-01-01", "2027-01-31"],
    ]);
  });

  it("공고가 올라온 달은 공고의 접수 시작을 쓰고 규칙은 숨긴다", () => {
    const notice = jamsil("2026-12-01", "2026-12-31", kstToMs("2026-11-20", 10));
    const openings = buildOpenings([notice], FACILITIES, NOW, NOW, NOW + 45 * DAY).filter((o) => o.facility === "잠실유수지");
    expect(openings.map((o) => [o.kind, o.useStart])).toEqual([["notice", "2026-12-01"], ["rule", "2027-01-01"]]);
  });
});
