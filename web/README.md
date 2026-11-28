# Tennis Watch 예약 오픈 달력 (Vercel)

서울시 공공서비스예약 데이터로 테니스장 예약이 언제 열리는지 보여 주는 달력. 배포와 구조는 [docs/VERCEL.md](../docs/VERCEL.md).

| 파일 | 내용 |
|---|---|
| `watch.config.ts` | 관심 시설과 추정 오픈 규칙 |
| `lib/seoul.ts` | 서울시 데이터 해석 (Open API, 목록·상세 HTML) |
| `lib/schedule.ts` | 오픈 일정 계산 |
| `lib/fetch-schedule.ts` | 데이터 가져오기와 캐시 |
| `app/api/schedule/route.ts` | 일정 API |
| `components/ScheduleView.tsx` | 달력 화면 |
