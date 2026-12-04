// 서울시 데이터를 가져와 일정을 만든다. 서버에서만 쓴다.
//
// 요청은 Next.js fetch 캐시에 저장되어(목록 1시간, 상세 12시간) 화면을 여러 번 열어도 사이트에는
// 그 주기로만 요청이 간다. 200 응답만 저장되므로 실패한 응답은 다음 요청 때 다시 시도한다.
import { RULE_FACILITIES, WATCHED_PLACES } from "../watch.config";
import { buildOpenings, mergeNotices, type Facility, type Schedule } from "./schedule";
import {
  DETAIL_PATH, LIST_PATH, OPENAPI_BASE, OPENAPI_SERVICE, SITE_BASE,
  parseDetailHtml, parseListHtml, parseOpenApi, SiteError, type Notice, type NoticeDetail,
} from "./seoul"; // prettier-ignore

const LIST_TTL = 3600;
const DETAIL_TTL = 12 * 3600;
const MAX_LIST_PAGES = 10;
// Node fetch는 기본으로 accept-language: * 를 보내는데, 이때 예약 사이트 검색이 0건을 준다(2026-12-04 확인).
const HEADERS = { "user-agent": "TennisWatch/0.2 (personal reservation schedule viewer)", "accept-language": "ko-KR,ko;q=0.9" };

async function get(url: string, revalidate: number): Promise<string> {
  let response: Response | null = null;
  // 연결이 잠깐 끊기는 경우를 위해 네트워크 오류일 때만 한 번 더 시도한다.
  for (let attempt = 1; response === null; attempt++) {
    try {
      response = await fetch(url, { headers: HEADERS, redirect: "manual", next: { revalidate }, signal: AbortSignal.timeout(15000) });
    } catch (error) {
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }
      // 주소에 인증키가 들어 있을 수 있으므로 오류 메시지에 주소를 넣지 않는다.
      throw new SiteError(`요청 실패 (${error instanceof Error ? error.name : "알 수 없음"})`);
    }
  }
  if ((response.headers.get("location") ?? "").includes("/management/ipRedirect.do")) {
    throw new SiteError("사이트가 비정상 접근으로 판단해 차단함");
  }
  if (response.status !== 200) throw new SiteError(`HTTP ${response.status}`);
  return response.text();
}

async function listFromOpenApi(key: string): Promise<Notice[]> {
  const url = `${OPENAPI_BASE}/${encodeURIComponent(key)}/json/${OPENAPI_SERVICE}/1/1000/${encodeURIComponent("테니스장")}`;
  return parseOpenApi(await get(url, LIST_TTL));
}

/**
 * 예약 사이트에서 장소명으로 검색한다(Open API를 쓸 수 없을 때).
 *
 * 사이트의 정렬은 같은 값끼리 순서가 요청마다 바뀌어, 페이지를 나눠 받으면 겹치거나 빠진다(2026-11-29 확인).
 * 그래서 시설 하나로 좁혀 한 페이지에 들어오게 하고, 여러 페이지면 겹친 것을 걸러 내며 한 번 더 받는다.
 */
async function searchFromHtml(text: string, warnings: string[]): Promise<Notice[]> {
  // 같은 요청에도 사이트가 때때로 0건을 준다(2026-11-29: 정렬 값 유무에 따라, 또는 같은 주소에서도 시점에 따라).
  // 0건 응답이 캐시에 남아 한 시간 동안 재사용되지 않도록, 0건이면 캐시 없이 다시 받고 정렬 값도 바꿔 본다.
  for (const order of [null, "1"]) {
    for (const fresh of [false, true]) {
      const notices = await searchPages(text, order, warnings, fresh);
      if (notices !== null) return notices;
    }
  }
  warnings.push(`"${text}" 검색 결과 없음 · watch.config.ts의 searchText 확인 필요`);
  return [];
}

