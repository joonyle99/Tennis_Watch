// 예약 오픈 당일 0시 텔레그램 알림. 서버에서만 쓴다.
import type { Opening, Schedule } from "./schedule";
import { addDays, fmtShortDate, kstDateKey, kstHourMinute, kstToMs } from "./time";

const KIND_NOTE: Record<Opening["kind"], string> = { notice: "", rolling: "", rule: "", inferred: " (추정)" };

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function useRange(o: Opening): string {
  if (!o.useStart) return "";
  if (!o.useEnd || o.useEnd === o.useStart) return `${fmtShortDate(o.useStart)} 하루치`;
  return `${fmtShortDate(o.useStart)}~${fmtShortDate(o.useEnd)}`;
}

/**
 * now가 속한 날(KST)에 열리는 예약을 모아 텔레그램 HTML 메시지로 만든다. 없으면 null.
 * 매일 0시 무렵에 불린다. 보내는 시각에 이미 지난 오픈(예: 0시 정각)에는 "이미 열림"을 붙인다.
 */
export function todayMessage(schedule: Schedule, now: number, options: { siteUrl?: string; only?: string[] } = {}): string | null {
  const { siteUrl, only } = options;
  const today = kstDateKey(now);
  const from = kstToMs(today);
  const to = kstToMs(addDays(today, 1));
  const wanted = only ? notifyLabels(schedule, only) : null;
  const openings = schedule.openings.filter((o) => o.opensAt >= from && o.opensAt < to && (!wanted || wanted.has(o.facility)));
  if (openings.length === 0) return null;

  const lines = [`🎾 <b>오늘 ${fmtShortDate(today)} 예약 오픈</b>`, ""];
  for (const o of openings) {
    const range = useRange(o);
    const link = o.targets[0]?.url;
    const name = link ? `<a href="${escapeHtml(link)}">${escapeHtml(o.facility)}</a>` : escapeHtml(o.facility);
    lines.push(`• <b>${kstHourMinute(o.opensAt)}</b> ${name}${range ? ` — ${range}` : ""}${KIND_NOTE[o.kind]}${o.opensAt <= now ? " · 이미 열림" : ""}`);
  }
  if (openings.some((o) => o.kind === "inferred")) lines.push("", "(추정)은 지난 공고로 짐작한 시각입니다.");
  if (siteUrl) lines.push("", `<a href="${escapeHtml(siteUrl)}">Tennis Watch에서 보기</a>`);
  return lines.join("\n");
}

/** 알림 받을 시설의 이름(short 또는 label)을 시설 label로 바꾼다. */
export function notifyLabels(schedule: Schedule, names: string[]): Set<string> {
  const keys = new Set(names.map((n) => n.trim()).filter(Boolean));
  return new Set(schedule.facilities.filter((f) => keys.has(f.label) || (f.short && keys.has(f.short))).map((f) => f.label));
}

/** 텔레그램으로 보낸다. 오류 메시지에 토큰이 들어가지 않게 한다. */
export async function sendTelegram(token: string, chatId: string, text: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true }),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    throw new Error(`텔레그램 요청 실패 (${error instanceof Error ? error.name : "알 수 없음"})`);
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { description?: string } | null;
    throw new Error(`텔레그램 오류 HTTP ${response.status}${body?.description ? `: ${body.description}` : ""}`);
  }
}
