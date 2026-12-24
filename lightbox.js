// Visualizador de imagens das anotações: toque na imagem abre em tela cheia, com zoom.
// Pinça (2 dedos) ou roda do mouse para zoom, arrastar para mover, toque duplo alterna zoom.
// Setas ‹ › (ou ← → do teclado, ou deslizar para o lado) navegam entre as imagens da mesma anotação.
(() => {
  const MIN = 1, MAX = 8;
  let box, img, s = 1, tx = 0, ty = 0, list = [], idx = 0;
  const pts = new Map();
  let prevDist = 0, prevMid = null, lastTap = 0, lastTapX = 0, lastTapY = 0, moved = false, downX = 0, downY = 0;

  const css = `
  #lb-box{position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.94);display:flex;align-items:center;justify-content:center;touch-action:none;overscroll-behavior:contain;-webkit-user-select:none;user-select:none;opacity:0;transition:opacity .15s}
  #lb-box.on{opacity:1}
  #lb-box img{max-width:100vw;max-height:100vh;max-height:100dvh;object-fit:contain;transform-origin:center center;will-change:transform;-webkit-user-drag:none;pointer-events:none}
  #lb-box .lb-btn{position:absolute;width:44px;height:44px;border-radius:999px;border:1px solid rgba(255,255,255,.15);background:rgba(24,24,27,.85);color:#fff;font:700 22px/1 "Open Sans",sans-serif;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:2}
  #lb-box .lb-close{top:calc(env(safe-area-inset-top,0px) + 14px);right:14px}
  #lb-box .lb-in{bottom:calc(env(safe-area-inset-bottom,0px) + 18px);right:70px}
  #lb-box .lb-out{bottom:calc(env(safe-area-inset-bottom,0px) + 18px);right:14px}
  #lb-box .lb-prev{bottom:calc(env(safe-area-inset-bottom,0px) + 74px);right:70px}
  #lb-box .lb-next{bottom:calc(env(safe-area-inset-bottom,0px) + 74px);right:14px}
  #lb-box .lb-btn:disabled{opacity:.3;cursor:default}
  #lb-box .lb-count{position:absolute;bottom:calc(env(safe-area-inset-bottom,0px) + 130px);right:14px;width:100px;text-align:center;color:#d4d4d8;font:600 13px/1 "Open Sans",sans-serif;background:rgba(24,24,27,.85);border:1px solid rgba(255,255,255,.15);border-radius:999px;padding:6px 0;z-index:2}
  #lb-box.lb-one .lb-prev,#lb-box.lb-one .lb-next,#lb-box.lb-one .lb-count{display:none}
  .ql-editor img{cursor:zoom-in!important}
  .blot-formatter__overlay{cursor:zoom-in}`;
  const st = document.createElement("style");
  st.textContent = css;
  document.head.appendChild(st);

  function bounds() {
    const W = box.clientWidth, H = box.clientHeight;
    const w = img.offsetWidth, h = img.offsetHeight;
    return { mx: Math.max(0, (w * s - W) / 2), my: Math.max(0, (h * s - H) / 2) };
  }
  function apply(anim) {
    if (s <= MIN) { s = MIN; tx = 0; ty = 0; }
    const b = bounds();
    tx = Math.max(-b.mx, Math.min(b.mx, tx));
    ty = Math.max(-b.my, Math.min(b.my, ty));
    img.style.transition = anim ? "transform .2s ease" : "none";
    img.style.transform = `translate(${tx}px,${ty}px) scale(${s})`;
  }
  // zoom mantendo o ponto (px,py da tela) parado
  function zoomAt(ns, px, py) {
    ns = Math.max(MIN, Math.min(MAX, ns));
    const r = box.getBoundingClientRect();
    const x = px - (r.left + r.width / 2), y = py - (r.top + r.height / 2);
    tx = x - (x - tx) * (ns / s);
    ty = y - (y - ty) * (ns / s);
    s = ns;
  }

  function show(i) {
    if (!box || i < 0 || i >= list.length) return;
    idx = i;
    s = 1; tx = 0; ty = 0;
    img.style.transition = "none";
    img.style.transform = "";
    img.src = list[idx];
    box.querySelector(".lb-prev").disabled = idx === 0;
    box.querySelector(".lb-next").disabled = idx === list.length - 1;
    box.querySelector(".lb-count").textContent = `${idx + 1} / ${list.length}`;
  }
  function go(d) { show(idx + d); }

  function open(src, srcs, at) {
    if (box) close();
    s = 1; tx = 0; ty = 0; pts.clear();
    list = srcs && srcs.length ? srcs : [src];
    idx = at != null && list[at] === src ? at : Math.max(0, list.indexOf(src));
    box = document.createElement("div");
    box.id = "lb-box";
    box.innerHTML = `<img alt=""><button class="lb-btn lb-close" aria-label="Fechar">✕</button><span class="lb-count"></span><button class="lb-btn lb-prev" aria-label="Imagem anterior">‹</button><button class="lb-btn lb-next" aria-label="Próxima imagem">›</button><button class="lb-btn lb-in" aria-label="Aumentar">+</button><button class="lb-btn lb-out" aria-label="Diminuir">−</button>`;
    img = box.querySelector("img");
    if (list.length < 2) box.classList.add("lb-one");
    show(idx);
    document.body.appendChild(box);
    document.documentElement.style.overflow = "hidden";
    requestAnimationFrame(() => box.classList.add("on"));

    box.querySelector(".lb-close").addEventListener("click", (e) => { e.stopPropagation(); close(); });
    box.querySelector(".lb-in").addEventListener("click", (e) => { e.stopPropagation(); const r = box.getBoundingClientRect(); zoomAt(s * 1.6, r.left + r.width / 2, r.top + r.height / 2); apply(true); });
    box.querySelector(".lb-out").addEventListener("click", (e) => { e.stopPropagation(); const r = box.getBoundingClientRect(); zoomAt(s / 1.6, r.left + r.width / 2, r.top + r.height / 2); apply(true); });
    box.querySelector(".lb-prev").addEventListener("click", (e) => { e.stopPropagation(); go(-1); });
    box.querySelector(".lb-next").addEventListener("click", (e) => { e.stopPropagation(); go(1); });
    box.querySelectorAll(".lb-btn").forEach((b) => b.addEventListener("pointerdown", (e) => e.stopPropagation()));

    box.addEventListener("pointerdown", down);
    box.addEventListener("pointermove", move);
    box.addEventListener("pointerup", up);
    box.addEventListener("pointercancel", up);
    box.addEventListener("wheel", wheel, { passive: false });
    box.addEventListener("gesturestart", (e) => e.preventDefault());
    box.addEventListener("gesturechange", (e) => e.preventDefault());
    document.addEventListener("keydown", key, true);
  }
  function close() {
    if (!box) return;
    document.removeEventListener("keydown", key, true);
    box.remove();
    box = img = null;
    document.documentElement.style.overflow = "";
  }
  function key(e) {
    if (!box) return;
    let ok = true;
    if (e.key === "Escape") close();
    else if (e.key === "ArrowLeft") go(-1);
    else if (e.key === "ArrowRight") go(1);
    else if (e.key === "+" || e.key === "=") { const r = box.getBoundingClientRect(); zoomAt(s * 1.6, r.left + r.width / 2, r.top + r.height / 2); apply(true); }
    else if (e.key === "-") { const r = box.getBoundingClientRect(); zoomAt(s / 1.6, r.left + r.width / 2, r.top + r.height / 2); apply(true); }
    else ok = false;
    // não deixa a tecla chegar ao editor que está por baixo
    if (ok) { e.preventDefault(); e.stopPropagation(); }
  }
  function pair() {
    const [a, b] = [...pts.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  }
  function down(e) {
    e.preventDefault();
    box.setPointerCapture?.(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) { moved = false; downX = e.clientX; downY = e.clientY; }
    if (pts.size === 2) { const p = pair(); prevDist = p.d; prevMid = p.m; moved = true; }
  }
  function move(e) {
    if (!pts.has(e.pointerId)) return;
    const old = pts.get(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size >= 2) {
      const p = pair();
      if (prevDist > 0) zoomAt(s * (p.d / prevDist), p.m.x, p.m.y);
      tx += p.m.x - prevMid.x; ty += p.m.y - prevMid.y;
      prevDist = p.d; prevMid = p.m;
      apply(false);
    } else {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 8) moved = true;
      if (s > MIN) { tx += e.clientX - old.x; ty += e.clientY - old.y; apply(false); }
    }
  }
  function up(e) {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (pts.size === 1) { prevDist = 0; return; }
    if (pts.size > 0) return;
    if (moved) {
      // deslizar para o lado (sem zoom) troca de imagem
      const dx = e.clientX - downX, dy = e.clientY - downY;
      if (s === MIN && list.length > 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
      return;
    }
    const now = Date.now();
    if (now - lastTap < 300 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 30) {
      lastTap = 0;
      if (s > MIN) { s = MIN; } else { zoomAt(2.5, e.clientX, e.clientY); }
      apply(true);
      return;
    }
    lastTap = now; lastTapX = e.clientX; lastTapY = e.clientY;
    // toque simples fora da imagem (sem zoom) fecha
    const r = img.getBoundingClientRect();
    const fora = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    if (fora && s === MIN) setTimeout(() => { if (lastTap === now) close(); }, 300);
  }
  function wheel(e) {
    e.preventDefault();
    zoomAt(s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), e.clientX, e.clientY);
    apply(false);
  }

  // Toque numa imagem das anotações (ou na moldura de redimensionar que aparece sobre ela)
  document.addEventListener("click", (e) => {
    if (box) return;
    const t = e.target;
    if (!(t instanceof Element)) return;
    let alvo = null;
    if (t.tagName === "IMG" && t.closest(".ql-editor")) alvo = t;
    else if (t.classList.contains("blot-formatter__overlay")) {
      alvo = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.tagName === "IMG" && el.closest(".ql-editor"));
    }
    if (alvo && alvo.src) {
      const src = alvo.currentSrc || alvo.src;
      const ed = alvo.closest(".ql-editor");
      const imgs = ed ? [...ed.querySelectorAll("img")].filter((i) => i.currentSrc || i.src) : [alvo];
      open(src, imgs.map((i) => i.currentSrc || i.src), Math.max(0, imgs.indexOf(alvo)));
    }
  }, true);
})();
