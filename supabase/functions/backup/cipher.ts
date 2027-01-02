import { Buffer } from 'node:buffer';

// base64(1바이트 형식 번호 + 12바이트 nonce + 암호문과 tag). AES-256-GCM
// 열쇠는 함수의 비밀값 BACKUP_KEY에서 사용자마다 따로 만든다. 표에는 암호문만 있다
const FORMAT = 1;
const NONCE = 12;

const encoder = new TextEncoder();

async function keyOf(secret: string, user: number) {
  const main = await crypto.subtle.importKey('raw', Buffer.from(secret, 'hex'), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: encoder.encode(`movelop-backup:${user}`) },
    main,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

// 다른 레포나 종류의 암호문으로 바꿔치기하면 풀리지 않는다
const algorithm = (iv: Uint8Array<ArrayBuffer>, place: string) => ({
  name: 'AES-GCM',
  iv,
  additionalData: encoder.encode(place),
});

export async function seal(secret: string, user: number, place: string, data: string) {
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE));
  const body = await crypto.subtle.encrypt(algorithm(nonce, place), await keyOf(secret, user), Buffer.from(data, 'base64'));
  return Buffer.concat([Buffer.from([FORMAT]), nonce, Buffer.from(body)]).toString('base64');
}

export async function open(secret: string, user: number, place: string, data: string) {
  const bytes = Buffer.from(data, 'base64');
  if (bytes[0] !== FORMAT) throw new Error('format');
  const nonce = new Uint8Array(bytes.subarray(1, 1 + NONCE));
  const body = await crypto.subtle.decrypt(
    algorithm(nonce, place),
    await keyOf(secret, user),
    new Uint8Array(bytes.subarray(1 + NONCE)),
  );
  return Buffer.from(body).toString('base64');
}
