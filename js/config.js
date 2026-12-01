// ─────────────────────────────────────────────────────────────
//  실시간 연결 설정
//  · 기본: 무료 공개 실시간 서버(EMQX 공개 MQTT)로 휴대폰·PC 어디서나 연결돼요. 가입 필요 없음.
//  · 더 안전하게 쓰려면 아래 firebaseConfig 에 Firebase 설정을 넣으세요 (README 참고). 넣으면 Firebase를 우선 사용해요.
//  · 주소 끝에 ?demo=1 을 붙이면 같은 브라우저 탭끼리만 연결되는 로컬 데모 모드가 돼요.
// ─────────────────────────────────────────────────────────────

// 관리자 로그인 (공개 서버 모드에서 사용)
// ※ 이 파일은 누구나 볼 수 있어요. 수업용 잠금 정도로만 생각하고, 다른 곳에서 쓰는 비밀번호는 넣지 마세요.
export const adminId = "buriman";
export const adminPin = "1234";

// 방 코드: 같은 방 코드를 쓰는 사람끼리만 연결돼요. 관리자 화면에서 새 코드를 만들 수 있어요.
export const defaultRoom = "class1";

// 공개 실시간 서버 주소
export const mqttBroker = "wss://broker.emqx.io:8084/mqtt";

export const firebaseConfig = null;

/* Firebase 예시 (Firebase 콘솔 → 프로젝트 설정 → 내 앱 → SDK 설정 및 구성 에서 복사)
export const firebaseConfig = {
  apiKey: "AIza...",
  authDomain: "my-blockbot.firebaseapp.com",
  databaseURL: "https://my-blockbot-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "my-blockbot",
  appId: "1:1234567890:web:abcdef",
};
*/
