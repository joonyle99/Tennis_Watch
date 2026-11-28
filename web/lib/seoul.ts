// 서울시 공공서비스예약 데이터 해석. 근거는 docs/SITE_RESEARCH.md.
// 날짜·시간대별 잔여(달력 AJAX)는 사이트가 자동 접근을 막고 있어 다루지 않는다.
import * as cheerio from "cheerio";

import { parseDateKey, parseKstDateTime } from "./time";

export const SITE_BASE = "https://yeyak.seoul.go.kr";
export const OPENAPI_BASE = "http://openapi.seoul.go.kr:8088";
export const OPENAPI_SERVICE = "ListPublicReservationSport";
export const LIST_PATH = "/web/search/selectPageListDetailSearchImg.do";
export const DETAIL_PATH = "/web/reservation/selectReservView.do";

export const AREA_CODES: Record<string, string> = {
  강남구: "SE01", 강동구: "SE02", 강북구: "SE03", 강서구: "SE04", 관악구: "SE05", 광진구: "SE06",
  구로구: "SE07", 금천구: "SE08", 노원구: "SE09", 도봉구: "SE10", 동대문구: "SE11", 동작구: "SE12",
  마포구: "SE13", 서대문구: "SE14", 서초구: "SE15", 성동구: "SE16", 성북구: "SE17", 송파구: "SE18",
  양천구: "SE19", 영등포구: "SE20", 용산구: "SE21", 은평구: "SE22", 종로구: "SE23", 중구: "SE24", 중랑구: "SE25",
}; // prettier-ignore

export type Status = "AVAILABLE" | "UNAVAILABLE" | "NOT_OPEN" | "CLOSED" | "UNKNOWN";
export type DayType = "WEEKDAY" | "WEEKEND" | "UNKNOWN";

export interface Notice {
  id: string;
  title: string;
  place: string | null;
  area: string | null;
  rawStatus: string | null;
  status: Status;
  /** UTC ms. 목록 HTML에는 시각이 없어 null일 수 있다(상세에서 채운다). */
  receptionStart: number | null;
  receptionEnd: number | null;
  useStart: string | null;
  useEnd: string | null;
  url: string;
}

export interface NoticeDetail {
  id: string;
  rawStatus: string | null;
  status: Status;
  receptionStart: number | null;
  receptionEnd: number | null;
  useStart: string | null;
  useEnd: string | null;
  /** "이용일 N일 전 H시부터" 롤링 접수 규칙. 회차별 공고에서는 null이다. */
  openDaysBefore: number | null;
  openHour: number | null;
}

export class SiteError extends Error {}

const STATUS: Record<string, Status> = {
  접수중: "AVAILABLE",
  예약마감: "UNAVAILABLE",
  접수종료: "UNAVAILABLE",
  안내중: "NOT_OPEN",
  예약일시중지: "CLOSED",
  예약일시정지: "CLOSED",
};

export function mapStatus(raw: string | null | undefined): Status {
  return (raw && STATUS[raw.replace(/\s+/g, "")]) || "UNKNOWN";
}

export function noticeUrl(id: string): string {
  return `${SITE_BASE}${DETAIL_PATH}?rsv_svc_id=${id}`;
}

function clean(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).replace(/\s+/g, " ").trim();
  return text && text.toLowerCase() !== "null" ? text : null;
}

function int(value: unknown): number | null {
  const text = clean(value);
  return text && /^\d+$/.test(text) ? Number(text) : null;
}

/** 공고명에서 평일용/주말용 구분. 섞여 있거나 표기가 없으면 UNKNOWN. */
export function dayTypeOf(title: string): DayType {
  const weekday = title.includes("평일");
  const weekend = /주말|공휴일|토\s*\/\s*일|토요일|일요일/.test(title);
  if (weekday && !weekend) return "WEEKDAY";
  if (weekend && !weekday) return "WEEKEND";
  return "UNKNOWN";
}

// ---------------------------------------------------------------- Open API

/** Open API 응답. 오류는 json을 요청해도 XML로 온다. */
export function parseOpenApi(text: string): Notice[] {
  const body = text.trim();
  if (body.startsWith("<")) {
    const code = body.match(/<CODE>([^<]+)<\/CODE>/)?.[1];
    if (code === "INFO-200") return [];
    throw new SiteError(code === "INFO-100" ? "Open API 인증키가 유효하지 않습니다 (INFO-100)" : `Open API 오류 ${code ?? "알 수 없음"}`);
  }
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new SiteError("Open API 응답이 JSON이 아닙니다");
  }
  const service = payload[OPENAPI_SERVICE] as { RESULT?: { CODE?: string }; row?: Record<string, unknown>[] } | undefined;
  const code = service?.RESULT?.CODE ?? (payload.RESULT as { CODE?: string } | undefined)?.CODE;
  if (code === "INFO-200") return [];
  if (!service || code !== "INFO-000") throw new SiteError(`Open API 오류 ${code ?? "응답 형식이 다릅니다"}`);

  return (service.row ?? []).map((row) => {
    const id = clean(row.SVCID);
    if (!id) throw new SiteError("Open API 행에 SVCID가 없습니다");
    const rawStatus = clean(row.SVCSTATNM);
    return {
      id,
      title: clean(row.SVCNM) ?? "",
      place: clean(row.PLACENM),
      area: clean(row.AREANM),
      rawStatus,
      status: mapStatus(rawStatus),
      receptionStart: parseKstDateTime(clean(row.RCPTBGNDT) ?? ""),
      receptionEnd: parseKstDateTime(clean(row.RCPTENDDT) ?? ""),
      useStart: parseDateKey(clean(row.SVCOPNBGNDT) ?? ""),
      useEnd: parseDateKey(clean(row.SVCOPNENDDT) ?? ""),
      url: noticeUrl(id),
    };
  });
}

