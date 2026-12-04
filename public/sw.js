/* PM Cerimonial: cache da interface pública da recepção; nunca cacheia APIs. */
const CACHE = 'pm-recepcao-shell-v1';
const ROOT = new URL('/', self.location.origin).href;
const isStatic = u => u.origin === self.location.origin && u.pathname.startsWith('/_next/static/');
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

async function preparar(urls) {
  const cache = await caches.open(CACHE);
  const response = await fetch(ROOT, {cache:'no-store', credentials:'omit', redirect:'error', headers:{Accept:'text/html'}});
  if (!response.ok || !(response.headers.get('content-type') || '').includes('text/html')) throw Error('Interface indisponível');
  const html = await response.clone().text();
  const assets = new Set();
  function incluir(value) {
    try { const u = new URL(value.replace(/&amp;/g,'&'), ROOT); if (isStatic(u)) assets.add(u.href); } catch (_) {}
  }
  for (const m of html.matchAll(/(?:src|href)=["']([^"']+)["']/g)) incluir(m[1]);
  for (const u of (Array.isArray(urls) ? urls : [])) if (typeof u==='string') incluir(u);
  if (![...assets].some(u=>new URL(u).pathname.endsWith('.js'))) throw Error('Arquivos da interface não encontrados');
  await Promise.all([...assets].map(async url => {
    if (await cache.match(url)) return;
    const r = await fetch(url, {credentials:'omit',redirect:'error'});
    if (!r.ok) throw Error('Arquivo indisponível');
    await cache.put(url,r);
  }));
  await cache.put(ROOT,response);
}
self.addEventListener('message', event => {
  if(event.data?.type!=='PM_PREPARE' || !event.ports[0]) return;
  const port=event.ports[0];
  event.waitUntil(preparar(event.data.urls).then(()=>port.postMessage({ok:true}),()=>port.postMessage({ok:false})));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if(request.method!=='GET') return;
  const u = new URL(request.url);
  if(u.origin!==self.location.origin) return;
  if(request.mode==='navigate' && u.pathname==='/' && !u.search) {
    event.respondWith((async()=>{
      try {return await fetch(request);} catch (_) {
        const cached=await (await caches.open(CACHE)).match(ROOT);
        return cached || new Response('Abra o PM Cerimonial com internet antes de usar o modo offline.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
      }
    })());
  } else if(isStatic(u)) {
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE);
      const cached=await cache.match(request);
      if(cached) return cached;
      const response=await fetch(request);
      if(response.ok && response.type==='basic') {try {await cache.put(request,response.clone());} catch (_) {}}
      return response;
    })());
  }
});
