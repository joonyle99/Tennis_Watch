import { describe, expect, it } from "vitest";

import { todayMessage } from "../lib/notify";
import type { Opening, Schedule } from "../lib/schedule";
import { kstToMs } from "../lib/time";

function opening(facility: string, opensAt: number, kind: Opening["kind"], useStart: string | null, useEnd: string | null, url?: string): Opening {
  return { key: `${facility}|${opensAt}`, facility, opensAt, kind, useStart, useEnd, targets: url ? [{ title: facility, url }] : [] };
}

function schedule(openings: Opening[]): Schedule {
  return { generatedAt: 0, source: "openapi", facilities: [], notices: [], openings, warnings: [] };
}

const NOW = kstToMs("2026-12-03", 0, 20); // 12월 3일(목) 00:20 KST. 무료 요금제 Cron은 0시대 어느 때 불린다

describe("todayMessage", () => {
  it("오늘 열리는 예약만 시각 순으로 모은다", () => {
    const text = todayMessage(
      schedule([
        opening("마루공원", kstToMs("2026-12-02", 14), "rolling", "2026-12-16", "2026-12-16"), // 어제
        opening("동부도로사업소", kstToMs("2026-12-03", 0), "inferred", "2026-12-16", "2026-12-31"),
        opening("마루공원", kstToMs("2026-12-03", 14), "rolling", "2026-12-17", "2026-12-17", "https://x/a?b=1&c=2"),
        opening("송파구 테니스장", kstToMs("2026-12-04", 0), "rule", "2027-01-01", "2027-01-31"), // 내일 0시
      ]),
      NOW,
    )!;
    expect(text).toContain("오늘 12/3(목) 예약 오픈");
    expect(text).toContain("• <b>00:00</b> 동부도로사업소 — 12/16(수)~12/31(목) · 이미 열림");
    expect(text).toContain('• <b>14:00</b> <a href="https://x/a?b=1&amp;c=2">마루공원</a> — 12/17(목)');
    expect(text).not.toContain("— 12/16(수)\n");
    expect(text).not.toContain("예상");
    expect(text).not.toContain("송파");
    expect(text.indexOf("동부")).toBeLessThan(text.indexOf("마루"));
  });

  it("오늘 열리는 예약이 없으면 null", () => {
    expect(todayMessage(schedule([opening("마루공원", kstToMs("2026-12-05", 14), "rolling", null, null)]), NOW)).toBeNull();
  });

  it("UTC로는 전날이어도 KST 날짜로 계산한다", () => {
    // 12/4 00:05 KST = 12/3 15:05 UTC
    const text = todayMessage(schedule([opening("올림픽테니스장", kstToMs("2026-12-04", 9), "rule", "2026-12-10", "2026-12-10")]), kstToMs("2026-12-04", 0, 5));
    expect(text).toContain("오늘 12/4(금)");
    expect(text).not.toContain("이미 열림");
  });
});

describe("알림 시설 고르기", () => {
  const s: Schedule = {
    ...schedule([
      opening("동부도로사업소", kstToMs("2026-12-03", 0), "inferred", "2026-12-16", "2026-12-31"),
      opening("마루공원", kstToMs("2026-12-03", 14), "rolling", "2026-12-17", "2026-12-17"),
      opening("올림픽테니스장", kstToMs("2026-12-03", 9), "rule", "2026-12-09", "2026-12-09"),
    ]),
    facilities: [
      { label: "마루공원", short: "마루", place: "마루공원", rules: [], ruleKind: "inferred", links: [] },
      { label: "동부도로사업소", short: "동부", place: "동부도로사업소", rules: [], ruleKind: "inferred", links: [] },
      { label: "올림픽테니스장", short: "올림픽", place: null, rules: [], ruleKind: "rule", links: [] },
    ],
  };

  it("고른 시설만 보낸다", () => {
    const text = todayMessage(s, NOW, { only: ["동부", "송파"] })!;
    expect(text).toContain("동부도로사업소");
    expect(text).not.toContain("마루");
    expect(text).not.toContain("올림픽");
  });

  it("고른 시설이 오늘 열리지 않으면 null", () => {
    expect(todayMessage(s, NOW, { only: ["송파"] })).toBeNull();
  });

  it("전체 이름과 공백도 받는다", () => {
    expect(todayMessage(s, NOW, { only: [" 올림픽테니스장 "] })).toContain("올림픽테니스장");
  });
});
