// 서울시 데이터를 가져와 일정을 만든다. 서버에서만 쓴다.
//
// 요청은 Next.js fetch 캐시에 저장되어(목록 1시간, 상세 12시간) 화면을 여러 번 열어도 사이트에는
// 그 주기로만 요청이 간다. 200 응답만 저장되므로 실패한 응답은 다음 요청 때 다시 시도한다.
import { FALLBACK_AREAS, WATCHED_PLACES } from "../watch.config";
import { buildOpenings, mergeNotices, type Schedule } from "./schedule";
import {
  AREA_CODES, DETAIL_PATH, LIST_PATH, OPENAPI_BASE, OPENAPI_SERVICE, SITE_BASE,
  parseDetailHtml, parseListHtml, parseOpenApi, SiteError, type Notice, type NoticeDetail,
} from "./seoul"; // prettier-ignore

const LIST_TTL = 3600;
const DETAIL_TTL = 12 * 3600;
const MAX_LIST_PAGES = 10;
const HEADERS = { "user-agent": "TennisWatch/0.2 (personal reservation schedule viewer)" };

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
    throw new SiteError("사이트가 비정상 접근으로 판단해 차단했습니다");
  }
  if (response.status !== 200) throw new SiteError(`HTTP ${response.status}`);
  return response.text();
}

async function listFromOpenApi(key: string): Promise<Notice[]> {
  const url = `${OPENAPI_BASE}/${encodeURIComponent(key)}/json/${OPENAPI_SERVICE}/1/1000/${encodeURIComponent("테니스장")}`;
  return parseOpenApi(await get(url, LIST_TTL));
}

async function listFromHtml(area: string): Promise<Notice[]> {
  const code = AREA_CODES[area];
  if (!code) throw new SiteError(`알 수 없는 지역입니다: ${area}`);
  const notices: Notice[] = [];
  for (let page = 1; page <= MAX_LIST_PAGES; page++) {
    // 지역 필터와 함께 currentPage=1을 보내면 0건이 온다. 첫 페이지에는 페이지 번호를 붙이지 않는다(2026-11-29 확인).
    const query = new URLSearchParams({ code: "T100", dCode: "T108", sch_pl: code, sch_order: "1" });
    if (page > 1) query.set("currentPage", String(page));
    const { notices: items, lastPage } = parseListHtml(await get(`${SITE_BASE}${LIST_PATH}?${query}`, LIST_TTL));
    notices.push(...items);
    if (page >= lastPage || items.length === 0) break;
  }
  return notices;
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
      warnings.push(`Open API를 쓰지 못해 예약 사이트 목록으로 대신했습니다: ${(error as Error).message}`);
    }
  }
  if (list === null) {
    source = "html";
    list = [];
    for (const area of FALLBACK_AREAS) list.push(...(await listFromHtml(area)));
  }

  const targets = list.filter((n) => n.place && watched.has(n.place));
  if (targets.length === 0) warnings.push("관심 시설의 공고를 찾지 못했습니다. watch.config.ts의 장소명을 확인하세요.");

  // 상세는 한 건씩 차례로 가져온다. 캐시가 비어 있을 때 사이트에 요청이 한꺼번에 몰리지 않게 한다.
  const details = new Map<string, NoticeDetail>();
  for (const notice of targets) {
    try {
      details.set(notice.id, parseDetailHtml(await get(`${SITE_BASE}${DETAIL_PATH}?rsv_svc_id=${notice.id}`, DETAIL_TTL), notice.id));
    } catch (error) {
      if (error instanceof SiteError && error.message.includes("차단")) throw error;
      warnings.push(`${notice.title}: 상세 정보를 가져오지 못했습니다 (${(error as Error).message})`);
    }
  }

  const facilities = WATCHED_PLACES.map((p) => ({ label: p.label, place: p.place, rules: p.inferredRules ?? [] }));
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