/** 검색 결과가 0건이면 null */
async function searchPages(text: string, order: string | null, warnings: string[], fresh: boolean): Promise<Notice[] | null> {
  const found = new Map<string, Notice>();
  let total = 0;
  for (let pass = 0; pass < 2; pass++) {
    let lastPage = 1;
    for (let page = 1; page <= Math.min(lastPage, MAX_LIST_PAGES); page++) {
      // currentPage=1을 붙이면 결과가 0건이 오므로 첫 페이지에는 붙이지 않는다(2026-11-29 확인).
      const query = new URLSearchParams({ code: "T100", dCode: "T108", sch_text: text });
      if (order) query.set("sch_order", order);
      if (page > 1) query.set("currentPage", String(page));
      // 다시 받는 차례에는 캐시를 쓰지 않는다. 같은 주소의 같은 응답이 다시 오면 소용이 없다.
      const parsed = parseListHtml(await get(`${SITE_BASE}${LIST_PATH}?${query}`, pass === 0 && !fresh ? LIST_TTL : 0));
      total = parsed.total;
      lastPage = parsed.lastPage;
      for (const notice of parsed.notices) found.set(notice.id, notice);
    }
    if (total === 0) return null;
    if (found.size >= total) break;
  }
  if (found.size < total) warnings.push(`"${text}" 검색 결과 ${total}건 중 ${found.size}건만 받음 · 일부 공고가 빠졌을 수 있음`);
  return [...found.values()];
}

export async function fetchSchedule(now: number): Promise<Schedule> {
  const warnings: string[] = [];
  const key = process.env.SEOUL_OPENAPI_KEY?.trim();
  const watched = new Set(WATCHED_PLACES.map((p) => p.place));

  let list: Notice[] | null = null;
  let source: Schedule["source"] = "openapi";
  if (key) {
    try {
      list = await listFromOpenApi(key);
    } catch (error) {
      warnings.push(`Open API 대신 예약 사이트 목록 사용: ${(error as Error).message}`);
    }
  }
  if (list === null) {
    source = "html";
    list = [];
    for (const place of WATCHED_PLACES) list.push(...(await searchFromHtml(place.searchText ?? place.place, warnings)));
  }

  const targets = list.filter((n) => n.place && watched.has(n.place));
  if (source === "openapi" && list.length >= 1000) warnings.push("Open API 결과가 1000건 한도에 닿아 일부 공고가 빠졌을 수 있음");
  for (const place of WATCHED_PLACES) {
    if (targets.some((n) => n.place === place.place)) continue;
    // 장소명이 바뀌었을 때 고치기 쉽도록, 검색어가 제목이나 장소명에 든 공고의 장소명을 함께 알려 준다.
    const word = place.searchText ?? place.place;
    const similar = [...new Set(list.filter((n) => n.place?.includes(word) || n.title.includes(word)).map((n) => n.place ?? "(장소명 없음)"))].slice(0, 3);
    warnings.push(
      `${place.label}의 공고를 찾지 못함 · watch.config.ts의 장소명 확인 필요` + (similar.length ? ` 비슷한 장소명: ${similar.join(", ")}` : ""),
    );
  }

  // 상세는 한 건씩 차례로 가져온다. 캐시가 비어 있을 때 사이트에 요청이 한꺼번에 몰리지 않게 한다.
  const details = new Map<string, NoticeDetail>();
  for (const notice of targets) {
    try {
      details.set(notice.id, parseDetailHtml(await get(`${SITE_BASE}${DETAIL_PATH}?rsv_svc_id=${notice.id}`, DETAIL_TTL), notice.id));
    } catch (error) {
      if (error instanceof SiteError && error.message.includes("차단")) throw error;
      warnings.push(`${notice.title}: 상세 정보를 가져오지 못함 (${(error as Error).message})`);
    }
  }

  const facilities: Facility[] = [
    ...WATCHED_PLACES.map((p) => ({ label: p.label, short: p.short, color: p.color, place: p.place, rules: p.inferredRules ?? [], ruleKind: "inferred" as const, links: [],
      site: { name: "서울시 공공서비스예약", url: SITE_BASE } })),
    ...RULE_FACILITIES.map((f) => ({ label: f.label, short: f.short, color: f.color, place: null, rules: f.rules, rolling: f.rolling, ruleKind: "rule" as const, links: f.links, note: f.note,
      infoUrl: f.sourceUrl, site: f.site })),
  ];
  const notices = mergeNotices(list, details, WATCHED_PLACES);
  const day = 86400 * 1000;
  return {
    generatedAt: now,
    source,
    facilities,
    notices,
    openings: buildOpenings(notices, facilities, now, now - 45 * day, now + 75 * day),
    warnings,
  };
}