// ---------------------------------------------------------------- HTML 목록

export function parseListHtml(html: string): { notices: Notice[]; total: number; lastPage: number } {
  const $ = cheerio.load(html);
  const totalText = $(".title_dep1 .text_red").first().text().replace(/,/g, "").trim();
  if (!/^\d+$/.test(totalText)) throw new SiteError("목록 페이지에서 총 건수를 찾지 못했습니다");
  const total = Number(totalText);

  const notices: Notice[] = [];
  $("ul.img_board a[onclick*=fnDetailPage]").each((_, el) => {
    const a = $(el);
    const id = a.attr("onclick")?.match(/fnDetailPage\('([^']+)'/)?.[1];
    const title = clean(a.find(".tit1").text());
    if (!id || !title) throw new SiteError("목록 항목의 구조가 예상과 다릅니다");

    let place = clean(a.find(".ib_attr .sch-rslt").first().text());
    let area: string | null = null;
    const pm = place?.match(/^(.*?)\s*\(([^()]+)\)$/);
    if (pm) [place, area] = [pm[1], pm[2]];

    const range = (marker: string) => {
      const text = a.find(`.ib_attr b.${marker}`).parent().text();
      const m = text.match(/(\d{4}\.\d{2}\.\d{2})\s*~\s*(\d{4}\.\d{2}\.\d{2})/);
      return m ? [parseDateKey(m[1]), parseDateKey(m[2])] : [null, null];
    };
    const [useStart, useEnd] = range("date2");
    const rawStatus = clean(a.find(".bd_label[class*=status]").first().text());
    notices.push({
      id, title, place, area, rawStatus, status: mapStatus(rawStatus),
      receptionStart: null, receptionEnd: null, useStart, useEnd, url: noticeUrl(id),
    }); // prettier-ignore
  });
  if (total > 0 && notices.length === 0) throw new SiteError("총 건수는 있는데 목록 항목을 찾지 못했습니다");

  const pages = [...($(".paging").html() ?? "").matchAll(/fnGoPage\('(\d+)'\)/g)].map((m) => Number(m[1]));
  return { notices, total, lastPage: Math.max(1, ...pages) };
}

// ---------------------------------------------------------------- HTML 상세

export function parseDetailHtml(html: string, id: string): NoticeDetail {
  const $ = cheerio.load(html);
  // 2026년 11월 개편 전에는 .dt_top_box 안에 제목(.tit)과 상태가 있었고, 개편 후에는 .reserve_title로 옮겨졌다.
  // 정보 목록(.dt_top_list)과 숨은 입력값(#aform)은 두 구조에 모두 있다.
  const list = $(".dt_top_list").first();
  if (!list.length) throw new SiteError("상세 페이지 구조가 예상과 다릅니다");

  const rows: Record<string, string> = {};
  list.find("li").each((_, el) => {
    const li = $(el);
    const label = clean(li.find("b.tit1").first().text());
    if (!label) return;
    li.find("b.tit1").first().remove();
    rows[label] = clean(li.text()) ?? "";
  });
  const form: Record<string, string> = {};
  $("#aform input[name]").each((_, el) => {
    form[$(el).attr("name")!] = $(el).attr("value") ?? "";
  });
  if (form.rsv_svc_id && form.rsv_svc_id !== id) throw new SiteError(`요청한 공고(${id})와 다른 공고의 페이지입니다`);

  const reception = rows["접수기간"]?.match(/(\d{4}\.\d{2}\.\d{2} \d{2}:\d{2})\s*~\s*(\d{4}\.\d{2}\.\d{2} \d{2}:\d{2})/);
  const use = rows["이용기간"]?.match(/(\d{4}\.\d{2}\.\d{2})\s*~\s*(\d{4}\.\d{2}\.\d{2})/);
  if (!reception || !use) throw new SiteError("상세 페이지에서 접수기간 또는 이용기간을 찾지 못했습니다");

  const rawStatus = clean($(".reserve_title .common-badge").first().text()) ?? clean($(".dt_top_box .bd_label[class*=status]").first().text());
  return {
    id,
    rawStatus,
    status: mapStatus(rawStatus),
    receptionStart: parseKstDateTime(reception[1]),
    receptionEnd: parseKstDateTime(reception[2]),
    useStart: parseDateKey(use[1]),
    useEnd: parseDateKey(use[2]),
    openDaysBefore: int(form.use_stdr_rcept_daycnt),
    openHour: int(form.use_stdr_rcept_time),
  };
}
