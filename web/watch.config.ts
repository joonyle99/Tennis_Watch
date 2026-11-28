// 달력에 보여 줄 테니스장과 반복 오픈 규칙.
// 바꾼 뒤 GitHub에 올리면 Vercel이 다시 배포한다.

export interface MonthlyRule {
  /** 매월 며칠에 열리는지 (한국시간) */
  dayOfMonth: number;
  /** 열리는 시각 "HH:MM" (한국시간) */
  time: string;
  /** 이 오픈으로 열리는 이용일 범위. monthOffset 1은 다음 달이다. endDay 31은 그달 말일까지를 뜻한다. */
  covers: { monthOffset: 0 | 1; startDay: number; endDay: number };
  description: string;
}

/** 관측으로 추정한 규칙 */
export type InferredRule = MonthlyRule;

export interface WatchedPlace {
  /** 서울시 공공서비스예약의 장소명(Open API의 PLACENM)과 같아야 한다. */
  place: string;
  /** 달력에 표시할 이름 */
  label: string;
  /**
   * Open API를 쓸 수 없을 때 예약 사이트에서 검색할 말. 없으면 place로 검색한다.
   * 사이트 검색은 장소명 전체로는 결과가 안 나올 때가 있어 짧은 말을 쓴다. 결과는 place와 정확히 같은 것만 남긴다.
   */
  searchText?: string;
  /**
   * 관측으로 추정한 반복 규칙. 공고가 올라오기 전에 예정일을 보여 주는 데만 쓴다.
   * 실제 공고가 올라오면 공고의 접수 시작 일시가 우선한다.
   */
  inferredRules?: InferredRule[];
}

export const WATCHED_PLACES: WatchedPlace[] = [
  // 사이트 검색에서 "마루공원"은 0건, "마루"는 6건이 나온다(2026-11-29 확인).
  { place: "마루공원", label: "마루공원", searchText: "마루" },
  {
    place: "동부도로사업소 테니스장",
    label: "동부도로사업소",
    searchText: "동부도로사업소",
    // 관측: 10월 25일 00:00(11월 1~15일분), 11월 10일 00:00(11월 16~30일분), 11월 25일 00:00(12월 1~15일분).
    // 사이트가 정한 규칙이 아니라 관측에서 추정한 것이므로 이후 공고와 다를 수 있다.
    inferredRules: [
      { dayOfMonth: 10, time: "00:00", covers: { monthOffset: 0, startDay: 16, endDay: 31 }, description: "그달 16일~말일 이용분" },
      { dayOfMonth: 25, time: "00:00", covers: { monthOffset: 1, startDay: 1, endDay: 15 }, description: "다음 달 1~15일 이용분" },
    ],
  },
];


export interface RuleFacility {
  /** 달력에 표시할 이름. 같은 규칙으로 함께 열리는 시설은 한 묶음으로 둔다. */
  label: string;
  /** 사이트에 안내된 규칙. 사이트에 요청하지 않고 이 규칙으로 계산한다. */
  rules: MonthlyRule[];
  /** 예약 바로가기 */
  links: { title: string; url: string }[];
  /** 규칙의 근거 */
  sourceUrl: string;
  note?: string;
}

const SONGPA = "https://spc.esongpa.or.kr";

/**
 * 사이트에 오픈 규칙이 적혀 있어 계산만으로 보여 주는 시설.
 * 송파구 4곳 이용안내(2026-11-29 확인): "매월 20일 오전 10시부터 익월 코트 이용에 대한 선착순 예약 접수가 시작됩니다."
 */
export const RULE_FACILITIES: RuleFacility[] = [
  {
    label: "송파구 테니스장",
    rules: [{ dayOfMonth: 20, time: "10:00", covers: { monthOffset: 1, startDay: 1, endDay: 31 }, description: "다음 달 전체 이용분" }],
    links: [
      { title: "오륜테니스장", url: `${SONGPA}/page/rent/s04.od.list.php` },
      { title: "성내천테니스장", url: `${SONGPA}/page/rent/s06.od.list.php` },
      { title: "송파테니스장", url: `${SONGPA}/page/rent/s05.od.list.php` },
      { title: "오금공원테니스장", url: `${SONGPA}/page/rent/s03.od.list.php` },
    ],
    sourceUrl: `${SONGPA}/page/rent/s04.info.php`,
    note: "송파구민 전용 · 당월 남은 코트는 언제든 예약 가능",
  },
];
