// 기존 백엔드 테스트와 같은 실제 사이트 응답(축약본)을 쓴다.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { dayTypeOf, mapStatus, parseDetailHtml, parseListHtml, parseOpenApi, SiteError } from "../lib/seoul";

const fixture = (name: string) => readFileSync(join(__dirname, "../../backend/tests/fixtures", name), "utf-8");
const utc = (y: number, m: number, d: number, h = 0, min = 0) => Date.UTC(y, m - 1, d, h, min);

describe("Open API", () => {
  it("행을 공고로 바꾸고 한국시간을 UTC로 해석한다", () => {
    const notices = parseOpenApi(fixture("seoul_openapi_ok.json"));
    expect(notices.map((n) => n.id)).toEqual(["S251121100349891778", "S251121102355938084", "S250114090501006336"]);
    const first = notices[0];
    expect(first).toMatchObject({
      title: "테니스장1(평일)-2026년 응봉공원(대현산배수지)",
      place: "응봉공원",
      area: "성동구",
      rawStatus: "예약마감",
      status: "UNAVAILABLE",
      useStart: "2025-12-01",
      useEnd: "2026-12-31",
      url: "https://yeyak.seoul.go.kr/web/reservation/selectReservView.do?rsv_svc_id=S251121100349891778",
    });
    expect(first.receptionStart).toBe(utc(2025, 12, 2, 0)); // 09:00 KST
    expect(first.receptionEnd).toBe(utc(2026, 12, 31, 8)); // 17:00 KST
  });

  it("오류는 XML로 오며 이유를 알려 준다", () => {
    expect(() => parseOpenApi(fixture("seoul_openapi_invalid_key.xml"))).toThrow(/INFO-100/);
    expect(parseOpenApi("<RESULT><CODE>INFO-200</CODE><MESSAGE>없음</MESSAGE></RESULT>")).toEqual([]);
    expect(() => parseOpenApi("not json")).toThrow(SiteError);
  });
});

describe("HTML 목록", () => {
  it("공고, 장소, 지역, 상태, 이용 기간을 읽는다", () => {
    const { notices, total, lastPage } = parseListHtml(fixture("seoul_list_gangnam.html"));
    expect([total, lastPage, notices.length]).toEqual([16, 3, 6]);
    expect(notices.find((n) => n.id === "S210216131232290211")).toMatchObject({
      title: "마루공원 테니스장 3면",
      place: "마루공원",
      area: "강남구",
      rawStatus: "접수중",
      status: "AVAILABLE",
      useStart: "2025-06-01",
      useEnd: "2026-12-31",
      receptionStart: null, // 목록에는 시각이 없어 추측하지 않는다
    });
  });

  it("빈 목록과 구조가 바뀐 페이지를 구분한다", () => {
    expect(parseListHtml(fixture("seoul_list_empty.html")).notices).toEqual([]);
    expect(() => parseListHtml("<p>점검 중</p>")).toThrow(SiteError);
  });
});

describe("HTML 상세", () => {
  it("롤링 오픈 규칙(이용일 14일 전 14시)을 읽는다", () => {
    const detail = parseDetailHtml(fixture("seoul_detail_rolling.html"), "S210216131232290211");
    expect(detail).toMatchObject({ openDaysBefore: 14, openHour: 14, useStart: "2025-06-01", useEnd: "2026-12-31", status: "AVAILABLE" });
    expect(detail.receptionStart).toBe(utc(2026, 10, 8, 5)); // 14:00 KST
  });

  it("회차별 공고는 롤링 규칙이 없고 접수 시작 일시가 있다", () => {
    const detail = parseDetailHtml(fixture("seoul_detail_notice.html"), "S261109114800279845");
    expect(detail).toMatchObject({ openDaysBefore: null, openHour: null, useStart: "2026-11-16", useEnd: "2026-11-30" });
    expect(detail.receptionStart).toBe(utc(2026, 11, 9, 15)); // 11월 10일 00:00 KST
  });

  it("잠실유수지 월별 공고: 매월 20일 10:00에 다음 달분 접수", () => {
    const detail = parseDetailHtml(fixture("seoul_detail_jamsil.html"), "S260105164249482710");
    expect(detail).toMatchObject({ openDaysBefore: null, openHour: null, useStart: "2026-02-02", useEnd: "2026-02-27" });
    expect(detail.receptionStart).toBe(utc(2026, 1, 20, 1)); // 1월 20일 10:00 KST
  });

  it("다른 공고의 페이지나 바뀐 구조는 거절한다", () => {
    expect(() => parseDetailHtml(fixture("seoul_detail_notice.html"), "S0")).toThrow(/다른 공고/);
    expect(() => parseDetailHtml("<html></html>", "S1")).toThrow(SiteError);
  });
});

describe("HTML 상세 (2026년 11월 개편 후)", () => {
  it("제목 영역이 옮겨져도 롤링 규칙과 상태를 읽는다", () => {
    const detail = parseDetailHtml(fixture("seoul_detail_rolling_v2.html"), "S250509123306071137");
    expect(detail).toMatchObject({ rawStatus: "접수중", status: "AVAILABLE", openDaysBefore: 14, openHour: 14, useStart: "2025-06-04", useEnd: "2026-12-31" });
    expect(detail.receptionStart).toBe(utc(2026, 10, 8, 5));
  });

  it("회차별 공고", () => {
    const detail = parseDetailHtml(fixture("seoul_detail_notice_v2.html"), "S261124183756506864");
    expect(detail).toMatchObject({ openDaysBefore: null, useStart: "2026-12-01", useEnd: "2026-12-15" });
    expect(detail.receptionStart).not.toBeNull();
  });
});

describe("상태와 공고명", () => {
  it.each([
    ["접수중", "AVAILABLE"],
    ["예약마감", "UNAVAILABLE"],
    ["안내중", "NOT_OPEN"],
    ["예약 일시정지", "CLOSED"],
    ["처음 보는 상태", "UNKNOWN"],
  ])("%s → %s", (raw, status) => expect(mapStatus(raw)).toBe(status));

  it.each([
    ["동부 도로사업소 테니스장 A코트 평일야간 11월16일~30일", "WEEKDAY"],
    ["동부 도로사업소 테니스장 A코트 주말 및 공휴일 11월16일~30일", "WEEKEND"],
    ["마루공원 테니스장 1면 (조명)", "UNKNOWN"],
    ["한남테니스장 6번코트 평일 야간 및 주말", "UNKNOWN"],
  ])("%s → %s", (title, type) => expect(dayTypeOf(title)).toBe(type));
});
