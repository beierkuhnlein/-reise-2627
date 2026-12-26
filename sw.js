/* Service Worker: hält die ganze App offline vor. Dokumente haben Inhalts-Hash im Namen und werden aus alten Caches übernommen. */
const CACHE = 'indien-e3ae11723c';
const CORE = ["./", "index.html", "app.js", "style.css", "cfg.js", "manifest.webmanifest", "icon-180.png", "icon-512.png", "data.enc"];
const DOCS = ["docs/000ddff83b64485a753a.enc", "docs/03eafac5a1d5dfb95e2c.enc", "docs/104f25401f4f63f8d3d2.enc", "docs/1259f3cce1c582899e81.enc", "docs/130e9fc1b5023f8a26db.enc", "docs/13a3dad4c163a3569ed8.enc", "docs/16ea01e48ac5ff03f28a.enc", "docs/19224fa74c8479d2baba.enc", "docs/19b662835d6b1a0d009b.enc", "docs/1bdd595b00a47b64ced1.enc", "docs/1e83d0d250d350bc9189.enc", "docs/2066e230d20675cb89f1.enc", "docs/232b9ea704f6659a04f9.enc", "docs/266e764a05edefbba108.enc", "docs/28f7d089e3374d001448.enc", "docs/29a532b0217bcb64c544.enc", "docs/2c4e0a60c635b314f0b0.enc", "docs/300eee5f9e7799deeb6b.enc", "docs/3126c57853c6c3a9f90e.enc", "docs/331982685d5b63c9ce92.enc", "docs/33ec0199d406d1e56164.enc", "docs/378b519cdd160757867f.enc", "docs/39ae58ffcef0894e2573.enc", "docs/3bec8d24bb2a6728870b.enc", "docs/3ce15402e3d0969153d6.enc", "docs/48688e3273e78e7f1093.enc", "docs/51ec1f2dfc1b61677be3.enc", "docs/535b7c63f03fc977b756.enc", "docs/559cdd7a8c9dae7d0787.enc", "docs/6080ae88985f868dd15b.enc", "docs/6092fc6814f3d948b649.enc", "docs/60b6a24975d42c87e412.enc", "docs/617576c6ea2707af159f.enc", "docs/65625455daf0cb88a686.enc", "docs/6575b7c349436df42b0d.enc", "docs/66aa715fbdb2985a2ff0.enc", "docs/6959fcfabdf3417dcfe3.enc", "docs/6abd3ec870b60768f737.enc", "docs/6cbbd012ee815df3f062.enc", "docs/6ea69da6169220a17e00.enc", "docs/70b98d726334156cecfc.enc", "docs/7368a033afd1af753a39.enc", "docs/7412d95e464e8df2cbcc.enc", "docs/7536014e9ea3b61e4b96.enc", "docs/762434beafe43607b195.enc", "docs/7981ca1494899a4fb4b3.enc", "docs/7b3dc454dd35aeaa8b86.enc", "docs/7b4d912851f8f558390f.enc", "docs/7c2a840677393c00fb3d.enc", "docs/7ddec6894814aa3d7d36.enc", "docs/8068c4485507fc1876c1.enc", "docs/82b6d8ad39438e6dee4c.enc", "docs/82cd9bfd17de0d878c7e.enc", "docs/8847df2db3cf27c3a020.enc", "docs/886bf0847e87a3f5b277.enc", "docs/88bdbd34bb2c9957b5bc.enc", "docs/91ec05a77f80b943ef88.enc", "docs/96cd12aefb82c0cb6c81.enc", "docs/98077aefd3bdeaf34a79.enc", "docs/99b46006668b7acf2f0a.enc", "docs/9bdb7ffd0eebd2b3b31a.enc", "docs/a0b8ac70eb71c304bf29.enc", "docs/a0fcfd5ac142f5f3b460.enc", "docs/afe090ab78767f6fa134.enc", "docs/b0e4dcff301b8c83b911.enc", "docs/b12ff63df5d7195ad2bc.enc", "docs/b36b8f6049e4af1358ca.enc", "docs/b8fd99438577415dc57b.enc", "docs/b90b4f552a9793f9b36a.enc", "docs/b94be6c66d51add07b8d.enc", "docs/ba050397001844f1f5d1.enc", "docs/bfe546c8ae83c2776179.enc", "docs/c3bb380a966577acf9d5.enc", "docs/c3efff994e31fc1257df.enc", "docs/c642d8d7ce8c18b40354.enc", "docs/c6f61cec9aba63f2d504.enc", "docs/cd1e414c11fcc3743b04.enc", "docs/ce15eaaf72c07fe5fe90.enc", "docs/d4316fe672064247283c.enc", "docs/d90191cf67e1afd8f05c.enc", "docs/da9b66f714a4d11ac4d9.enc", "docs/dadf40a1ad30a9bcc5d3.enc", "docs/e11ba65f5272560d4b2b.enc", "docs/e67f7d0fbc616113b2fa.enc", "docs/e753a8e5030b74bfbaf2.enc", "docs/e76e0f1bbebb066d80f9.enc", "docs/e79366531158d1dec62c.enc", "docs/e830e719a4d15c3f7b6a.enc", "docs/e85ad066b30dc299ce8f.enc", "docs/e8cc32b1618d32d8c6fd.enc", "docs/ea82b05a08e596cb033b.enc", "docs/ed069d6d7c27af8d0d0a.enc", "docs/ed2fd56c3be6a2d3f9ea.enc", "docs/ee988158c1a5c268cc1f.enc", "docs/ef95b73176261b0e30b0.enc", "docs/f5734b7695ae2f9c1e5a.enc", "docs/f5f2b887e6d40d0007d3.enc"];
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const todo = [];
    for (const f of CORE) todo.push([f, true]);
    for (const f of DOCS) todo.push([f, false]);
    let i = 0;
    async function worker() {
      while (i < todo.length) {
        const [f, fresh] = todo[i++];
        let r = fresh ? null : await caches.match(f);
        if (!r) { r = await fetch(f, { cache: 'reload' }); if (!r.ok) throw new Error(f + ' ' + r.status); }
        await c.put(f, r);
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()]);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE && k.startsWith('indien-')) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    let path = u.pathname.replace(/^\//, '');
    if (path === '' || path.endsWith('/')) path = './';
    if (path === 'data.enc') {                       // Reisedaten: erst Netz (max. 6 s), sonst gespeicherter Stand
      try {
        const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
        const r = await fetch(e.request, { cache: 'no-store', signal: ctl.signal }); clearTimeout(t);
        if (r.ok) { await c.put('data.enc', r.clone()); return r; }
      } catch (err) { }
      return (await c.match('data.enc')) || new Response('offline', { status: 503 });
    }
    const hit = await c.match(path) || await c.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(e.request); }
    catch (err) { return (await c.match('./')) || new Response('offline', { status: 503 }); }
  })());
});
