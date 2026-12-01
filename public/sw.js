// Кэш игры на устройстве игрока. Файл собирает tools/build.js: VERSION и FILES подставляются при сборке,
// готовый лежит в public/sw.js. Версия меняется с любым изменением файлов игры.
//
// Зачем: 1) игра открывается сразу, даже пока сервер просыпается, и в одиночку идёт без сети;
// 2) при запуске браузер не переспрашивает сервер по каждой модели; 3) после обновления игры
// заново качается только то, что изменилось (сверка по отпечатку содержимого).
const VERSION = "45c66d9183";
const FILES = {"/app.js":"919c31259645","/audio/loop-blizzard.webm":"558b106820db","/audio/loop-crickets.webm":"b89f387722e2","/audio/loop-fire.webm":"98a7452037d5","/audio/loop-forest_day.webm":"5a93367a3f95","/audio/loop-forest_evening.webm":"6e274ac09243","/audio/loop-forest_morning.webm":"b14f2414cbe6","/audio/loop-forest_winter.webm":"d4bf82121892","/audio/loop-lake.webm":"cbc73d160214","/audio/loop-rain.webm":"f36c236bf485","/audio/loop-river.webm":"04e8c466d29b","/audio/loop-spring.webm":"07e0d64460c7","/audio/loop-waterfall.webm":"a1b6789c7315","/audio/loop-wind.webm":"13367fb21bf0","/audio/music-legend.webm":"7c1b8f9e04a1","/audio/music-title1.webm":"167549bc21d0","/audio/music-title2.webm":"b3d7a896a0a8","/audio/music-trophy.webm":"df1abeb0403f","/audio/music.json":"b554a42ddbca","/audio/sfx-fauna.webm":"9f2369eba4ac","/audio/sfx-hunt.webm":"1ce79614efda","/audio/sfx.webm":"f38f60b2f732","/audio/sounds.json":"ffc95478cd08","/audio/splash.webm":"c533a5c17d9e","/favicon.svg":"b220dabd846b","/fonts/onest-cyrillic-400-normal.woff2":"0a47f6c9b74b","/fonts/onest-cyrillic-500-normal.woff2":"1f796be0da06","/fonts/onest-cyrillic-700-normal.woff2":"e557c04233d0","/fonts/onest-latin-400-normal.woff2":"c250e11bff9c","/fonts/onest-latin-500-normal.woff2":"653ecd75f58a","/fonts/onest-latin-700-normal.woff2":"de50096def26","/fonts/oswald-cyrillic-500-normal.woff2":"659a071faab3","/fonts/oswald-cyrillic-600-normal.woff2":"39207fa22108","/fonts/oswald-cyrillic-700-normal.woff2":"57606f7dce00","/fonts/oswald-latin-500-normal.woff2":"3ed849aed555","/fonts/oswald-latin-600-normal.woff2":"6155c38f9c34","/fonts/oswald-latin-700-normal.woff2":"f691ee17ef07","/icon-192.png":"e3870a77753d","/icon-512.png":"103a60659ced","/img/loc-ridge.jpg":"7b1aa1308b98","/img/loc-taiga.jpg":"38fc406bb0a6","/index.html":"8012289c2faa","/manifest.webmanifest":"fab49ae5a9a6","/models/env-campfire.glb":"3dbf8fff9177","/models/env-cliff1.glb":"f23174c7e707","/models/env-cliff1.lod.glb":"3f601ab3f848","/models/env-cliff2.glb":"39a0122008db","/models/env-cliff2.lod.glb":"0baad4a6fe9d","/models/env-fallcliff-lake.glb":"cfb3df61107e","/models/env-fallcliff-lake.lod.glb":"f5999e33ff53","/models/env-fern.glb":"ff7222147b03","/models/env-fern.lod.glb":"f1fb708795e6","/models/env-flowerbush.glb":"c7bcee91a38c","/models/env-flowerbush.lod.glb":"bf0b91785aae","/models/env-granite.glb":"c8247bd56e6f","/models/env-granite.lod.glb":"0e99f3e1a911","/models/env-grass.glb":"7604091ae474","/models/env-grass.lod.glb":"a5e52424982c","/models/env-pebbles.glb":"acce51025f4c","/models/env-pebbles.lod.glb":"84d178eb8e0c","/models/env-reeds.glb":"a11d535f8395","/models/env-reeds.lod.glb":"19cbdc801ccb","/models/env-rock1.glb":"dcbdbb2c000b","/models/env-rock1.lod.glb":"0fd8a60415e1","/models/env-seastack.glb":"23e070b721fc","/models/env-seastack.lod.glb":"f49d1ecf8a95","/models/env-shore.glb":"8fc5634a2608","/models/env-shore.lod.glb":"df27b859631d","/models/env-signpost.glb":"d69196cbf23e","/models/fauna/bear.glb":"152a72911c41","/models/fauna/bear.lite.glb":"eb810d477beb","/models/fauna/boar.glb":"698a5f9cc7d3","/models/fauna/boar.lite.glb":"00f987b8c121","/models/fauna/fauna.json":"14d6dd4a8a96","/models/fauna/fox.glb":"b2cfe7ad3f78","/models/fauna/fox.lite.glb":"10e8b084c68e","/models/fauna/grouse.glb":"9719708cbbee","/models/fauna/grouse.lite.glb":"bfc97e0816a7","/models/fauna/hare.glb":"5310c97c6461","/models/fauna/hare.lite.glb":"4e3e624da7b8","/models/fauna/hind.glb":"b08b2e94169e","/models/fauna/hind.lite.glb":"1eaa36e7ec25","/models/fauna/lynx.glb":"dc1a1233e419","/models/fauna/lynx.lite.glb":"d8dc05638b49","/models/fauna/maral.glb":"a805f3061fa1","/models/fauna/maral.lite.glb":"a343623d90f9","/models/fauna/moose.glb":"d2987c3e4f99","/models/fauna/moose.lite.glb":"67d2fc267f8f","/models/fauna/roe.glb":"232e3f2f278e","/models/fauna/roe.lite.glb":"71b019651f3f","/models/fauna/wolf.glb":"43a00f319fd7","/models/fauna/wolf.lite.glb":"9ea2d0e7c649","/models/hero-archie.glb":"4fb6f8f01aaa","/models/hero-archie.lite.glb":"e3f9ef08f79d","/models/hero-bjorn.glb":"0199d28c3414","/models/hero-bjorn.lite.glb":"a6bbe55ddb31","/models/hero-black.glb":"41de01367db5","/models/hero-black.lite.glb":"522a3e230f82","/models/hero-finn.glb":"1f39f69e65fd","/models/hero-finn.lite.glb":"ee509a3f88df","/models/hero-gosha.glb":"1233a166edd8","/models/hero-gosha.lite.glb":"02874a999215","/models/hero-kai.glb":"8cbbe1924669","/models/hero-kai.lite.glb":"b1838495006e","/models/hero-nori.glb":"1c6f129de465","/models/hero-nori.lite.glb":"37d1f77c4a25","/models/hero-pip.glb":"d6dc1a4cbe50","/models/hero-pip.lite.glb":"a122456f1177","/models/hero-yellow.glb":"b7ad74b12f95","/models/hero-yellow.lite.glb":"c021d7e391d3","/models/icons/hero-archie.webp":"287a6daf9bbc","/models/icons/hero-bjorn.webp":"3b6b71733788","/models/icons/hero-black.webp":"50dcff6fa574","/models/icons/hero-finn.webp":"c54cc9b4fd3a","/models/icons/hero-gosha.webp":"896844ed0489","/models/icons/hero-kai.webp":"bc29dc5d3988","/models/icons/hero-nori.webp":"50a35d9dbc48","/models/icons/hero-pip.webp":"c3371298d296","/models/icons/hero-yellow.webp":"c5d90c2d7b1f","/models/kit/base.glb":"5b8e3803949a","/models/kit/ridge.glb":"7ab5bad9ae81","/models/kit/taiga.glb":"d51a1ad33b73","/models/manifest.json":"d01b528e6557","/models/mocap.json":"795bc8ed57fa","/models/npc-vendor.glb":"c14c7262f385","/models/npc-vendor.lite.glb":"5e24e0337391","/style.css":"e0a81cc43ff5","/tex/dirt.webp":"cccbd7872ca1","/tex/grass.webp":"c1f18978e75a","/tex/rock.webp":"fcac482bd9dc","/tex/sand.webp":"1b61bc20773c","/tex/wood.webp":"bf9b21fa4577"}; // путь → отпечаток содержимого
const CACHE = 'ohota-' + VERSION;
const META = '/__files.json';
// без этого игра не запустится
const CORE = ['/index.html', '/app.js', '/style.css', '/favicon.svg', '/manifest.webmanifest', '/models/manifest.json'].filter((f) => FILES[f]);

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // что не изменилось с прошлой версии — берём из её кэша, а не качаем заново
      for (const k of await caches.keys()) {
        if (!k.startsWith('ohota-') || k === CACHE) continue;
        const old = await caches.open(k);
        const meta = await old.match(META).then((r) => (r ? r.json() : null)).catch(() => null);
        if (!meta) continue;
        for (const f of Object.keys(FILES)) {
          if (meta[f] !== FILES[f] || (await cache.match(f))) continue;
          const hit = await old.match(f);
          if (hit) await cache.put(f, hit);
        }
      }
      await cache.put(META, new Response(JSON.stringify(FILES), { headers: { 'content-type': 'application/json' } }));
      for (const f of CORE) {
        if (await cache.match(f)) continue;
        const r = await fetch(f, { cache: 'reload' });
        if (!r.ok) throw new Error('не скачалось: ' + f);
        await cache.put(f, r);
      }
      await self.skipWaiting();
    })()
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith('ohota-') && k !== CACHE) await caches.delete(k);
      await self.clients.claim();
    })()
  );
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  let path = url.pathname;
  if (path === '/health' || path === '/records' || path.startsWith('/api/')) return; // ответы сервера: их не подменяем страницей игры, даже если адрес открыли в строке браузера
  if (path === '/' || (req.mode === 'navigate' && !/\.[a-z0-9]+$/i.test(path))) path = '/index.html';
  if (!FILES[path]) return; // /health и всё, чего нет в сборке, идёт на сервер как обычно
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(path);
      if (hit) return hit;
      const r = await fetch(path, { cache: 'no-cache' });
      if (r.ok) cache.put(path, r.clone());
      return r;
    })()
  );
});
// страница просит докачать остальное: тогда игра целиком лежит на устройстве
self.addEventListener('message', (e) => {
  if (e.data && e.data.t === 'fill') e.waitUntil(fill(e.data.skip, e.source));
});
async function fill(skip, client) {
  const cache = await caches.open(CACHE);
  const re = skip ? new RegExp(skip) : null;
  const all = Object.keys(FILES).filter((f) => !(re && re.test(f)));
  let done = 0, got = 0;
  for (const f of all) {
    if (await cache.match(f)) got++;
    else
      try {
        const r = await fetch(f, { cache: 'no-cache' });
        if (r.ok) {
          await cache.put(f, r);
          got++;
        }
      } catch (err) {
        /* нет сети — докачается в другой раз */
      }
    done++;
    if (client && (done % 8 === 0 || done === all.length)) client.postMessage({ t: 'fill', done, got, total: all.length, version: VERSION });
  }
}
