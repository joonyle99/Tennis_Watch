// 대한민국 공휴일. 우주항공청 월력요항을 옮긴 @hyunbinseo/holidays-kr 데이터에
// 패키지에 아직 없는 임시공휴일(watch.config.ts의 EXTRA_HOLIDAYS)을 더한다.
import * as years from "@hyunbinseo/holidays-kr/all";

import { EXTRA_HOLIDAYS } from "../watch.config";
import { weekdayOf } from "./time";

const HOLIDAYS: Record<string, readonly string[]> = Object.assign({}, ...Object.values(years), EXTRA_HOLIDAYS);

/** 데이터가 있는 마지막 해. 이 뒤의 공휴일은 모른다(패키지를 올려야 한다). */
export const HOLIDAY_DATA_UNTIL = Math.max(...Object.keys(years).map((k) => Number(k.slice(1))));

/** 공휴일 이름들. 공휴일이 아니면 null. 대체공휴일·선거일·임시공휴일 포함 */
export function holidayNames(dateKey: string): readonly string[] | null {
  return HOLIDAYS[dateKey] ?? null;
}

export function isHoliday(dateKey: string): boolean {
  return dateKey in HOLIDAYS;
}

/** 토·일 또는 공휴일 */
export function isOffDay(dateKey: string): boolean {
  return weekdayOf(dateKey) >= 5 || isHoliday(dateKey);
}

/** 공휴일 데이터가 그 날짜를 다루는지 */
export function holidayDataCovers(dateKey: string): boolean {
  return Number(dateKey.slice(0, 4)) <= HOLIDAY_DATA_UNTIL;
}
