<div align="center">

<img src="docs/images/hero.png" alt="롤 매칭방 화면: 파티 목록, 라인별 신청 현황, 다크 모드" width="100%">

<br>

**카카오톡 오픈채팅방에서 롤 파티를 모을 때, 링크 하나로 라인을 정리하는 실시간 모집 보드**

[![바로 써보기](https://img.shields.io/badge/%EB%B0%94%EB%A1%9C_%EC%8D%A8%EB%B3%B4%EA%B8%B0-lolmatch.onrender.com-2347ff?style=for-the-badge)](https://lolmatch.onrender.com)

![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?style=flat-square&logo=express&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-4-010101?style=flat-square&logo=socketdotio&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-2-6E9F18?style=flat-square&logo=vitest&logoColor=white)
![Render](https://img.shields.io/badge/Render-%EB%B0%B0%ED%8F%AC-46E3B7?style=flat-square&logo=render&logoColor=black)

</div>

> 저장소 이름: `LOLMatch` · 서비스 이름: **롤 매칭방**

## 왜 만들었나요

오픈채팅방에서 "탑 나요", "미드요"를 채팅으로 주고받으면 금방 스크롤에 묻히고, 누가 어느 라인인지
겹치거나 빠지기 쉽습니다. 그런데 카카오톡 오픈채팅방에는 **공식 봇 API가 없고**, 비공식 알림 봇은
약관 위반이라 계정이 정지될 수 있어요.

그래서 **링크로 여는 웹 보드**를 만들었습니다. 링크를 채팅방에 한 번 올리면, 들어온 사람마다
자기 라인을 눌러 **저장**하고, 모두의 화면에 바로 반영됩니다. 앱 설치도, 로그인도 필요 없어요.

## 사용 방법

<table>
  <tr>
    <th width="33%">① 파티 만들기</th>
    <th width="33%">② 링크 공유</th>
    <th width="33%">③ 라인 골라 참가</th>
  </tr>
  <tr>
    <td><img src="docs/images/step-create.png" alt="새 파티 폼: 큐, 티어, 시간, 내 라인 선택"></td>
    <td><img src="docs/images/step-share.png" alt="링크 복사 버튼을 누르면 '링크를 복사했어요' 안내가 뜬 화면"></td>
    <td><img src="docs/images/step-join.png" alt="라인별 신청 현황: 내 자리는 연두색으로 표시"></td>
  </tr>
  <tr>
    <td>닉네임을 적고 <b>+ 새 파티</b>를 눌러 큐·티어·시간·내 라인을 고른 뒤 <b>파티 만들기</b>.</td>
    <td>아래 <b>링크 복사</b>를 눌러 카카오톡 오픈채팅방에 붙여넣기. 방마다 고유 코드가 붙어 다른 방과 섞이지 않아요.</td>
    <td>친구가 링크를 열고 닉네임을 적은 뒤, 파티를 눌러 갈 라인을 고르고 <b>참가하기</b>. 모두의 화면에 바로 반영돼요.</td>
  </tr>
</table>

### 단계별로 자세히

1. **링크 열기** — https://lolmatch.onrender.com 을 열면 방 코드가 자동으로 만들어집니다.
   방 이름을 직접 정하고 싶으면 주소 뒤에 `?room=우리방` 을 붙이세요. 같은 링크를 연 사람끼리만 같은 방이에요.
2. **닉네임 입력** — 오픈채팅방 닉네임을 그대로 쓰면 누가 누군지 헷갈리지 않아요. 브라우저가 기억해 둡니다(1~16자).
3. **파티 만들기** — `+ 새 파티`에서 고릅니다.
   - 큐: 일반게임 · 칼바람 · 솔로랭크 · 자유랭크 · 5인 자유랭 · 기타
   - 티어: 아이언 ~ 챌린저, 상관없음
   - 시간: **필수**, 지금부터 7일 이내
   - 내 라인: 여러 개 고를 수 있고, `ALL`은 다섯 라인 전부(칼바람은 라인 없이 참가)
4. **공유** — 카드 아래 `링크 복사` → 오픈채팅방에 붙여넣기. 채팅방에는 제목과 설명이 담긴 링크 미리보기가 떠요.
5. **참가·수정** — 파티를 눌러 라인을 고르고 `참가하기`. 바꾸고 싶으면 라인을 다시 골라 `내 라인 저장`,
   한 라인만 빼려면 신청 현황에서 내 이름 옆 `✕`, 완전히 빠지려면 `파티 나가기`.
6. **모집 완료** — 다섯 명이 차면 인원수가 연두색 **5/5**로 바뀝니다.

### 화면 읽는 법

| 표시 | 뜻 |
|------|------|
| 🟦 파란 칸 | 누군가 신청한 라인 |
| ⬜ 점선 칸 | 아직 빈 라인 — 여기 사람이 필요해요 |
| 🟩 연두 칸 | 내가 신청한 라인 |
| 🟩 **5/5** | 모집 완료 |
| 칼바람 파티 | 라인 대신 들어온 인원수만큼 칸이 채워져요 |

### 알아두면 좋은 규칙

> [!NOTE]
> - **설정은 방장만** 바꿀 수 있어요. 방장은 파티를 만든 사람이고, 방장이 나가면 가장 먼저 들어온 사람이 이어받습니다.
> - **예정 시간이 되면** 그 파티는 목록에서 자동으로 사라져요. 모두 나가도 파티가 없어집니다.
> - **시간은 7일 이내로만** 정할 수 있고, 만든 뒤에도 비울 수 없어요. 그래서 모든 파티는 늦어도 7일 뒤에 사라집니다.
> - **같은 인터넷(IP)에서는** 파티를 동시에 10개, 연결을 20개까지 열 수 있어요. 스크립트로 서비스를 막지 못하게 하는 한도예요.
> - **내 자리는 이 브라우저 기준**이에요. 창을 닫거나 새로고침해도 유지되지만, 다른 브라우저·시크릿 모드에서는 다른 사람으로 취급돼요.
> - 칼바람 파티를 라인이 있는 큐로 바꾸면, 라인을 고른 적 없는 참가자는 파티에서 빠집니다.

> [!WARNING]
> 파티는 서버 메모리에만 저장돼요. 서버가 다시 배포되거나 재시작되면 모든 파티가 초기화됩니다.

## 주요 기능

- **라인 저장형 모집** — 클릭 한 번으로 저장/해제, 연결이 끊겨도 자리가 유지돼요.
- **실시간 반영** — 같은 방(링크)에 있는 모두의 화면이 Socket.IO로 즉시 갱신됩니다.
- **라인업 보드 UI** — 파티마다 다섯 칸 라인 슬롯으로 빈 라인이 한눈에 보여요. 모바일 우선, 라이트/다크 모드, 키보드·스크린리더 지원.
- **안전장치** — 서버가 서명한 세션으로 신원 위조 방지, 접속 IP 단위 요청·연결·파티 수 제한, 허용된 출처만 연결,
  CSP·HSTS 보안 헤더 ([v0.5](docs/ARCHITECTURE.md#업데이트--v05-보안-강화) · [v0.7](docs/ARCHITECTURE.md#업데이트--v07-남용-방지)).

## 직접 실행하기

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # 전체 테스트 (단위 + 실시간 통합, 150개)
npm run test:cov   # 커버리지 (임계 80%, CI에서 강제)
npm run typecheck
```

브라우저에서 `http://localhost:3000/?room=우리방` 을 열면 됩니다.
운영 배포 때는 `.env.example`의 `SESSION_SECRET`(재배포 뒤에도 세션 유지), `ALLOWED_ORIGINS`(교차 출처 차단),
`CLIENT_IP_HEADER`(프록시 뒤에서 실제 접속 IP를 담은 헤더, Render는 `cf-connecting-ip`) 설정을 권장해요.

## 동작 방식

```mermaid
sequenceDiagram
    participant A as 친구 A 브라우저
    participant S as 서버 (Socket.IO)
    participant B as 친구 B 브라우저
    A->>S: join { roomId }
    S-->>A: session:token (서버가 서명한 신원)
    A->>S: party:join { partyId, nickname, positions }
    Note over S: 정원 · 라인 · 방장 권한 · IP별 요청 제한 검사
    S-->>A: room:state
    S-->>B: room:state (같은 방 전원에게)
```

| 브라우저 → 서버 | 서버 → 브라우저 |
|------|------|
| `join` 방 입장 | `session:token` 서명된 세션 토큰 (본인에게만) |
| `party:create` 파티 만들기 | `room:state` 방 전체 상태 (보는 사람마다 `mine`·`isOwner` 표시) |
| `party:join` 참가·라인 변경 | `party:error` 거절 사유 (`PARTY_FULL`, `NOT_OWNER`, `PARTY_LIMIT` 등) |
| `party:leave` 나가기 | |
| `party:settings` 큐·티어·시간 변경 (방장만) | |

## 구조

```
src/domain/   positions · tiers · queues · party · errors   (순수 함수, TDD 핵심)
src/server/   rooms(저장) · socket(게이트웨이) · session · origin · client-ip · rate-limit · http · index
public/       index.html · styles.css · app.js · fonts/      (번들러 없음)
test/         party · rooms · socket(통합) · session · origin · client-ip · rate-limit · http
docs/         DESIGN · ARCHITECTURE · GIT_FLOW · TDD · ROADMAP · DEPLOY · STACK · images/
```

## 문서

| 문서 | 내용 |
|------|------|
| [docs/DESIGN.md](docs/DESIGN.md) | 제품·UX, 포지션·티어·큐, 비주얼 방향 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 시스템 설계, 데이터 모델, 이벤트, 기술 선택 |
| [docs/GIT_FLOW.md](docs/GIT_FLOW.md) | 브랜치(dev/main)·커밋·머지, **저작자 표기 정책** |
| [docs/TDD.md](docs/TDD.md) | RED → GREEN → 리뷰 → 커밋 → 머지 |
| [docs/DEPLOY.md](docs/DEPLOY.md) | Render 배포 + **킵얼라이브** |
| [docs/ROADMAP.md](docs/ROADMAP.md) | 완료 항목 + 남은 과제 |
| [docs/STACK.md](docs/STACK.md) | 사용 언어·기술 스택 |
| [CHANGELOG.md](CHANGELOG.md) | 버전별 변경 사항 |

## 배포

실시간 연결(WebSocket)을 계속 유지해야 해서 서버리스인 Vercel은 맞지 않고, 항상 켜져 있는 **Render**(무료)에 배포합니다.
저장소의 `render.yaml` 블루프린트가 `main` 브랜치를 자동 배포하고, 무료 서버가 잠들지 않게 하는 킵얼라이브도
[docs/DEPLOY.md](docs/DEPLOY.md)에 정리돼 있어요.

## 기술 스택

Node.js 20+ · TypeScript · Express · **Socket.IO** · Vitest.
프론트엔드는 번들러 없이 서버가 주는 Socket.IO 클라이언트와 순수 HTML·CSS·JS로 만들었고,
제목 글꼴은 Black Han Sans 서브셋(2KB, SIL OFL 1.1)을 직접 호스팅합니다.

## 만든 사람

hong, SED
