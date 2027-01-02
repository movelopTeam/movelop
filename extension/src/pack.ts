import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

const MAX_TEXT = 200_000_000; // 풀었을 때 지나치게 커지는 것은 받지 않는다

export const hashOf = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export const pack = (value: unknown) => gzipSync(JSON.stringify(value));

export const unpack = (data: string): unknown =>
  JSON.parse(gunzipSync(Buffer.from(data, 'base64'), { maxOutputLength: MAX_TEXT }).toString('utf8'));
