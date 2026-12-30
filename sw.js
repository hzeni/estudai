// Service worker do EstudAI: guarda o app no aparelho para abrir sem internet.
// Os dados (Supabase) não passam por aqui: quem cuida deles offline é o storage.js.
const VERSION = "estudai-20261230e";
const SHELL = [
  "./",
  "./index.html",
  "./boot.js?v=20261230e",
  "./app.js?v=20261230e",
  "./storage.js?v=20261230e",
  "./lightbox.js?v=20261230e",
  "./imagens.js?v=20261230e",
  "./editor.js?v=20261230e",
  "./leiseca.js?v=20261230e",
  "./config.js",
  "./vendor/supabase.js",
  "./manifest.webmanifest",
  "./icon-180.png?v=2",
  "./icon-192.png?v=2",
  "./icon-512.png?v=2",
];
const FONTS = "estudai-fontes";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((c) => Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: "reload" })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("estudai-") && k !== VERSION && k !== FONTS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function timeout(ms) {
  return new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms));
}

// Rede primeiro (para receber atualizações); sem rede, usa o que está guardado.
async function networkFirst(req, fallbackUrl) {
  const cache = await caches.open(VERSION);
  // "no-cache": sempre confere com o servidor (o GitHub Pages guarda a página por até 10 min)
  const net = fetch(req, { cache: "no-cache" }).then((res) => {
    if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
    return res;
  });
  try {
    return await Promise.race([net, timeout(6000)]);
  } catch {
    const hit = (await cache.match(req)) || (await cache.match(req, { ignoreSearch: true })) ||
      (fallbackUrl && (await cache.match(fallbackUrl)));
    if (hit) return hit;
    return net; // nada guardado: espera a rede mesmo
  }
}

// Fontes do Google: guardadas na primeira vez e reaproveitadas.
async function cacheFirst(req) {
  const cache = await caches.open(FONTS);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone()).catch(() => {});
    return res;
  } catch {
    return new Response("", { status: 504 });
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) event.respondWith(cacheFirst(req));
    return; // Supabase e demais serviços: direto pela rede
  }
  if (req.mode === "navigate") {
    event.respondWith(networkFirst(req, "./index.html"));
    return;
  }
  event.respondWith(networkFirst(req));
});
