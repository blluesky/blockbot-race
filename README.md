# 블록봇 보석 레이스

블록 코딩으로 로봇을 움직여 보석을 모으는 실시간 멀티플레이 게임이에요. 30명 정도가 동시에 함께 할 수 있어요.

| 페이지 | 주소 | 하는 일 |
|---|---|---|
| 홈페이지 | `https://<아이디>.github.io/<저장소>/` | 게임 소개, 움직이는 데모, 참가·관리자 입구 |
| 참가 화면 | `https://<아이디>.github.io/<저장소>/play.html` | 학생·참가자가 이름을 넣고 들어와 코딩 |
| 관리자 화면 | `https://<아이디>.github.io/<저장소>/admin.html` | 시작·멈춤·종료, 새 맵, 초기화, 공지, 코드 화면에 띄우기, 내보내기 |

## 지금 바로 쓰기 (설정 필요 없음)

기본으로 **무료 공개 실시간 서버(EMQX 공개 MQTT)** 에 연결돼서, 휴대폰·태블릿·PC 어디서 들어와도 관리자 화면에 실시간으로 보여요.

- 관리자 로그인: `js/config.js`의 `adminId` / `adminPin` (지금: buriman / 1234). 이 파일은 공개돼 있으니 수업용 잠금 정도로만 쓰세요.
- 방 코드: 같은 방 코드끼리만 연결돼요. 관리자 화면 **참가 링크** 칸에서 새 방 코드를 만들고, 거기 나온 링크(`play.html?room=…`)를 학생들에게 나눠 주세요. 코드 없이 들어오면 `class1` 방이에요.
- 공개 서버라 방 코드를 아는 사람은 이론상 데이터(이름·점수·코드)를 보거나 바꿀 수 있어요. 더 안전하게 하려면 아래 2번의 Firebase를 설정하세요 (설정하면 Firebase를 우선 사용).

## 0. 로컬 데모 모드 (`?demo=1`)

주소 끝에 `?demo=1`을 붙이면 **로컬 데모 모드**로 동작해요. 같은 컴퓨터, 같은 브라우저에서 `admin.html` 탭 하나와 `play.html` 탭 여러 개를 열면 서로 연결돼요. 데모 모드의 관리자 로그인은 아무 값이나 넣으면 돼요.

> 파일을 더블클릭해서 열면(`file://`) 모듈이 막혀서 안 열려요. GitHub Pages에 올리거나, 폴더에서 `python -m http.server`를 실행한 뒤 `http://localhost:8000` 으로 여세요.

## 1. GitHub Pages에 올리기 (git 설치 없이)

1. github.com 로그인 → 오른쪽 위 **+** → **New repository** → 이름 예: `blockbot-race` → **Public** → Create.
2. 저장소 화면에서 **uploading an existing file** 클릭 → 이 폴더 안의 파일과 폴더(`index.html`, `admin.html`, `css`, `js`, `README.md`, `database.rules.json`)를 전부 끌어다 놓기 → **Commit changes**.
3. 저장소 **Settings → Pages** → Source: **Deploy from a branch** → Branch: `main`, 폴더 `/ (root)` → Save.
4. 1~2분 뒤 `https://<아이디>.github.io/blockbot-race/` 로 접속돼요.

## 2. 30명 실시간 연결: Firebase 설정 (무료)

GitHub Pages는 파일만 보여 주는 곳이라, 실시간으로 주고받는 부분은 Firebase Realtime Database가 맡아요. 무료(Spark) 요금제로 **동시 접속 100명**까지 되니 30명은 충분해요.

1. https://console.firebase.google.com → **프로젝트 추가** (Google 애널리틱스는 꺼도 돼요).
2. **빌드 → Realtime Database → 데이터베이스 만들기** → 위치는 `asia-southeast1 (싱가포르)` 추천 → **잠금 모드로 시작**.
3. 같은 화면의 **규칙** 탭 → 이 폴더의 `database.rules.json` 내용을 통째로 붙여넣고 **게시**.
4. **빌드 → Authentication → 시작하기 → 로그인 방법**에서
   - **익명** 사용 설정 (참가자용)
   - **이메일/비밀번호** 사용 설정 (관리자용)
5. Authentication → **사용자** 탭 → **사용자 추가** → 관리자 이메일·비밀번호 만들기 → 만들어진 사용자의 **사용자 UID** 복사.
6. Realtime Database → **데이터** 탭 → 루트의 **+** → 키 `admins` 를 만들고, 그 아래에 키 = 복사한 UID, 값 = `true` (불리언).
7. **프로젝트 설정(톱니바퀴) → 일반 → 내 앱 → 웹 앱(</>) 추가** → 나오는 `firebaseConfig` 값을 `js/config.js`의 `export const firebaseConfig = null;` 자리에 붙여넣기.
   `databaseURL`이 꼭 들어 있어야 해요 (없으면 Realtime Database 화면 위쪽의 주소를 복사해 넣으세요).
8. 바뀐 `js/config.js`를 GitHub 저장소에 다시 올리기 (저장소에서 `js/config.js` 열기 → 연필 아이콘 → 붙여넣기 → Commit).

> `firebaseConfig`의 apiKey는 공개돼도 괜찮은 값이에요. 실제 보호는 3번의 보안 규칙(관리자만 게임 조작, 참가자는 자기 기록만 수정)이 해요.

## 3. 수업에서 쓰는 순서

1. 관리자 화면에서 로그인 → **참가 링크 복사** → 학생들에게 공유 (QR 코드로 만들어 띄워도 좋아요).
2. 학생들이 이름을 넣고 들어오면 **대기 중** 상태예요. 이때도 코드는 미리 짤 수 있어요.
3. 제한 시간을 고르고 **▶ 시작** → 3초 카운트다운 뒤 모두 실행 가능.
4. 진행 중에
   - **⏸ 모두 멈춤**: 실행·편집을 잠그고 타이머도 멈춰요. 설명할 때 쓰세요.
   - **📺 모두에게 보여주기**: 그 학생 코드가 모든 화면 위쪽에 뜨고, 실행하면 지금 돌아가는 블록이 실시간으로 표시돼요.
   - **공지**: 모든 화면에 문구를 띄워요.
   - **규칙**: 최대 블록 수, 점프·반복 블록 허용 여부를 바로 바꿀 수 있어요.
5. **■ 게임 종료** → 순위 확인 → **🎲 새 맵**으로 다음 판.
6. 수업이 끝나면 **🗑 전체 초기화** (두 번 눌러야 실행돼요).

## 점수 규칙

보석 1개 100점 · 6개 전부 모으면 +300 · 블록 1개마다 −10 (반복 `}` 블록은 세지 않음).
같은 판 안에서 가장 높은 점수가 그 사람의 기록이에요.

## 파일 구성

```
index.html            홈페이지 (소개 + 데모)
play.html             참가 화면
js/home.js            홈페이지 데모 로봇
admin.html            관리자 화면
css/style.css         공통 디자인
js/config.js          Firebase 설정 (여기만 고치면 돼요)
js/backend.js         Firebase / 로컬 데모 연결
js/game.js            맵 생성, 블록 실행, 보드 그리기
js/player.js          참가 화면 동작
js/admin.js           관리자 화면 동작
database.rules.json   Firebase 보안 규칙
```

## 사용량 참고

참가자가 한 칸 움직일 때마다 작은 업데이트(수백 바이트)가 모두에게 전달돼요. 30명이 1시간 수업을 해도 무료 한도(월 10GB 다운로드) 안에 들어가는 수준이에요.
