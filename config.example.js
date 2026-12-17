/*
 * config.example.js — AI 연결 설정의 예시 파일입니다.
 *
 * 사용법: 이 파일을 같은 폴더에 config.js라는 이름으로 복사해서 값을 고치세요.
 *   (config.js는 .gitignore에 들어 있어 GitHub에 올라가지 않습니다. 이 예시 파일만 올라갑니다.)
 *   config.js가 없으면 앱은 '연결 안 함'으로 동작하고 규칙 추천만 보여 줍니다.
 *
 * 여기에도 API 키는 적지 않습니다. 예시 파일은 GitHub에 그대로 올라갑니다.
 */
window.AI_CONFIG = {
  // 'off'   = 연결 안 함(규칙 추천만 보여 줌)
  // 'proxy' = endpoint의 중계 서버로 요청을 보내 AI 추천을 받음
  mode: 'off',

  // mode가 'proxy'일 때 요청을 보낼 중계 서버 주소. 예: 'https://example.com/api/recommend'
  endpoint: '',

  // 이 시간(밀리초) 안에 답이 없으면 포기하고 규칙 추천을 보여 줍니다.
  timeoutMs: 15000,

  // 요청·답 형식의 버전. 형식을 바꾸면 올리고, 중계 서버와 맞춰야 합니다.
  formatVersion: 1,

  // 고정 지시 파일. 중계 서버가 읽는 파일이며 브라우저는 읽지 않습니다. (참고용 표시)
  systemPromptFile: 'prompts/system-prompt.md'
};
