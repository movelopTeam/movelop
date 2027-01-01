// GitHub OAuth 앱의 Client ID. 공개돼도 되는 값이고, Client Secret은 절대 넣지 않는다
export const GITHUB_CLIENT_ID = 'Ov23ligiYjhvoUgYl2wS';

// 무료 AI 중계 서버(server/) 주소. 비어 있으면 앱에서 무료 AI를 숨긴다
export const RELAY_URL = process.env.EXPO_PUBLIC_RELAY_URL ?? '';
