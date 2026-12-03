// 달력에 보여 줄 테니스장과 반복 오픈 규칙.
// 바꾼 뒤 GitHub에 올리면 Vercel이 다시 배포한다.

export interface MonthlyRule {
  /** 매월 며칠에 열리는지 (한국시간). weekOfMonth와 둘 중 하나를 쓴다. */
  dayOfMonth?: number;
  /**
   * 매월 몇째 주에 열리는지. 1일이 든 주가 첫째 주이고, 주는 일요일에 시작한다(사이트 달력과 같다).
   * 예: weekOfMonth 3, weekday 0은 "셋째 주 월요일".
   */
  weekOfMonth?: number;
  /** weekOfMonth와 함께 쓰는 요일. 월요일 0 ~ 일요일 6 */
  weekday?: number;
  /** 열리는 시각 "HH:MM" (한국시간) */
  time: string;
  /** 이 오픈으로 열리는 이용일 범위. monthOffset 1은 다음 달이다. endDay 31은 그달 말일까지를 뜻한다. */
  covers: { monthOffset: 0 | 1; startDay: number; endDay: number };
  /** 그날이 토·일·공휴일이면 다음 평일에 연다. 사이트가 그렇게 안내한 시설에만 쓴다. */
  offDayToNextWeekday?: boolean;
  description: string;
}

/** 관측으로 추정한 규칙 */
export type InferredRule = MonthlyRule;

/** 시설 색. 화면의 필터, 달력, 목록에서 같은 색으로 시설을 알아보게 한다. */
export type FacilityColor = "green" | "blue" | "violet" | "orange" | "rose" | "teal" | "indigo";

export interface WatchedPlace {
  /** 서울시 공공서비스예약의 장소명(Open API의 PLACENM)과 같아야 한다. */
  place: string;
  /** 달력에 표시할 이름 */
  label: string;
  /** 필터처럼 좁은 곳에 쓰는 짧은 이름 */
  short: string;
  color: FacilityColor;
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
  { place: "마루공원", label: "마루공원", short: "마루", color: "green", searchText: "마루" },
  {
    place: "동부도로사업소 테니스장",
    label: "동부도로사업소", short: "동부", color: "blue",
    searchText: "동부도로사업소",
    // 관측: 10월 25일 00:00(11월 1~15일분), 11월 10일 00:00(11월 16~30일분), 11월 25일 00:00(12월 1~15일분).
    // 사이트가 정한 규칙이 아니라 관측에서 추정한 것이므로 이후 공고와 다를 수 있다.
    inferredRules: [
      { dayOfMonth: 10, time: "00:00", covers: { monthOffset: 0, startDay: 16, endDay: 31 }, description: "그달 16일~말일 이용분" },
      { dayOfMonth: 25, time: "00:00", covers: { monthOffset: 1, startDay: 1, endDay: 15 }, description: "다음 달 1~15일 이용분" },
    ],
  },
];


export interface RollingRule {
  /** 이용일 며칠 전에 열리는지 */
  daysBefore: number;
  /** 열리는 시각(시, 한국시간) */
  hour: number;
  description: string;
}

export interface RuleFacility {
  /** 달력에 표시할 이름. 같은 규칙으로 함께 열리는 시설은 한 묶음으로 둔다. */
  label: string;
  short: string;
  color: FacilityColor;
  /** 사이트에 안내된 매월 규칙. 사이트에 요청하지 않고 이 규칙으로 계산한다. */
  rules: MonthlyRule[];
  /** 사이트에 안내된 "이용일 N일 전" 규칙. 매일 하루치씩 열린다. */
  rolling?: RollingRule;
  /** 예약 바로가기 */
  links: { title: string; url: string }[];
  /** 규칙의 근거(이용안내) */
  sourceUrl: string;
  /** 예약 사이트 이름과 첫 화면 */
  site: { name: string; url: string };
  note?: string;
}

const SONGPA = "https://spc.esongpa.or.kr";
const SONGPA_CLUB = "https://club.esongpa.or.kr";
const DAECHI = "https://www.xn--vk1b79znxd34c61h.kr"; // 대치유수지.kr

/**
 * 사이트에 오픈 규칙이 적혀 있어 계산만으로 보여 주는 시설.
 * 송파구 4곳 이용안내(2026-11-29 확인): "매월 20일 오전 10시부터 익월 코트 이용에 대한 선착순 예약 접수가 시작됩니다."
 */
