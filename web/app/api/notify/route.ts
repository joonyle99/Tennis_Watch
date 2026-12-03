import { connection } from "next/server";

import { fetchSchedule } from "@/lib/fetch-schedule";
import { sendTelegram, todayMessage } from "@/lib/notify";
import { NOTIFY_FACILITIES } from "@/watch.config";

/**
 * 매일 0시(KST) 무렵 Vercel Cron이 부른다(vercel.json). 오늘 열리는 예약을 텔레그램으로 보낸다.
 * Vercel은 CRON_SECRET이 있으면 "Authorization: Bearer <CRON_SECRET>"을 붙여 부르므로, 그 값이 맞을 때만 실행한다.
 */
export async function GET(request: Request) {
  await connection();
  const secret = process.env.CRON_SECRET;
  if (!secret) return json({ error: "CRON_SECRET이 설정되지 않았습니다" }, 500);
  if (request.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "권한 없음" }, 401);

  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) return json({ error: "TELEGRAM_BOT_TOKEN 또는 TELEGRAM_CHAT_ID가 없습니다" }, 500);

  try {
    const now = Date.now();
    const schedule = await fetchSchedule(now);
    const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined;
    const only = process.env.NOTIFY_FACILITIES?.trim() ? process.env.NOTIFY_FACILITIES.split(",") : NOTIFY_FACILITIES;
    const text = todayMessage(schedule, now, { siteUrl, only });
    if (text === null) return json({ sent: false, reason: `오늘 열리는 예약 없음 (알림 시설: ${only.join(", ")})` });
    await sendTelegram(token, chatId, text);
    return json({ sent: true });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "알 수 없는 오류" }, 502);
  }
}

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}
