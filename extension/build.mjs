// 저장 서버 주소는 확장에 박아 넣는다. 설정으로 바꿀 수 있으면 열어 본 프로젝트가 주소를 바꿔 GitHub 토큰을 빼갈 수 있다
import { build } from 'esbuild';

const url = process.env.MOVELOP_BACKUP_URL ?? '';
if (url && !/^https:\/\/|^http:\/\/127\.0\.0\.1:/.test(url)) throw new Error('주소는 https여야 합니다');
if (!url) console.warn('MOVELOP_BACKUP_URL이 비어 있어서 저장은 동작하지 않습니다');

await build({
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.js',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['vscode'],
  define: { BACKUP_URL: JSON.stringify(url) },
});
