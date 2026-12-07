# 버그 제보 기능 설정

GitHub Pages에는 공개 클라이언트 코드만 배포됩니다. 관리자 비밀번호를 GitHub, 로컬 저장소, 공개 RTDB 경로에 넣지 마세요.

1. Firebase Console → Authentication → Sign-in method에서 Email/Password를 활성화합니다. 기존 Anonymous는 유지합니다.
2. Authentication → Users → Add user에서 이메일 `bug-admin@qkffhfksxm.example.com`과 관리자용 비밀번호를 등록합니다. 비밀번호는 닉네임 입력창에서 입력할 값이며 `!`를 포함해야 합니다. 공개된 암호는 교체하세요.
3. 생성한 사용자 UID를 복사합니다. Realtime Database → Data에서 `bugReportAdmins/<UID>/name`에 문자열 `눈작은올챙이`를 저장합니다. 이 값은 콘솔에서만 수정합니다.
4. Realtime Database → Rules에 이 저장소의 `database.rules.json` 전체를 게시합니다. 기존 룸 및 소셜 규칙도 포함되어 있습니다. 현재 콘솔에 별도로 추가된 규칙이 있으면 보존하면서 합칩니다.
5. 일반 사용자로 제보가 저장되는지, 제보 열람이 거부되는지 확인합니다. 이후 닉네임 설정이나 최초 접속 닉네임에 관리자 암호를 넣어 인증합니다. 관리자 이름과 열람 버튼이 표시되는지 확인합니다.

제보는 `bugReports`, 관리자는 `bugReportAdmins`에 저장됩니다. 관리자는 별도 Firebase Auth 인스턴스를 사용하며 페이지를 새로고침하면 다시 인증해야 합니다. 기존 게임의 익명 인증은 변경하지 않습니다. 일반 사용자는 새 제보 작성만 가능하고 제보 읽기·수정·삭제 및 관리자 등록은 불가능합니다. 일반 게임 닉네임은 인증 권한의 근거가 아닙니다. 관리자 로그인은 계정과 관리자 UID 기록 모두 확인합니다.

운영 전 Firebase 규칙 테스트 및 실제 브라우저 테스트가 필요합니다.