export const RULE_FACILITIES: RuleFacility[] = [
  {
    label: "송파구 테니스장", short: "송파", color: "violet",
    rules: [{ dayOfMonth: 20, time: "10:00", covers: { monthOffset: 1, startDay: 1, endDay: 31 }, description: "다음 달 전체 이용분" }],
    links: [
      { title: "오륜테니스장", url: `${SONGPA}/page/rent/s04.od.list.php` },
      { title: "성내천테니스장", url: `${SONGPA}/page/rent/s06.od.list.php` },
      { title: "송파테니스장", url: `${SONGPA}/page/rent/s05.od.list.php` },
      { title: "오금공원테니스장", url: `${SONGPA}/page/rent/s03.od.list.php` },
    ],
    sourceUrl: `${SONGPA}/page/rent/s04.info.php`,
    site: { name: "송파구공공체육시설 통합사이트", url: SONGPA },
    note: "송파구민 전용 · 당월 남은 코트는 언제든 예약 가능",
  },
  {
    label: "잠실유수지", short: "잠실", color: "indigo",
    // 송파구체육회 이용안내(2026-12-03 확인): "송파구민(재직자) 우선 접수: 매월 20일 10:00~18:00 선착순",
    // "서울시민 누구나 접수: 매월 21일부터", "20일이 주말, 공휴일인 경우 다음 평일에 접수".
    // 서울시 공공서비스예약의 잠실유수지 공고는 2026년 2월분이 마지막이라 이 사이트 기준으로 계산한다. 사이트에 접속하지 않는다.
    rules: [{ dayOfMonth: 20, time: "10:00", covers: { monthOffset: 1, startDay: 1, endDay: 31 }, offDayToNextWeekday: true, description: "다음 달 이용분 (송파구민·재직자 우선, 다음 날부터 서울시민)" }],
    links: [{ title: "잠실유수지 테니스장", url: `${SONGPA_CLUB}/page/rent/s07.od.list.php` }],
    sourceUrl: `${SONGPA_CLUB}/page/rent/s07.info.php`,
    site: { name: "송파구체육회", url: SONGPA_CLUB },
    note: "2면 · 20일이 주말·공휴일이면 다음 평일 · 평일야간·주말·공휴일은 송파구민·재직자만 · ID당 월 8타임 · 신청 후 2시간 안에 결제 · 주차 사전등록",
  },
  {
    label: "대치유수지", short: "대치", color: "orange",
    // 대관안내(2026-11-29 확인): "월 예약의 기준일은 매월 셋째 주 월요일 09:00입니다. 매달의 첫째주는 1일이
    // 목,금,토에 해당하더라도 첫째주로 봅니다. 예: 10월 예약은 9월 셋째 주 월요일입니다."
    // 사이트가 매크로 등 빈번한 자동 접속을 금지하므로(공지 2026-04-02) 이 시설은 규칙으로만 계산하고 접속하지 않는다.
    rules: [{ weekOfMonth: 3, weekday: 0, time: "09:00", covers: { monthOffset: 1, startDay: 1, endDay: 31 }, description: "다음 달 전체 이용분 (선착순)" }],
    links: [{ title: "대치유수지 테니스장", url: `${DAECHI}/?act=reservation.reservation_list&type=8` }],
    sourceUrl: `${DAECHI}/?act=info.page&pcode=service_2`,
    site: { name: "대치유수지체육공원", url: DAECHI },
    note: "A·B·C 3면 · 강남구 주민 우선 추첨(둘째 주 월~수) 뒤 남은 코트를 선착순 · 하루 전까지 예약",
  },
  {
    label: "올림픽테니스장", short: "올림픽", color: "rose",
    // 시설이용안내(2026-11-29 확인): "이용일 6일 전 오전 9시부터 선착순 예약.
    // 예시 : 9월 7일 코트 예약은 9월 1일 오전 9시부터 신청 가능"
    rules: [],
    rolling: { daysBefore: 6, hour: 9, description: "6일 뒤 하루치 (선착순)" },
    links: [{ title: "올림픽테니스장", url: "https://www.ksponco.or.kr/online/tennis/resrvtn_aplictn.do" }],
    sourceUrl: "https://www.ksponco.or.kr/online/tennis/usage_guide.do",
    site: { name: "올림픽테니스장 온라인 예약", url: "https://www.ksponco.or.kr/online/tennis/index.do" },
    note: "실외 14면·실내 4면·센터 1면 · 1인 2시간까지 · 남은 코트는 당일 현장 접수",
  },
  {
    label: "성남 시립테니스장", short: "성남", color: "teal",
    // 2025년도 테니스장 운영 방식 안내(공지 idx 249, 이미지): "예약일 - 관내 주민: 이용일 3일 전 07:00부터,
    // 관외 주민: 이용일 2일 전 07:00부터". 2026년 공지(페널티 제도, 매크로 차단 시스템)는 예약일을 바꾸지 않았다.
    // 사용자는 송파구민이라 관외 기준으로 계산한다. 매크로 차단 시스템이 있어 사이트에는 접속하지 않는다.
    // 탄천테니스장은 운영 주체(탄천종합운동장)가 달라 같은 규칙인지 확인하지 못해 넣지 않았다.
    rules: [],
    rolling: { daysBefore: 2, hour: 7, description: "2일 뒤 하루치 (관외 주민 기준)" },
    links: [{ title: "성남 테니스장 예약", url: "https://res.isdc.co.kr/facilityList.do?facType=29" }],
    sourceUrl: "https://res.isdc.co.kr/noticeDetail.do?idx=249",
    site: { name: "성남도시개발공사 공공시설예약", url: "https://res.isdc.co.kr/index.do" },
    note: "양지·수내·대원·황송·희망대·야탑·태평·구미·정자동 9곳 · 성남시민·성남 직장인은 3일 전 07:00 · 2시간 1회, 2~8명, 당일 현장 결제",
  },
];

/**
 * 텔레그램 알림을 받을 시설(short 이름). 여기 없는 시설은 화면에만 나오고 알림은 오지 않는다.
 * 마루·올림픽·성남은 매일 열려 알림이 매일 오므로 뺐다(2026-12-03 사용자 요청).
 * Vercel 환경변수 NOTIFY_FACILITIES(쉼표로 구분, 예: "동부,송파")가 있으면 그 값을 쓴다.
 */
export const NOTIFY_FACILITIES = ["동부", "송파", "대치", "잠실"];

/**
 * 공휴일 데이터(@hyunbinseo/holidays-kr, 월력요항 기준)에 아직 없는 임시공휴일을 여기에 더한다.
 * 예: { "2027-03-03": ["임시공휴일"] }. 패키지가 새 연도·임시공휴일을 반영하면 지운다.
 */
export const EXTRA_HOLIDAYS: Record<string, string[]> = {};
