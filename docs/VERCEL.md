# Vercel 버전 (예약 오픈 달력)

`web/`은 Vercel에 올리는 달력 전용 앱이다. 휴대폰에서 어디서든 "언제 예약이 열리는지"를 본다.

## 기존 버전과의 차이

| 기능 | `backend/` + `frontend/` (Mac, Docker) | `web/` (Vercel) |
|---|---|---|
| 오픈 일정 달력 | 있음 | 있음 |
| "이 날 치려면 언제 열리나" | 없음 | 있음 |
| Telegram 알림 | 있음 | 없음 |
| 접수 재개(빈 코트) 감지 | 있음 | 없음. 이전 상태를 저장할 곳이 없다 |
| 화면에서 관심 시설·규칙 바꾸기 | 있음 | 없음. `web/watch.config.ts`를 고친다 |
| 로그인 | 비밀번호 | 없음. 공개 데이터를 보기만 한다 |
| 계속 켜 둘 컴퓨터 | 필요 | 필요 없음 |

두 버전은 데이터를 공유하지 않는다. 각자 서울시 데이터를 가져온다.

## 동작

- 화면을 열면 `/api/schedule`이 서울시 데이터를 가져와 오픈 일정을 계산한다.
- 송파구 테니스장 4곳은 이용안내에 적힌 "매월 20일 오전 10시, 익월 이용분" 규칙으로 계산한다. 송파구 사이트에는 요청하지 않는다(사이트가 중간 인증서를 보내지 않아 프로그램 접속이 까다롭기도 하다. `SITE_RESEARCH.md` 참고).
  - 목록: 서울 열린데이터광장 Open API(`SEOUL_OPENAPI_KEY`). 실패하면 예약 사이트의 강남구 목록.
  - 상세: 관심 시설 공고의 상세 페이지. "이용일 14일 전 14시" 같은 규칙과 접수 시작 시각을 읽는다.
- 가져온 응답은 Vercel의 fetch 캐시에 저장한다(목록 1시간, 상세 12시간). 화면을 자주 열어도 서울시 사이트에는 그 주기로만 요청이 간다.
- `/api/schedule` 응답 자체도 CDN이 10분 동안 재사용한다.
- 함수는 서울 지역(`icn1`)에서 실행한다(`web/vercel.json`). 서울시 사이트가 해외 접속을 막는 경우에 대비한 것이다.
- 빌드할 때는 서울시 사이트에 요청하지 않는다.

## 처음 배포하기

1. https://vercel.com 에서 **Continue with GitHub**로 가입한다. 무료 Hobby 요금제를 고른다.
2. **Add New → Project**에서 `Tennis_Watch` 저장소를 **Import**한다. 저장소가 목록에 없으면 GitHub 권한 설정에서 이 저장소를 허용한다.
3. 설정 화면에서:
   - **Root Directory**: `web`
   - **Environment Variables**: `SEOUL_OPENAPI_KEY` = 서울 Open API 인증키
4. **Deploy**를 누른다. 1~2분 뒤 `https://(프로젝트이름).vercel.app` 주소가 나온다.
5. 휴대폰에서 그 주소를 열고, 브라우저 메뉴의 "홈 화면에 추가"를 누르면 앱처럼 쓸 수 있다.

이후 GitHub에 올라가는 변경은 Vercel이 자동으로 다시 배포한다.

## 텔레그램 당일 알림

매일 00:00 KST(UTC 15:00) 무렵(Vercel 무료 요금제는 그 시각부터 1시간 안 어느 때) Vercel Cron이 `/api/notify`를 부른다. 그날(KST) 열리는 예약을 모아 텔레그램으로 한 번 보낸다. 없으면 보내지 않는다. 보내는 시각에 이미 지난 오픈(동부 0시 등)에는 "이미 열림"을 붙인다.

알림 받을 시설은 `web/watch.config.ts`의 `NOTIFY_FACILITIES`(기본: 동부, 송파, 대치, 잠실)다. 매일 열리는 마루·올림픽·성남은 기본에서 뺐다. 코드 수정 없이 바꾸려면 Vercel 환경변수 `NOTIFY_FACILITIES`에 쉼표로 적고(예: `동부,송파,마루`) 다시 배포한다. 일정은 화면과 같은 `buildOpenings` 결과를 쓴다.

따라 하기용 단계별 안내는 `docs/VERCEL_ALERT_SETUP.md`. Vercel 프로젝트 Settings → Environments → Production → Environment Variables에 셋을 넣고 다시 배포한다.

| 이름 | 값 |
|---|---|
| `TELEGRAM_BOT_TOKEN` | 봇 토큰 (로컬 `.env`의 값) |
| `TELEGRAM_CHAT_ID` | 받을 채팅 ID (로컬 `.env`의 값) |
| `CRON_SECRET` | 아무 긴 임의 문자열. Vercel이 Cron 호출에 `Authorization: Bearer` 로 붙인다. 다른 사람이 주소를 불러 알림을 보내지 못하게 막는다 |

바로 확인하려면 Vercel 대시보드 Settings → Cron Jobs에서 `/api/notify`의 Run을 누른다. 응답이 `{"sent":true}`면 텔레그램에 메시지가 온다.

## 관심 시설이나 규칙 바꾸기

`web/watch.config.ts`를 고쳐 GitHub에 올린다.

| 항목 | 내용 |
|---|---|
| `WATCHED_PLACES` | 서울시 공공서비스예약의 시설. `place`는 사이트의 장소명과 정확히 같아야 한다. `inferredRules`는 관측으로 추정한 규칙("추정"으로 표시) |
| `RULE_FACILITIES` | 사이트에 오픈 규칙이 적혀 있어 계산만으로 보여 주는 시설(송파구 4곳, 대치유수지, 올림픽테니스장, 성남 시립테니스장 9곳). 사이트에 요청하지 않는다. 규칙은 "매월 N일"(`dayOfMonth`), "매월 N째 주 X요일"(`weekOfMonth`, `weekday`), "이용일 N일 전 H시"(`rolling`)로 적는다 |

## 문제 해결

| 증상 | 확인할 것 |
|---|---|
| "(시설)의 공고를 찾지 못했습니다" | `watch.config.ts`의 장소명이 사이트와 같은지 |
| "(검색어) 검색 결과가 없습니다" | Open API가 실패해 예약 사이트를 검색했는데 0건이다. `searchText`를 더 짧게 바꾼다(예: "마루공원" 대신 "마루") |
| "Open API를 쓰지 못해 예약 사이트 목록으로 대신했습니다" | 인증키 값. 화면은 계속 동작한다 |
| "상세 정보를 가져오지 못했습니다 (상세 페이지 구조가 예상과 다릅니다)" | 서울시가 페이지를 또 바꾼 것이다. 해석기(`web/lib/seoul.ts`) 수정이 필요하다 |
| "일정을 불러오지 못했습니다" | Vercel 대시보드의 프로젝트 → Logs |
| 배포 시 지역(region) 관련 오류 | 요금제에서 지역 지정이 안 되는 경우다. `web/vercel.json`의 `regions`를 지운다 |

## 개발

```bash
cd web
npm install
npm test          # 해석기와 일정 계산 테스트 (backend/tests/fixtures의 실제 사이트 자료 사용)
npm run build
npm run dev
```
