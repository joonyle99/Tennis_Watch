import { describe, expect, it } from "vitest";

import { tomorrowMessage } from "../lib/notify";
import type { Opening, Schedule } from "../lib/schedule";
import { kstToMs } from "../lib/time";

function opening(facility: string, opensAt: number, kind: Opening["kind"], useStart: string | null, useEnd: string | null, url?: string): Opening {
  return { key: `${facility}|${opensAt}`, facility, opensAt, kind, useStart, useEnd, targets: url ? [{ title: facility, url }] : [] };
}

function schedule(openings: Opening[]): Schedule {
  return { generatedAt: 0, source: "openapi", facilities: [], notices: [], openings, warnings: [] };
}

const NOW = kstToMs("2026-12-02", 20); // 12월 2일(수) 20:00 KST

describe("tomorrowMessage", () => {
  it("내일 열리는 예약만 시각 순으로 모은다", () => {
    const text = tomorrowMessage(
      schedule([
        opening("마루공원", kstToMs("2026-12-02", 14), "rolling", "2026-12-16", "2026-12-16"), // 오늘
        opening("동부도로사업소", kstToMs("2026-12-03", 0), "inferred", "2026-12-16", "2026-12-31"),
        opening("마루공원", kstToMs("2026-12-03", 14), "rolling", "2026-12-17", "2026-12-17", "https://x/a?b=1&c=2"),
        opening("송파구 테니스장", kstToMs("2026-12-04", 0), "rule", "2027-01-01", "2027-01-31"), // 모레 0시
      ]),
      NOW,
    )!;
    expect(text).toContain("내일 12/3(목) 예약 오픈");
    expect(text).toContain("• <b>00:00</b> 동부도로사업소 — 12/16(수)~12/31(목) (추정)");
    expect(text).toContain('• <b>14:00</b> <a href="https://x/a?b=1&amp;c=2">마루공원</a> — 12/17(목) 하루치');
    expect(text).not.toContain("12/16(수) 하루치");
    expect(text).not.toContain("송파");
    expect(text.indexOf("동부")).toBeLessThan(text.indexOf("마루"));
  });

  it("내일 열리는 예약이 없으면 null", () => {
    expect(tomorrowMessage(schedule([opening("마루공원", kstToMs("2026-12-05", 14), "rolling", null, null)]), NOW)).toBeNull();
  });

  it("자정 직후에 불려도 다음 날 기준으로 계산한다", () => {
    const text = tomorrowMessage(schedule([opening("올림픽테니스장", kstToMs("2026-12-04", 9), "rule", "2026-12-10", "2026-12-10")]), kstToMs("2026-12-03", 0, 5));
    expect(text).toContain("12/4(금)");
  });
});
