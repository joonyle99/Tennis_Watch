# 텔레그램 당일 알림 설정 (Vercel)

매일 0시쯤, 그날 열리는 예약을 텔레그램으로 받기 위한 설정이다. 한 번만 하면 된다.

## 1. 넣을 값 준비

맥 터미널에서 실행한다.

```bash
grep TELEGRAM ~/Tennis_Watch/.env
```

- `TELEGRAM_BOT_TOKEN=` 뒤의 값 → 봇 토큰
- `TELEGRAM_CHAT_ID=` 뒤의 값 → 채팅 ID
- 폴더 위치가 다르면 경로를 바꾼다. `backend/.env`에 있을 수도 있다.

`CRON_SECRET`에 쓸 임의 문자열을 만든다.

```bash
openssl rand -hex 32
```

값은 채팅이나 메모에 붙여 넣지 말고 Vercel 화면에만 넣는다.

## 2. Vercel에 등록

1. Vercel에서 **tennis_watch** 프로젝트를 연다.
2. **Settings** → 왼쪽 메뉴 **Environments** → **Production**을 누른다.
3. **Environment Variables** 칸에서 **Add**를 누른다.
4. 다음 세 개를 넣는다. 두 번째부터는 **+ Add new variable**로 칸을 추가한다.

   | Type | Key | Value |
   |---|---|---|
   | Secret | `TELEGRAM_BOT_TOKEN` | 봇 토큰 |
   | Secret | `TELEGRAM_CHAT_ID` | 채팅 ID |
   | Secret | `CRON_SECRET` | `openssl rand -hex 32`로 만든 값 |

5. **Environments**는 **Production**을 그대로 두고 **Save**를 누른다.

## 3. 다시 배포

**Deployments** 탭 → 맨 위 배포의 **⋯** → **Redeploy**.
환경변수는 다시 배포해야 적용된다.

## 4. 시험 알림

**Settings** → **Cron Jobs**에서 `/api/notify` 옆의 **Run**을 누른다.

| 결과 | 뜻 |
|---|---|
| 텔레그램에 "🎾 오늘 … 예약 오픈" 도착 | 완료 |
| `"reason":"오늘 열리는 예약 없음"` | 정상. 오늘 열리는 예약이 없어 보내지 않음 |
| `CRON_SECRET이 설정되지 않았습니다` | 2단계의 `CRON_SECRET` 누락 또는 3단계 재배포 안 함 |
| `TELEGRAM_BOT_TOKEN 또는 TELEGRAM_CHAT_ID가 없습니다` | 2단계 값 누락 또는 재배포 안 함 |
| `텔레그램 오류 HTTP 401` | 봇 토큰이 틀림 |
| `텔레그램 오류 HTTP 400: chat not found` | 채팅 ID가 틀렸거나, 텔레그램에서 봇에게 먼저 말을 건 적이 없음 |

## 참고

- 알림 받을 시설 기본값은 동부, 송파, 대치, 잠실이다. 바꾸려면 환경변수 `NOTIFY_FACILITIES`(Type: Config)를 추가해 쉼표로 적고(예: `동부,송파,마루`) 다시 배포한다. 이름은 마루, 동부, 잠실, 송파, 대치, 올림픽, 성남.

- 매일 00:00 KST(UTC 15:00)에 실행된다. 무료 요금제는 그 시각부터 1시간 안 어느 때 실행된다. 시각은 `web/vercel.json`의 `crons`에서 바꾼다.
- 봇 토큰을 새로 받으면(BotFather `/revoke`) `TELEGRAM_BOT_TOKEN`만 바꾸고 다시 배포한다.
