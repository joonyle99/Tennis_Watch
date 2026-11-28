// 한국시간은 서머타임이 없어 UTC+9로 고정이다. 날짜 키는 "YYYY-MM-DD"(한국 달력 기준).

const KST_MS = 9 * 3600 * 1000;
export const WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"];

/** 한국 날짜와 시각을 UTC 시각(ms)으로 */
export function kstToMs(dateKey: string, hour = 0, minute = 0): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return Date.UTC(y, m - 1, d, hour, minute) - KST_MS;
}

/** "2025.12.02 09:00" / "2025-12-02 09:00:00.0" 같은 한국시간 문자열을 UTC ms로 */
export function parseKstDateTime(text: string): number | null {
  const m = text.match(/(\d{4})[.-](\d{2})[.-](\d{2})[ T](\d{2}):(\d{2})/);
  if (!m) return null;
  return kstToMs(`${m[1]}-${m[2]}-${m[3]}`, Number(m[4]), Number(m[5]));
}

/** "2025.12.02" / "2025-12-02 ..." 에서 날짜 키 */
export function parseDateKey(text: string): string | null {
  const m = text.match(/(\d{4})[.-](\d{2})[.-](\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

export function kstDateKey(ms: number): string {
  return new Date(ms + KST_MS).toISOString().slice(0, 10);
}

export function kstHourMinute(ms: number): string {
  return new Date(ms + KST_MS).toISOString().slice(11, 16);
}

export function addDays(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** 월요일 0 ~ 일요일 6 */
export function weekdayOf(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function fmtDate(dateKey: string): string {
  const [, m, d] = dateKey.split("-").map(Number);
  return `${m}월 ${d}일 (${WEEKDAYS[weekdayOf(dateKey)]})`;
}

export function fmtDateTime(ms: number): string {
  return `${fmtDate(kstDateKey(ms))} ${kstHourMinute(ms)}`;
}

/** "3시간 후", "2일 전" */
export function fmtRelative(ms: number, now: number): string {
  const diff = ms - now;
  const minutes = Math.round(Math.abs(diff) / 60000);
  const suffix = diff >= 0 ? "후" : "전";
  if (minutes < 1) return "지금";
  if (minutes < 60) return `${minutes}분 ${suffix}`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}시간 ${suffix}`;
  return `${Math.floor(minutes / 1440)}일 ${suffix}`;
}

/** "12/5(토)" */
export function fmtShortDate(dateKey: string): string {
  const [, m, d] = dateKey.split("-").map(Number);
  return `${m}/${d}(${WEEKDAYS[weekdayOf(dateKey)]})`;
}

/** "2일 13시간" / "2시간 13분" / "13분 42초" */
export function fmtCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (days > 0) return `${days}일 ${hours}시간`;
  if (hours > 0) return `${hours}시간 ${minutes}분`;
  return `${minutes}분 ${String(seconds).padStart(2, "0")}초`;
}
