// 手元で遊ぶための小さなサーバー： npm start （ポートを変えるなら PORT=9000 npm start）
// 同じ Wi-Fi のタブレットから開ける URL も表示する。
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT ?? 8000);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

const server = createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, 'http://localhost');
    let file = normalize(join(ROOT, decodeURIComponent(pathname)));
    const hidden = file.slice(ROOT.length).split(sep).some((part) => part.startsWith('.'));
    if (!file.startsWith(ROOT) || hidden) throw new Error('範囲外のファイル');
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    await stat(file);
    response.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    createReadStream(file).pipe(response);
  } catch {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('ありません');
  }
});

server.on('error', (error) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error(`ポート ${PORT} は使用中です。PORT=${PORT + 1} npm start のように番号を変えてください。`);
  process.exit(1);
});

server.listen(PORT, () => {
  const lan = Object.values(networkInterfaces()).flat()
    .filter((address) => address.family === 'IPv4' && !address.internal)
    .map((address) => `http://${address.address}:${PORT}/`);
  console.log(`このパソコンで開く:           http://localhost:${PORT}/`);
  for (const url of lan) console.log(`同じ Wi-Fi のタブレットで開く: ${url}`);
  console.log('終わるときは Ctrl+C');
});
