// 예약 사이트 검색(Open API를 쓸 수 없을 때의 대체 경로). fetch를 가짜로 바꿔 시험한다.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../watch.config", () => ({
  WATCHED_PLACES: [{ place: "마루공원", label: "마루공원", short: "마루", color: "green" }],
  RULE_FACILITIES: [],
  EXTRA_HOLIDAYS: {},
}));

import { fetchSchedule } from "../lib/fetch-schedule";

function listPage(ids: string[], total: number, lastPage: number) {
  const items = ids
    .map((id) => `<li><a href="#" onclick="fnDetailPage('${id}', '', ''); return false;"><span class="bd_label status1">접수중</span>
      <h4 class="tit1 sch-rslt">마루공원 테니스장 ${id}</h4><ul class="ib_attr"><li><b class="place">장소명</b>
      <div class="sch-rslt txt2 card-line">마루공원(강남구)</div></li></ul></a></li>`)
    .join("");
  const pages = Array.from({ length: lastPage }, (_, i) => `<a onclick="fnGoPage('${i + 1}'); return false;">${i + 1}</a>`).join("");
  return `<div class="title_dep1">총 <span class="text_red">${total}</span> 건</div><ul class="img_board">${items}</ul><div class="paging">${pages}</div>`;
}

function stubSite(lists: string[]) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    // accept-language가 *이면 사이트가 검색 결과를 0건으로 준다
    expect((init?.headers as Record<string, string>)["accept-language"]).toMatch(/^ko/);
    calls.push(url);
    // 상세 페이지는 이번 시험과 무관하므로 실패로 돌려준다(경고만 남는다).
    const body = url.includes("selectReservView") ? "" : lists.shift() ?? "";
    return new Response(body, { status: url.includes("selectReservView") ? 500 : 200 });
  });
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.SEOUL_OPENAPI_KEY;
});

describe("예약 사이트 검색 경로", () => {
  it("장소명으로 검색하고, 첫 페이지에는 currentPage를 붙이지 않는다", async () => {
    const calls = stubSite([listPage(["M1", "M2"], 2, 1)]);
    const schedule = await fetchSchedule(Date.UTC(2026, 10, 29));

    expect(schedule.source).toBe("html");
    expect(schedule.notices.map((n) => n.id).sort()).toEqual(["M1", "M2"]);
    const list = new URL(calls[0]);
    expect(list.searchParams.get("sch_text")).toBe("마루공원");
    expect(list.searchParams.has("sch_order")).toBe(false); // 정렬 없이 먼저 찾는다
    expect(list.searchParams.has("currentPage")).toBe(false);
  });

  it("페이지가 겹쳐 오면 다시 받아 채운다", async () => {
    stubSite([
      listPage(["M1", "M2"], 3, 2),
      listPage(["M1", "M2"], 3, 2), // 2쪽인데 1쪽과 같다
      listPage(["M2", "M3"], 3, 2), // 다시 받은 1쪽은 순서가 바뀌어 있다
      listPage(["M1", "M2"], 3, 2),
    ]);
    const schedule = await fetchSchedule(Date.UTC(2026, 10, 29));

    expect(schedule.notices.map((n) => n.id).sort()).toEqual(["M1", "M2", "M3"]);
    expect(schedule.warnings.some((w) => w.includes("검색 결과"))).toBe(false);
  });

  it("정렬 없이 0건이면 정렬을 붙여 다시 찾는다", async () => {
    const calls = stubSite([listPage([], 0, 1), listPage([], 0, 1), listPage(["M1"], 1, 1)]);
    const schedule = await fetchSchedule(Date.UTC(2026, 10, 29));

    expect(schedule.notices.map((n) => n.id)).toEqual(["M1"]);
    const lists = calls.filter((u) => u.includes("selectPageListDetailSearchImg")).map((u) => new URL(u).searchParams.get("sch_order"));
    expect(lists).toEqual([null, null, "1"]); // 정렬 없이(캐시) → 정렬 없이(새로) → 정렬 붙여서
    // 상세 페이지는 이 시험에서 일부러 실패시키므로 그 경고만 남는다. 검색 관련 경고는 없어야 한다.
    expect(schedule.warnings.filter((w) => w.includes("검색"))).toEqual([]);
  });

  it("검색 결과가 없으면 조용히 넘어가지 않고 알린다", async () => {
    stubSite([listPage([], 0, 1), listPage([], 0, 1), listPage([], 0, 1), listPage([], 0, 1)]);
    const schedule = await fetchSchedule(Date.UTC(2026, 10, 29));

    expect(schedule.warnings).toContain('"마루공원" 검색 결과 없음 · watch.config.ts의 searchText 확인 필요');
    expect(schedule.warnings).toContain("마루공원의 공고를 찾지 못함 · watch.config.ts의 장소명 확인 필요");
  });

  it("끝까지 모자라면 경고를 남긴다", async () => {
    stubSite([listPage(["M1"], 2, 2), listPage(["M1"], 2, 2), listPage(["M1"], 2, 2), listPage(["M1"], 2, 2)]);
    const schedule = await fetchSchedule(Date.UTC(2026, 10, 29));

    expect(schedule.warnings).toContain('"마루공원" 검색 결과 2건 중 1건만 받음 · 일부 공고가 빠졌을 수 있음');
  });

  it("Open API가 실패하면 검색 경로로 넘어가고 그 사실을 알린다", async () => {
    process.env.SEOUL_OPENAPI_KEY = "secret-key";
    stubSite(["<RESULT><CODE>INFO-100</CODE><MESSAGE>x</MESSAGE></RESULT>", listPage(["M1"], 1, 1)]);
    const schedule = await fetchSchedule(Date.UTC(2026, 10, 29));

    expect(schedule.source).toBe("html");
    expect(schedule.warnings[0]).toMatch(/Open API 대신 예약 사이트 목록 사용.*INFO-100/);
    expect(JSON.stringify(schedule)).not.toContain("secret-key");
  });
});

describe("장소명이 맞지 않을 때", () => {
  it("검색어가 든 공고의 장소명을 경고에 알려 준다", async () => {
    process.env.SEOUL_OPENAPI_KEY = "test";
    const row = { SVCID: "S1", SVCNM: "마루공원 테니스장 1면", PLACENM: "마루공원 테니스장", SVCSTATNM: "접수중", RCPTBGNDT: "", RCPTENDDT: "" };
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ ListPublicReservationSport: { RESULT: { CODE: "INFO-000" }, row: [row] } })));
    const schedule = await fetchSchedule(Date.UTC(2026, 10, 29));
    expect(schedule.source).toBe("openapi");
    expect(schedule.warnings).toContain("마루공원의 공고를 찾지 못함 · watch.config.ts의 장소명 확인 필요 비슷한 장소명: 마루공원 테니스장");
  });
});
