// 같은 와이파이의 폰으로 시험할 때 쓴다. wrangler dev를 와이파이에 바로 열면 관리 주소까지 열려서,
// 서버는 이 컴퓨터 안에 두고 앱이 쓰는 두 주소만 넘겨준다
import { createServer, request } from 'node:http';

createServer((from, to) => {
  if (from.method !== 'POST' || !['/session', '/edit'].includes(from.url)) return to.writeHead(404).end();
  const { authorization, 'content-type': type = 'application/json' } = from.headers;
  const headers = { 'content-type': type, ...(authorization && { authorization }) };
  const pass = request({ host: '127.0.0.1', port: 8787, path: from.url, method: 'POST', headers }, (answer) => {
    to.writeHead(answer.statusCode, { 'content-type': 'application/json' });
    answer.pipe(to);
  });
  pass.on('error', () => (to.headersSent ? to.destroy() : to.writeHead(502).end('{"error":"failed"}')));
  to.on('close', () => pass.destroy());
  from.pipe(pass);
}).listen(8788, '0.0.0.0', () => console.log('폰 연결: 8788'));
