// 一度開いておけば、電波のない場所でも遊べるようにするサービスワーカー。
// つながっているときは必ず新しいファイルを取りに行き、だめなら保存済みのものを使う。
// 保存するファイルは index.html と CSS に書いてあるものをそのまま拾うので、ゲームを足しても直さなくてよい。
const CACHE = 'chabudai-games';
const PATIENCE = 4000; // 電波が弱いとき、これだけ待っても来なければ保存済みを使う（ミリ秒）

const pick = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1]);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const page = await fetch('./', { cache: 'no-cache' });
    const html = await page.clone().text();
    const files = pick(html, /(?:src|href)="([^":]+)"/g);
    await cache.put('./', page);
    const addAll = (paths) => cache.addAll(paths.map((path) => new Request(path, { cache: 'no-cache' })));
    await addAll(files);
    for (const sheet of files.filter((file) => file.endsWith('.css'))) {
      const css = await (await cache.match(sheet)).text();
      const base = new URL(sheet, self.location);
      await addAll(pick(css, /url\("([^"]+)"\)/g).map((path) => new URL(path, base).href));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(networkFirst(request));
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request, { ignoreSearch: true });
  // no-cache＝ブラウザ内の古い写しで済ませず、変わっていないかを必ず確かめる（更新の途中で新旧が混ざらないように）
  const fresh = fetch(request, { cache: 'no-cache' }).then((response) => {
    if (response.ok) cache.put(request, response.clone());
    return response;
  });
  if (!saved) return fresh;
  const late = new Promise((resolve) => { setTimeout(() => resolve(saved), PATIENCE); });
  return Promise.race([fresh.catch(() => saved), late]);
}
