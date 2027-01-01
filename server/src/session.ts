const DAY = 24 * 60 * 60 * 1000;
const LIFE = 30 * DAY;

const encoder = new TextEncoder();

const keyOf = (secret: string) =>
  crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);

const toHex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

const fromHex = (hex: string) =>
  new Uint8Array((hex.match(/../g) ?? []).map((byte) => parseInt(byte, 16)));

// GitHub 사용자 번호와 만료 시각에 서명한 전용 토큰. 서버에는 아무것도 저장하지 않는다
export async function issue(secret: string, user: number, now = Date.now()) {
  const body = `${user}.${now + LIFE}`;
  return `${body}.${toHex(await crypto.subtle.sign('HMAC', await keyOf(secret), encoder.encode(body)))}`;
}

export async function verify(secret: string, token: string, now = Date.now()) {
  const match = /^((\d+)\.(\d+))\.([0-9a-f]{64})$/.exec(token);
  if (!match || Number(match[3]) < now) return null;
  const valid = await crypto.subtle.verify(
    'HMAC',
    await keyOf(secret),
    fromHex(match[4]),
    encoder.encode(match[1]),
  );
  return valid ? match[2] : null;
}
