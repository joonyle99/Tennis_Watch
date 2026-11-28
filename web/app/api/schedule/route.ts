import { connection } from "next/server";

import { fetchSchedule } from "@/lib/fetch-schedule";

export async function GET() {
  // 빌드할 때 미리 만들지 않고, 요청이 올 때 만든다.
  await connection();
  try {
    const schedule = await fetchSchedule(Date.now());
    return Response.json(schedule, {
      // Vercel이 10분 동안 응답을 재사용하고, 그 뒤 1시간까지는 이전 응답을 주면서 새로 만든다.
      headers: { "cache-control": "public, s-maxage=600, stale-while-revalidate=3600" },
    });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "알 수 없는 오류" },
      { status: 502, headers: { "cache-control": "no-store" } },
    );
  }
}
