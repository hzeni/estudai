// Aba "Lei Seca" do EstudAI: leitura das leis em blocos curtos, com grifos.
//
// Dados (tabela docs):
//   leis/{lei}                 índice: título, blocos, artigos mais cobrados, tópicos, data da conferência
//   leis/{lei}/partes/{bloco}  texto (artigos -> dispositivos), já limpo pela função "leis-planalto"
//   leis/{lei}/avisos/atual    mudanças encontradas na conferência semanal, esperando o seu ok
//   leis/{lei}/grifos/{artigo} grifos do artigo: { g: { dispositivo: [[início, fim, cor, grupo, trecho]] } }
//   leis_prog/{lei}            andamento: volta atual, artigos lidos, último bloco, estrelas
// A leitura não entra nas estatísticas nem nas revisões do app.
(() => {
  const PPM = 130; // palavras por minuto, ritmo de leitura atenta de lei
  const CORES = { a: "amarelo", v: "verde", r: "vermelho" };
  const PREF = "estudai-leiseca";
  const pref = Object.assign({ caneta: "a", letra: 17, notas: true, cobrados: false, min: 5 }, (() => { try { return JSON.parse(localStorage.getItem(PREF)) || {}; } catch { return {}; } })());
  const salvaPref = () => { try { localStorage.setItem(PREF, JSON.stringify(pref)); } catch {} };

  const S = { leis: [], prog: {}, partes: {}, grifos: {}, avisos: {}, pronto: false, erro: "" };
  const V = { tela: "home", lei: null, fila: [], pos: 0, meta: 0, feitos: 0, palFeitas: 0, titulo: "", ids: null, so: "", scroll: 0 };
  let raiz = null, db = null, ligado = false;
  const ouvintes = new Set();

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const sv = (d, t = 16) => `<svg width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I = {
    volta: sv('<path d="m15 18-6-6 6-6"/>'), vai: sv('<path d="m9 18 6-6-6-6"/>'), ok: sv('<path d="M20 6 9 17l-5-5"/>'), play: sv('<path d="M6 4v16l14-8z"/>'),
    estrela: sv('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.200 9.500l6.100-.9z"/>', 15), borracha: sv('<path d="m7 21-4.300-4.300a2 2 0 0 1 0-2.800L12.600 4a2 2 0 0 1 2.800 0l5.600 5.600a2 2 0 0 1 0 2.800L12.500 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>'),
    caneta: sv('<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.600 4.600a2 2 0 0 1-2.800 0l-5.200-5.200a2 2 0 0 1 0-2.800L14 4"/>'), fora: sv('<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>', 14),
    gira: sv('<path d="M3 12a9 9 0 0 1 15-6.700L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.700L3 16"/><path d="M8 16H3v5"/>'), aviso: sv('<path d="m21.700 18-8-14a2 2 0 0 0-3.400 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.700-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>'),
  };

  /* ---------------- dados ---------------- */
  async function liga() {
    if (ligado) return; ligado = true;
    try {
      db = await window.claude?.use?.("db");
      if (!db) throw new Error("banco indisponível");
      db.collection("leis").onSnapshot((q) => {
        const antes = JSON.stringify(S.leis);
        S.leis = q.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.ordem || 99) - (b.ordem || 99));
        S.pronto = true; S.erro = "";
        for (const l of S.leis) ligaLei(l);
        if (antes !== JSON.stringify(S.leis)) { avisa(); redesenha(); }
        else if (!raiz?.dataset.ok) redesenha();
      }, (e) => { S.pronto = true; S.erro = String(e?.message || e); redesenha(); });
      db.collection("leis_prog").onSnapshot((q) => {
        const n = Object.fromEntries(q.docs.map((d) => [d.id, d.data()]));
        if (JSON.stringify(n) !== JSON.stringify(S.prog)) { S.prog = n; redesenha(); }
      }, () => {});
    } catch (e) { ligado = false; S.pronto = true; S.erro = String(e?.message || e); redesenha(); }
  }
  const versao = (l) => `${l.importadoEm || 0}-${l.atualizadoEm || 0}-${(l.blocos || []).length}`;
  const leiLigada = {};
  function ligaLei(l) {
    if (!leiLigada[l.id]) {
      leiLigada[l.id] = "sim";
      db.collection(`leis/${l.id}/grifos`).onSnapshot((q) => {
        const n = Object.fromEntries(q.docs.map((d) => [d.id, d.data()?.g || {}]));
        if (JSON.stringify(n) !== JSON.stringify(S.grifos[l.id] || {})) { S.grifos[l.id] = n; if (!temSelecao()) redesenha(); }
      }, () => {});
    }
    if (l.aviso) db.doc(`leis/${l.id}/avisos/atual`).get().then((d) => { S.avisos[l.id] = d.exists ? d.data() : null; if (V.tela === "mudancas") redesenha(); }).catch(() => {});
    if (S.partes[l.id] && S.partes[l.id].v !== versao(l)) carregaPartes(l);
  }
  // o texto só é buscado quando a lei é aberta (o índice basta para a tela inicial)
  const garanteTexto = (l) => { if (S.partes[l.id]?.v !== versao(l)) carregaPartes(l); };
  const carregando = {};
  function carregaPartes(l) {
    const v = versao(l);
    if (carregando[l.id] === v) return;
    carregando[l.id] = v;
    db.collection(`leis/${l.id}/partes`).get().then((q) => {
      const p = {}, arts = {}, pal = {}, desc = [];
      for (const d of q.docs) p[d.id] = d.data();
      for (const b of l.blocos || []) {
        if (!p[b.id]) { desc.push(b.id); continue; }
        for (const a of p[b.id].arts) if (!a.rev) { arts[a.id] = a; pal[a.id] = a.d.reduce((n, d) => n + d.t.split(/\s+/).length, 0); }
      }
      if (desc.length) { carregando[l.id] = null; if (!S.partes[l.id]) S.falta = true; if (Object.keys(p).length === 0) { redesenha(); return; } }
      S.partes[l.id] = { v, p, arts, pal }; S.falta = false;
      const aj = prog(l.id).ajuste; if (aj && aj.v !== v && !desc.length && S.grifos[l.id]) ajustaGrifos(l, Object.values(p));
      redesenha();
    }).catch(() => { carregando[l.id] = null; });
  }
  const avisa = () => ouvintes.forEach((f) => { try { f(); } catch {} });
  const lei = (id = V.lei) => S.leis.find((l) => l.id === id);
  const prog = (id) => ({ volta: 1, lidos: {}, estrelas: {}, ...(S.prog[id] || {}) });
  function gravaProg(id, p) { S.prog[id] = { ...p, userId: "me" }; db.doc(`leis_prog/${id}`).set(S.prog[id]); }
  const cobrado = (l, a) => prog(l.id).estrelas[a] ?? (l.cobrados || []).includes(a);
  const lido = (l, a) => (prog(l.id).lidos[a] || 0) >= prog(l.id).volta;
  const visiveis = (l, b) => (pref.cobrados ? b.arts.filter((a) => cobrado(l, a)) : b.arts);
  // palavras a ler no bloco: exato quando o texto já foi aberto; antes disso, pela proporção de artigos
  const palDe = (l, b) => {
    const v = visiveis(l, b), P = S.partes[l.id]?.pal;
    if (v.length === b.arts.length) return b.pal;
    return P ? v.reduce((n, a) => n + (P[a] || 0), 0) : Math.round((b.pal * v.length) / b.arts.length);
  };
  const minutos = (pal) => Math.max(1, Math.round(pal / PPM));
  const blocoLido = (l, b) => { const v = visiveis(l, b); return v.length > 0 && v.every((a) => lido(l, a)); };
  const temGrifo = (id, a) => { const g = S.grifos[id]?.[a]; return !!g && Object.values(g).some((x) => x.length); };
  const contaGrifos = (id) => { const s = new Set(); for (const g of Object.values(S.grifos[id] || {})) for (const r of Object.values(g)) for (const x of r) s.add(x[3]); return s.size; };
  const nBlocos = (n) => `${n} ${n === 1 ? "bloco" : "blocos"}`;
  const data = (t, hora) => (t ? new Date(t).toLocaleString("pt-BR", hora ? { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" } : { day: "2-digit", month: "2-digit", year: "numeric" }) : "—");

  // Próximos blocos ainda não lidos nesta volta, a partir do último lido
  function pendentes(l) {
    const bs = (l.blocos || []).filter((b) => visiveis(l, b).length);
    const u = bs.findIndex((b) => b.id === prog(l.id).ultimo?.bloco);
    const gira = [...bs.slice(u + 1), ...bs.slice(0, u + 1)];
    return gira.filter((b) => !blocoLido(l, b));
  }
  function plano(l, min) {
    const f = pendentes(l); let n = 0, pal = 0;
    for (const b of f) { const p = palDe(l, b); if (n && (pal + p) / PPM > min * 1.25) break; pal += p; n++; if (pal / PPM >= min * 0.8) break; }
    return { fila: f, n, pal };
  }
  // Lei da vez: a que está há mais tempo sem leitura (com uma só, é ela mesma)
  const leiDaVez = () => [...S.leis].filter((l) => pendentes(l).length).sort((a, b) => (prog(a.id).ultimo?.em || 0) - (prog(b.id).ultimo?.em || 0) || (a.ordem || 99) - (b.ordem || 99))[0];

  function marcaLido(l, arts, blocoId) {
    const p = prog(l.id), lidos = { ...p.lidos };
    for (const a of arts) lidos[a] = p.volta;
    const n = { ...p, lidos, ultimo: { bloco: blocoId || p.ultimo?.bloco || null, em: Date.now() } };
    const todos = (l.blocos || []).flatMap((b) => b.arts);
    if (todos.every((a) => (lidos[a] || 0) >= p.volta)) { n.volta = p.volta + 1; toast(`${p.volta}ª leitura do ${l.sigla} concluída. Começa a ${p.volta + 1}ª.`); }
    gravaProg(l.id, n);
  }

  /* ---------------- telas ---------------- */
  function vai(tela, x = {}) { Object.assign(V, { so: "", ids: null, titulo: "" }, x, { tela }); fechaPaleta(); redesenha(); window.scrollTo(0, 0); }

  function redesenha() {
    if (!raiz) return;
    raiz.dataset.ok = "1";
    if (!S.pronto) { raiz.innerHTML = `<div class="ls-vazio">Abrindo as leis…</div>`; return; }
    if (S.erro && !S.leis.length) { raiz.innerHTML = `<div class="ls-vazio">Não consegui abrir as leis. ${esc(S.erro)}</div>`; return; }
    if (V.tela !== "home" && !lei()) V.tela = "home";
    ({ home, lei: telaLei, ler: telaLer, lista: telaLer, fim: telaFim, mudancas: telaMudancas }[V.tela] || home)();
  }

  const filtroCobrados = () => `<button type="button" class="ls-chip" data-a="cobrados" aria-pressed="${pref.cobrados}">${I.estrela} Só os mais cobrados</button>`;

  function home() {
    const l = leiDaVez();
    let topo = "";
    if (l) {
      const pl = plano(l, pref.min), bs = pl.fila.slice(0, pl.n);
      topo = `<section class="ls-card ls-prox">
        <div class="ls-linha ls-entre">
          <div class="ls-cresce">
            <div class="ls-mini">Próxima leitura</div>
            <div class="ls-h2">${esc(l.sigla)}, ${esc(bs.map((b) => b.rot).slice(0, 2).join(" e "))}${bs.length > 2 ? ` e mais ${bs.length - 2}` : ""}</div>
            <div class="ls-sub">${esc(bs[0]?.tit || "")}</div>
            <div class="ls-sub" aria-live="polite">${nBlocos(pl.n)}, cerca de ${minutos(pl.pal)} min</div>
          </div>
          <button type="button" class="ls-btn ls-prim" data-a="agora" data-lei="${esc(l.id)}">${I.play} Ler agora</button>
        </div>
        <div class="ls-linha ls-tempo"><span class="ls-sub">Tenho</span>
          ${[5, 10, 20].map((m) => `<button type="button" class="ls-chip" data-a="min" data-min="${m}" aria-pressed="${pref.min === m}">${m} min</button>`).join("")}
          ${filtroCobrados()}
        </div>
      </section>`;
    }
    raiz.innerHTML = `<div class="ls-wrap">
      <header class="ls-cab"><h2>Lei Seca</h2><p>Leitura das leis em blocos curtos. Não gera revisão atrasada nem entra nas estatísticas.</p></header>
      ${topo}
      <div class="ls-grade">${S.leis.map((x) => cartaoLei(x)).join("") || `<div class="ls-vazio">Nenhuma lei incluída ainda.</div>`}</div>
    </div>`;
  }
  function cartaoLei(l) {
    const p = prog(l.id), bs = (l.blocos || []).filter((b) => visiveis(l, b).length), n = bs.filter((b) => blocoLido(l, b)).length, g = contaGrifos(l.id);
    return `<button type="button" class="ls-card ls-lei" data-a="abrir" data-lei="${esc(l.id)}">
      <span class="ls-mini ls-ceu">${esc(l.materia)}</span>
      <span class="ls-h3">${esc(l.titulo)}</span>
      <span class="ls-sub">${esc(l.norma)}${g ? ` · ${g} ${g === 1 ? "grifo" : "grifos"}` : ""}</span>
      <span class="ls-sub">${n} de ${nBlocos(bs.length)} · ${p.volta}ª leitura</span>
      <span class="ls-barra"><i style="width:${bs.length ? (100 * n) / bs.length : 0}%"></i></span>
      ${l.aviso ? `<span class="ls-alerta">${I.aviso} O texto mudou em ${l.aviso.n} ${l.aviso.n === 1 ? "artigo" : "artigos"}</span>` : ""}
    </button>`;
  }

  function telaLei() {
    const l = lei(), p = prog(l.id), g = contaGrifos(l.id), bs = l.blocos || []; garanteTexto(l);
    const perd = p.perdidos || [];
    raiz.innerHTML = `<div class="ls-wrap">
      <button type="button" class="ls-voltar" data-a="home">${I.volta} Lei Seca</button>
      <header class="ls-cab"><h2>${esc(l.titulo)}</h2><p>${esc(l.norma)} · ${l.totalArts} artigos em vigor · ${p.volta}ª leitura</p></header>
      ${l.aviso ? `<div class="ls-card ls-faixa"><div class="ls-cresce"><b>O texto oficial mudou em ${l.aviso.n} ${l.aviso.n === 1 ? "artigo" : "artigos"}.</b><div class="ls-sub">Veja o antes e o depois. O texto daqui só muda se você confirmar.</div></div><button type="button" class="ls-btn" data-a="mudancas">Ver mudanças</button></div>` : ""}
      ${perd.length ? `<div class="ls-card ls-faixa"><div class="ls-cresce"><b>${perd.length} ${perd.length === 1 ? "grifo saiu porque o trecho deixou" : "grifos saíram porque os trechos deixaram"} de existir na lei.</b>${perd.map((x) => `<div class="ls-sub">${esc(x.r)}${x.m ? ` (${esc(x.m)})` : ""}: “${esc(x.q)}”</div>`).join("")}</div><button type="button" class="ls-btn" data-a="perdidos">Entendi</button></div>` : ""}
      <div class="ls-linha ls-acoes">
        <button type="button" class="ls-btn ls-prim" data-a="agora" data-lei="${esc(l.id)}">${I.play} Continuar leitura</button>
        <button type="button" class="ls-btn" data-a="grifos">${I.caneta} Meus grifos${g ? ` (${g})` : ""}</button>
        ${filtroCobrados()}
        <form class="ls-ir" data-f="ir"><label for="ls-art">Ir para o art.</label><input id="ls-art" inputmode="text" autocomplete="off" placeholder="150" maxlength="7"></form>
      </div>
      <p class="ls-erro" id="ls-ir-erro" aria-live="polite"></p>
      <ol class="ls-sumario">${bs.map((b) => {
        const v = visiveis(l, b); if (!v.length) return "";
        const c = b.arts.filter((a) => cobrado(l, a)).length, gr = b.arts.filter((a) => temGrifo(l.id, a)).length, ok = blocoLido(l, b);
        return `<li><button type="button" data-a="bloco" data-b="${esc(b.id)}" class="${ok ? "lido" : ""}">
          <span class="ls-marca" ${ok ? 'title="Lido nesta volta"' : ""}>${ok ? I.ok : ""}</span>
          <span class="ls-cresce"><span class="ls-rot">${esc(b.rot.charAt(0).toUpperCase() + b.rot.slice(1))}</span><span class="ls-tit">${esc(b.tit)}</span></span>
          <span class="ls-info">${c ? `<span class="ls-amb" title="Artigos mais cobrados">${I.estrela}${c}</span>` : ""}${gr ? `<span title="Artigos com grifo">${I.caneta}${gr}</span>` : ""}<span>${minutos(palDe(l, b))} min</span></span>
        </button></li>`; }).join("")}</ol>
      <footer class="ls-rodape">
        <span>Texto compilado do Planalto, conferido em ${data(l.conferidoEm, true)}.${l.falha ? ` A última conferência falhou (${esc(l.falha.msg)}).` : ""}</span>
        <span class="ls-linha"><button type="button" class="ls-link" data-a="conferir">${I.gira} Conferir agora</button><a class="ls-link" href="${esc(l.fonte)}" target="_blank" rel="noopener noreferrer">${I.fora} Abrir no Planalto</a></span>
      </footer>
    </div>`;
  }

  /* ---- leitura ---- */
  function telaLer() {
    const l = lei(), P = S.partes[l.id]; garanteTexto(l);
    if (!P) { raiz.innerHTML = `<div class="ls-vazio">${S.falta ? "O texto desta lei ainda não está neste aparelho. Conecte à internet e abra de novo." : "Abrindo o texto…"}</div>`; return; }
    const lista = V.tela === "lista";
    const b = lista ? null : l.blocos.find((x) => x.id === V.fila[V.pos]);
    if (!lista && !b) return vai("lei");
    const so = V.so; // "", "grifos"
    let arts;
    if (lista) arts = (V.ids === "grifos" ? l.blocos.flatMap((x) => x.arts).filter((a) => temGrifo(l.id, a)) : V.ids).map((a) => P.arts[a]).filter(Boolean);
    else arts = P.p[b.id].arts;
    const soGrifos = so === "grifos" || V.ids === "grifos";
    if (!lista || V.ids !== "grifos") if (pref.cobrados) arts = arts.filter((a) => !a.rev && cobrado(l, a.id));
    if (soGrifos) arts = arts.filter((a) => !a.rev && temGrifo(l.id, a.id));
    const tit = lista ? V.titulo : `${l.sigla} · ${b.rot}`;
    const sub = lista ? `${arts.length} ${arts.length === 1 ? "artigo" : "artigos"}` : b.tit;
    const passo = !lista && V.meta > 1 ? ` · bloco ${Math.min(V.feitos + 1, V.meta)} de ${V.meta}` : "";
    const y = window.scrollY;
    raiz.innerHTML = `<div class="ls-wrap ls-ler" style="--ls-f:${pref.letra}px">
      <button type="button" class="ls-voltar" data-a="sair">${I.volta} ${esc(l.titulo)}</button>
      <header class="ls-cab ls-cab-ler"><h2>${esc(tit)}</h2><p>${esc(sub)}${passo}</p></header>
      <div class="ls-ferr" role="toolbar" aria-label="Ferramentas de leitura">
        <div class="ls-linha">
          ${Object.entries(CORES).map(([c, n]) => `<button type="button" class="ls-cor" data-a="caneta" data-c="${c}" aria-pressed="${pref.caneta === c}" aria-label="Grifar de ${n}" title="Grifar de ${n}"><i data-c="${c}"></i></button>`).join("")}
          <button type="button" class="ls-ico" data-a="caneta" data-c="x" aria-pressed="${pref.caneta === "x"}" aria-label="Borracha" title="Borracha: apaga só a parte selecionada">${I.borracha}</button>
        </div>
        <div class="ls-linha ls-dir">
          <button type="button" class="ls-chip" data-a="sogrifos" aria-pressed="${soGrifos}" ${V.ids === "grifos" ? "hidden" : ""}>${I.caneta} Só meus grifos</button>
          ${V.ids === "grifos" ? "" : filtroCobrados()}
          <button type="button" class="ls-chip" data-a="notas" aria-pressed="${pref.notas}">Notas</button>
          <button type="button" class="ls-ico" data-a="letra" data-d="-1" aria-label="Diminuir a letra" title="Diminuir a letra">A−</button>
          <button type="button" class="ls-ico" data-a="letra" data-d="1" aria-label="Aumentar a letra" title="Aumentar a letra">A+</button>
        </div>
      </div>
      <article class="ls-texto${pref.notas ? "" : " sem-notas"}" lang="pt-BR"></article>
      ${lista ? (V.ids === "grifos" ? "" : `<div class="ls-pe"><span></span><button type="button" class="ls-btn ls-prim" data-a="lidolista">${I.ok} Marcar como lido</button></div>`)
        : `<div class="ls-pe"><button type="button" class="ls-btn" data-a="anterior" ${V.pos > 0 ? "" : "hidden"}>${I.volta} Anterior</button><span></span><button type="button" class="ls-btn ls-prim" data-a="lido">${I.ok} ${V.meta && V.feitos + 1 >= V.meta ? "Lido, concluir" : V.pos + 1 < V.fila.length ? "Lido, próximo bloco" : "Lido"}</button></div>`}
    </div>`;
    const alvo = raiz.querySelector(".ls-texto");
    if (!arts.length) alvo.innerHTML = `<div class="ls-vazio">${soGrifos ? "Nenhum grifo por aqui ainda. Escolha uma cor e selecione um trecho." : "Nenhum artigo mais cobrado neste bloco."}</div>`;
    for (const a of arts) alvo.appendChild(artigo(l, a, soGrifos));
    alturaMenu();
    if (V.artAlvo) { const e = alvo.querySelector(`[data-art="${CSS.escape(V.artAlvo)}"]`); V.artAlvo = null; if (e) { requestAnimationFrame(() => { e.scrollIntoView({ block: "start" }); e.classList.add("ls-pisca"); }); return; } }
    if (V.mantem) { V.mantem = false; window.scrollTo(0, y); }
  }

  const cria = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  function artigo(l, a, soGrifos) {
    const sec = cria("section", "ls-art"); sec.dataset.art = a.id;
    for (const h of soGrifos ? [] : a.h || []) {
      if (!h.t && !h.r) continue;
      const t = cria("h3", "ls-div n" + h.nv); if (h.r) t.append(cria("span", "", h.r)); t.append(h.t || "");
      for (const n of h.n || []) t.append(nota(n)); sec.append(t);
    }
    if (a.rev) { const r = cria("p", "ls-rev", a.rev); for (const n of a.n || []) r.append(nota(n)); sec.append(r); return sec; }
    // nota igual em todos os dispositivos: aparece uma vez só, no caput
    const conta = {}; for (const d of a.d) for (const n of d.n || []) conta[n.t] = (conta[n.t] || 0) + 1;
    const comum = (t) => a.d.length >= 3 && conta[t] === a.d.length;
    const g = S.grifos[l.id]?.[a.id] || {}, est = cobrado(l, a.id);
    a.d.forEach((d, i) => {
      if (soGrifos && i && !(g[d.id] || []).length) return;
      if (d.k === "tab") { const cs = d.t.split(" | "), tr = cria("div", "ls-tab"); cs.forEach((c) => tr.append(cria("span", "", c))); sec.append(tr); return; }
      const p = cria("p", "ls-d " + d.k); p.dataset.d = d.id;
      if (d.r) p.append(cria("b", "", d.r));
      if (!i) {
        const s = cria("button", "ls-est"); s.type = "button"; s.dataset.a = "estrela"; s.dataset.art = a.id; s.setAttribute("aria-pressed", est);
        s.title = est ? "Mais cobrado (toque para tirar)" : "Marcar como mais cobrado"; s.setAttribute("aria-label", s.title); s.innerHTML = I.estrela + (est ? "<span>mais cobrado</span>" : ""); p.append(s, " ");
      }
      const tx = cria("span", "tx"); tx.dataset.d = d.id; tx.dataset.art = a.id; pinta(tx, d.t, g[d.id]); p.append(tx);
      const vg = l.vigencias?.[d.id]; if (vg && new Date(vg) > new Date()) p.append(cria("small", "ls-vig", `vale a partir de ${data(vg)}`));
      for (const n of d.n || []) if (!comum(n.t)) p.append(nota(n)); else if (!i) p.append(nota({ ...n, t: n.t + " (todo o artigo)" }));
      sec.append(p);
    });
    return sec;
  }
  const nota = (n) => cria("small", "ls-nota" + (n.rec ? " novo" : ""), n.t);
  const naTela = (t, rs) => (rs || []).map((r) => {
    if (!r[4] || t.slice(r[0], r[1]) === r[4]) return r;
    const i = t.indexOf(r[4]); return i >= 0 ? [i, i + r[4].length, r[2], r[3], r[4]] : null;
  }).filter(Boolean);
  function pinta(el, t, rs) {
    el.textContent = ""; let k = 0;
    for (const r of naTela(t, rs).sort((a, b) => a[0] - b[0])) {
      const s = Math.max(k, r[0]), e = Math.min(t.length, r[1]); if (e <= s) continue;
      if (s > k) el.append(t.slice(k, s));
      const m = cria("mark", "", t.slice(s, e)); m.dataset.c = r[2]; m.dataset.g = r[3]; m.title = "Dois cliques para apagar"; el.append(m); k = e;
    }
    if (k < t.length) el.append(t.slice(k));
  }

  function telaFim() {
    const l = lei(), mais = pendentes(l)[0];
    raiz.innerHTML = `<div class="ls-wrap"><section class="ls-card ls-fim">
      <div class="ls-h2">Leitura concluída</div>
      <p class="ls-sub">${nBlocos(V.feitos)} do ${esc(l.sigla)}, cerca de ${minutos(V.palFeitas)} min.</p>
      <div class="ls-linha ls-centro">${mais ? `<button type="button" class="ls-btn ls-prim" data-a="mais">Ler mais um bloco</button>` : ""}<button type="button" class="ls-btn" data-a="home">Voltar às leis</button></div>
    </section></div>`;
  }

  /* ---- mudanças no texto oficial ---- */
  function difere(a, b) {
    const A = a.split(/(\s+)/), B = b.split(/(\s+)/), n = A.length, m = B.length;
    if (n * m > 4e6) return [esc(a), esc(b)];
    const T = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i][j] = A[i] === B[j] ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
    let i = 0, j = 0, x = "", y = "";
    while (i < n || j < m) {
      if (i < n && j < m && A[i] === B[j]) { x += esc(A[i]); y += esc(B[j]); i++; j++; }
      else if (j >= m || (i < n && T[i + 1][j] >= T[i][j + 1])) x += `<del>${esc(A[i++])}</del>`; else y += `<ins>${esc(B[j++])}</ins>`;
    }
    return [x, y];
  }
  function telaMudancas() {
    const l = lei(), av = S.avisos[l.id];
    raiz.innerHTML = `<div class="ls-wrap">
      <button type="button" class="ls-voltar" data-a="voltalei">${I.volta} ${esc(l.titulo)}</button>
      <header class="ls-cab"><h2>Mudanças no texto oficial</h2><p>${av ? `Encontradas em ${data(av.em, true)}. Se o edital já saiu, confira a data da alteração antes de trocar: mudança posterior ao edital costuma ficar fora da prova. Seus grifos continuam em tudo o que permanecer no texto.` : "Carregando…"}</p></header>
      ${(av?.itens || []).map((x) => { const [a, b] = x.antes && x.depois ? difere(x.antes, x.depois) : [esc(x.antes), esc(x.depois)];
        return `<section class="ls-card ls-mud"><div class="ls-h3">${esc(x.r)} <span class="ls-sub">${esc(x.tipo)}</span></div>
          ${x.antes ? `<div class="ls-mini">Como está no app</div><div class="ls-antes">${a}</div>` : ""}${x.depois ? `<div class="ls-mini">Como está no Planalto</div><div class="ls-antes">${b}</div>` : ""}</section>`; }).join("")}
      ${av ? `<div class="ls-pe"><button type="button" class="ls-btn" data-a="voltalei">Agora não</button><span></span><button type="button" class="ls-btn ls-prim" data-a="aplicar">Atualizar o texto</button></div>` : ""}
    </div>`;
  }

  /* ---------------- grifos ---------------- */
  const temSelecao = () => { const s = window.getSelection?.(); return !!(s && s.rangeCount && !s.isCollapsed && raiz?.contains(s.anchorNode)); };
  const pos = (el, no, o) => { const r = document.createRange(); r.selectNodeContents(el); r.setEnd(no, o); return r.toString().length; };
  function trechos() {
    if (!temSelecao()) return [];
    const r = window.getSelection().getRangeAt(0), out = [];
    raiz.querySelectorAll(".tx").forEach((el) => {
      if (!r.intersectsNode(el)) return;
      const t = el.textContent;
      let s = el.contains(r.startContainer) ? pos(el, r.startContainer, r.startOffset) : 0;
      let e = el.contains(r.endContainer) ? pos(el, r.endContainer, r.endOffset) : t.length;
      while (s < e && /\s/.test(t[s])) s++; while (e > s && /\s/.test(t[e - 1])) e--;
      if (e > s) out.push({ art: el.dataset.art, d: el.dataset.d, s, e, t });
    });
    return out;
  }
  let desfaz = null;
  function gravaGrifos(id, mapa) {
    const antes = {}, atual = { ...(S.grifos[id] || {}) };
    for (const [art, g] of Object.entries(mapa)) {
      antes[art] = atual[art] || {};
      const limpo = Object.fromEntries(Object.entries(g).filter(([, r]) => r.length));
      if (Object.keys(limpo).length) { atual[art] = limpo; db.doc(`leis/${id}/grifos/${art}`).set({ userId: "me", g: limpo, em: Date.now() }); }
      else { delete atual[art]; db.doc(`leis/${id}/grifos/${art}`).delete(); }
    }
    S.grifos[id] = atual;
    return antes;
  }
  function repinta(arts) {
    const l = lei(); if (!l) return;
    raiz.querySelectorAll(".tx").forEach((el) => { if (arts.has(el.dataset.art)) pinta(el, el.textContent, S.grifos[l.id]?.[el.dataset.art]?.[el.dataset.d]); });
  }
  function aplica(cor, ts) {
    const l = lei(); if (!l || !ts.length) return;
    const g0 = Date.now().toString(36) + Math.random().toString(36).slice(2, 5), mapa = {}, une = new Set();
    for (const x of ts) {
      const g = (mapa[x.art] ||= JSON.parse(JSON.stringify(S.grifos[l.id]?.[x.art] || {})));
      let { s, e } = x; const novo = [];
      for (const r of naTela(x.t, g[x.d])) {
        if (r[1] < s || r[0] > e || (r[2] !== cor && (r[1] === s || r[0] === e))) { novo.push(r); continue; }
        if (r[2] === cor) { s = Math.min(s, r[0]); e = Math.max(e, r[1]); une.add(r[3]); continue; } // mesma cor: emenda
        if (r[0] < s) novo.push([r[0], s, r[2], r[3], x.t.slice(r[0], s)]);
        if (r[1] > e) novo.push([e, r[1], r[2], r[3], x.t.slice(e, r[1])]);
      }
      if (cor !== "x") novo.push([s, e, cor, g0, x.t.slice(s, e)]);
      g[x.d] = novo.sort((a, b) => a[0] - b[0]);
    }
    if (une.size) for (const [art, g] of Object.entries({ ...(S.grifos[l.id] || {}), ...mapa })) { // partes do mesmo grifo seguem juntas
      let mexeu = false; const n = JSON.parse(JSON.stringify(mapa[art] || g));
      for (const rs of Object.values(n)) for (const r of rs) if (une.has(r[3])) { r[3] = g0; mexeu = true; }
      if (mexeu) mapa[art] = n;
    }
    gravaGrifos(l.id, mapa); repinta(new Set(Object.keys(mapa)));
    window.getSelection()?.removeAllRanges(); fechaPaleta();
  }
  function apagaGrupo(gid) {
    const l = lei(), mapa = {};
    for (const [art, g] of Object.entries(S.grifos[l.id] || {})) if (Object.values(g).some((rs) => rs.some((r) => r[3] === gid)))
      mapa[art] = Object.fromEntries(Object.entries(g).map(([d, rs]) => [d, rs.filter((r) => r[3] !== gid)]));
    if (!Object.keys(mapa).length) return;
    const antes = gravaGrifos(l.id, mapa); repinta(new Set(Object.keys(mapa)));
    window.getSelection()?.removeAllRanges();
    desfaz = () => { gravaGrifos(l.id, antes); repinta(new Set(Object.keys(antes))); };
    toast("Grifo apagado.", "Desfazer", () => { desfaz?.(); desfaz = null; });
  }
  let toque = false, espera = null, solta = null, ultClique = { t: 0, g: "" }, guardado = [];
  const caneta = () => (V.tela === "ler" || V.tela === "lista" ? pref.caneta : "");
  function terminouSelecao() { const ts = trechos(); if (!ts.length) return; const c = caneta(); if (c) aplica(c, ts); else abrePaleta(ts); }
  document.addEventListener("pointerdown", (e) => { toque = e.pointerType !== "mouse"; clearTimeout(solta); }, true);
  document.addEventListener("pointerup", (e) => { if (raiz && e.pointerType === "mouse" && !e.target.closest?.(".ls-paleta")) { clearTimeout(solta); solta = setTimeout(terminouSelecao, 20); } });
  document.addEventListener("selectionchange", () => {
    if (!raiz || !(V.tela === "ler" || V.tela === "lista")) return;
    clearTimeout(espera);
    if (!temSelecao()) { if (!toque) fechaPaleta(); return; }
    if (toque) espera = setTimeout(terminouSelecao, caneta() ? 900 : 350); // no iPad: espera soltar as alças
  });
  let paleta = null;
  function abrePaleta(ts) {
    guardado = ts;
    if (paleta) return;
    paleta = cria("div", "ls-paleta"); paleta.setAttribute("role", "toolbar"); paleta.setAttribute("aria-label", "Grifar o trecho selecionado");
    paleta.innerHTML = `<span>Grifar</span>` + Object.entries(CORES).map(([c, n]) => `<button type="button" class="ls-cor" data-c="${c}" aria-label="${n}"><i data-c="${c}"></i></button>`).join("");
    paleta.addEventListener("pointerdown", (e) => e.preventDefault());
    paleta.addEventListener("click", (e) => { const b = e.target.closest("[data-c]"); if (b) aplica(b.dataset.c, guardado); });
    document.body.append(paleta);
  }
  function fechaPaleta() { paleta?.remove(); paleta = null; }

  /* ---------------- avisos rápidos ---------------- */
  let tt = null;
  function toast(m, acao, f) {
    document.querySelector(".ls-toast")?.remove(); clearTimeout(tt);
    const t = cria("div", "ls-toast"); t.setAttribute("role", "status"); t.append(cria("span", "", m));
    if (acao) { const b = cria("button", "", acao); b.type = "button"; b.onclick = () => { t.remove(); f(); }; t.append(b); }
    document.body.append(t); tt = setTimeout(() => t.remove(), acao ? 6000 : 4000);
  }

  /* ---------------- ações ---------------- */
  function comeca(l, meta) { const f = pendentes(l); if (!f.length) return toast(pref.cobrados ? "Você já leu todos os mais cobrados nesta volta." : "Não há bloco pendente."); V.palFeitas = 0; vai("ler", { lei: l.id, fila: f.map((b) => b.id), pos: 0, meta, feitos: 0 }); }
  function abreBloco(l, id, artAlvo) { const bs = l.blocos.filter((b) => b.id === id || visiveis(l, b).length).map((b) => b.id); V.palFeitas = 0; vai("ler", { lei: l.id, fila: bs, pos: Math.max(0, bs.indexOf(id)), meta: 0, feitos: 0, artAlvo }); }
  async function chama(acao, l) {
    if (navigator.onLine === false) throw new Error("Sem internet agora. Tente quando a conexão voltar.");
    if (!window.estudaiLeis) throw new Error("Recarregue o app para usar esta função.");
    return window.estudaiLeis(acao, l.id);
  }
  const A = {
    home: () => vai("home"), voltalei: () => vai("lei"), sair: () => vai("lei"),
    abrir: (b) => vai("lei", { lei: b.dataset.lei }),
    min: (b) => { pref.min = +b.dataset.min; salvaPref(); redesenha(); },
    cobrados: () => { pref.cobrados = !pref.cobrados; salvaPref(); V.mantem = V.tela === "ler" || V.tela === "lista"; redesenha(); },
    agora: (b) => { const l = lei(b.dataset.lei); V.lei = l.id; comeca(l, V.tela === "home" ? plano(l, pref.min).n : 0); },
    mais: () => comeca(lei(), 1),
    bloco: (b) => abreBloco(lei(), b.dataset.b),
    grifos: () => vai("lista", { ids: "grifos", titulo: `Meus grifos · ${lei().sigla}` }),
    mudancas: () => vai("mudancas"),
    perdidos: () => { const p = prog(V.lei); delete p.perdidos; gravaProg(V.lei, p); redesenha(); },
    caneta: (b) => { pref.caneta = pref.caneta === b.dataset.c ? "" : b.dataset.c; salvaPref(); fechaPaleta(); raiz.querySelectorAll('[data-a="caneta"]').forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.c === pref.caneta))); if (!pref.caneta) toast("Modo leitura: selecionar não grifa."); },
    sogrifos: () => { V.so = V.so ? "" : "grifos"; V.mantem = true; redesenha(); },
    notas: (b) => { pref.notas = !pref.notas; salvaPref(); b.setAttribute("aria-pressed", String(pref.notas)); raiz.querySelector(".ls-texto").classList.toggle("sem-notas", !pref.notas); },
    letra: (b) => { pref.letra = Math.min(24, Math.max(14, pref.letra + +b.dataset.d)); salvaPref(); raiz.querySelector(".ls-ler").style.setProperty("--ls-f", pref.letra + "px"); },
    estrela: (b) => { const l = lei(), a = b.dataset.art, p = prog(l.id), novo = !cobrado(l, a), e = { ...p.estrelas }; if (novo === (l.cobrados || []).includes(a)) delete e[a]; else e[a] = novo; gravaProg(l.id, { ...p, estrelas: e }); V.mantem = true; redesenha(); },
    anterior: () => { if (V.pos > 0) { V.pos--; if (V.feitos > 0) V.feitos--; redesenha(); window.scrollTo(0, 0); } },
    lido: () => {
      const l = lei(), b = l.blocos.find((x) => x.id === V.fila[V.pos]), arts = visiveis(l, b);
      V.palFeitas += palDe(l, b); V.feitos++;
      marcaLido(l, arts, b.id);
      if (V.meta && V.feitos >= V.meta) return vai("fim", { feitos: V.feitos });
      if (V.pos + 1 >= V.fila.length) return vai(V.meta || V.feitos > 1 ? "fim" : "lei", { feitos: V.feitos });
      V.pos++; V.so = ""; redesenha(); window.scrollTo(0, 0);
    },
    lidolista: () => { const l = lei(); marcaLido(l, V.ids.filter((a) => !pref.cobrados || cobrado(l, a))); toast("Artigos marcados como lidos."); vai("lei"); },
    conferir: async (b) => {
      const l = lei(); b.disabled = true; b.lastChild.textContent = " Conferindo…";
      try { const r = await chama("conferir", l); toast(r.mudou ? `O texto mudou em ${r.mudou} ${r.mudou === 1 ? "artigo" : "artigos"}.` : "Tudo igual ao Planalto."); db.syncNow?.(); }
      catch (e) { toast(e.message); }
      if (b.isConnected) { b.disabled = false; b.lastChild.textContent = " Conferir agora"; }
    },
    aplicar: async (b) => {
      const l = lei(); b.disabled = true; b.textContent = "Atualizando…";
      try {
        guardaParaAjuste(l);
        await chama("aplicar", l);
        const q = await db.collection(`leis/${l.id}/partes`).get();
        const res = ajustaGrifos(l, q.docs.map((d) => d.data()));
        S.partes[l.id] = null; carregando[l.id] = null; S.avisos[l.id] = null;
        db.syncNow?.(); toast(res?.mexidos ? "Texto atualizado, com os grifos ajustados ao novo texto." : "Texto atualizado. Seus grifos continuam no lugar."); vai("lei");
      } catch (e) { toast(e.message); if (b.isConnected) { b.disabled = false; b.textContent = "Atualizar o texto"; } }
    },
  };
  /* Depois de trocar o texto oficial, os grifos acompanham o que continuou na lei:
     - texto igual: nada muda;
     - parte alterada: sai só o grifo das palavras que deixaram de existir, o resto continua marcado;
     - dispositivo que mudou de número (ex.: inciso V virou VI): o grifo vai junto;
     - só perde o grifo o que foi revogado ou totalmente reescrito, e mesmo assim o trecho fica listado na página da lei. */
  const palavras = (t) => [...t.matchAll(/[\p{L}\p{N}ºª°§%]+|[^\s\p{L}\p{N}]/gu)].map((m) => ({ w: m[0].toLowerCase(), s: m.index, e: m.index + m[0].length }));
  function alinha(A, B) { // maior sequência comum de palavras: índice antigo -> índice novo
    const n = A.length, m = B.length, T = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1)), par = new Map();
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i][j] = A[i].w === B[j].w ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
    for (let i = 0, j = 0; i < n && j < m;) if (A[i].w === B[j].w && T[i][j] === T[i + 1][j + 1] + 1) par.set(i++, j++); else if (T[i + 1][j] >= T[i][j + 1]) i++; else j++;
    return par;
  }
  const parecido = (a, b) => { const A = palavras(a), B = palavras(b); return A.length + B.length ? (2 * alinha(A, B).size) / (A.length + B.length) : 1; };
  // trechos do grifo [s,e) do texto antigo que continuam no texto novo
  function transporta(velho, novo, s, e) {
    if (velho === novo) return [[s, e]];
    const A = palavras(velho), B = palavras(novo), par = alinha(A, B), dentro = [], out = [];
    A.forEach((x, i) => { if (x.e > s && x.s < e) dentro.push(i); });
    let c = null;
    for (const i of dentro) {
      const k = par.get(i); if (k === undefined) continue;
      const ini = B[k].s + Math.max(0, s - A[i].s), fim = B[k].e - Math.max(0, A[i].e - e);
      if (c && k === c.k + 1) { c.e = fim; c.k = k; c.n++; c.forte ||= A[i].w.length > 3 || /\d/.test(A[i].w); }
      else { c = { s: ini, e: fim, k, n: 1, forte: A[i].w.length > 3 || /\d/.test(A[i].w) }; out.push(c); }
    }
    // palavras soltas que só coincidem por acaso ("de", "a", "tributo") não contam como trecho mantido
    return out.filter((x) => (x.n >= 3 && x.forte) || x.n * 2 >= dentro.length).map((x) => [x.s, x.e]);
  }
  // antes: { dispositivo: [artigo, texto] } do texto antigo; novo: { dispositivo: [artigo, texto] } do texto novo
  function reposiciona(l, antes, novo) {
    const atual = S.grifos[l.id] || {}, dest = {}, perd = [], porArt = {}; let mexidos = 0;
    for (const [d, [a, t]] of Object.entries(novo)) (porArt[a] ||= []).push([d, t]);
    const destino = {};
    // Onde está agora o dispositivo antigo? Um vizinho que já existia com aquele texto não serve
    // (incisos parecidos: se o II foi revogado, o grifo dele não pode pular para o III).
    const acha = (d, art, velho) => {
      if (destino[d] !== undefined) return destino[d];
      const n = novo[d], irmaos = (porArt[art] || []).filter(([x, t]) => x !== d && antes[x]?.[1] !== t);
      if (n && n[1] === velho) return (destino[d] = d);
      const igual = irmaos.find(([, t]) => t === velho); if (igual) return (destino[d] = igual[0]); // só mudou de número
      let melhor = null, nota = 0.6;
      if (n) { const p = parecido(velho, n[1]); if (p >= nota) { melhor = d; nota = p; } }
      for (const [x, t] of irmaos) { const p = parecido(velho, t); if (p > nota && p > (antes[x] ? parecido(antes[x][1], t) : 0)) { melhor = x; nota = p; } }
      if (!melhor) melhor = Object.keys(novo).find((x) => novo[x][1] === velho && antes[x]?.[1] !== velho) || null; // foi para outro artigo
      if (!melhor && n && transporta(velho, n[1], 0, velho.length).length) melhor = d; // muito alterado, mas ainda com trechos em comum
      return (destino[d] = melhor);
    };
    for (const [art, g] of Object.entries(atual)) for (const [d, rs] of Object.entries(g)) for (const r of rs) {
      const velho = antes[d]?.[1] ?? null, para = velho === null ? (novo[d] ? d : null) : acha(d, art, velho);
      const t = para ? novo[para][1] : "";
      let ts = [];
      if (para && velho !== null) ts = transporta(velho, t, r[0], r[1]);
      else if (para) { const i = t.slice(r[0], r[1]) === r[4] ? r[0] : t.indexOf(r[4] || "\u0000"); if (i >= 0) ts = [[i, i + r[4].length]]; }
      if (!ts.length) { perd.push({ art, r: antes[d]?.[2] || art, q: r[4] || "", m: novo[d] ? "trecho reescrito" : "revogado" }); mexidos++; continue; }
      if (ts.length > 1 || para !== d || t.slice(ts[0][0], ts[0][1]) !== r[4]) mexidos++;
      const dg = ((dest[novo[para][0]] ||= {})[para] ||= []);
      for (const [a, b] of ts) dg.push([a, b, r[2], r[3], t.slice(a, b)]);
    }
    const mapa = {};
    for (const art of new Set([...Object.keys(atual), ...Object.keys(dest)])) {
      const n = Object.fromEntries(Object.entries(dest[art] || {}).map(([d, rs]) => [d, rs.sort((x, y) => x[0] - y[0])]));
      if (JSON.stringify(n) !== JSON.stringify(atual[art] || {})) mapa[art] = n;
    }
    if (Object.keys(mapa).length) gravaGrifos(l.id, mapa);
    return { perd, mexidos };
  }
  const rotulo = (a, x) => [a.r, ...a.d.slice(1).filter((y) => y.r && (x.id === y.id || x.id.startsWith(y.id + "-"))).map((y) => y.r.replace(/ –$|\.$|\)$/, ""))].join(", ");
  const textos = (partes, rot) => { const m = {}; for (const p of partes) for (const a of p.arts) for (const x of a.d || []) m[x.id] = rot ? [a.id, x.t, rotulo(a, x)] : [a.id, x.t]; return m; };
  // O texto antigo dos trechos grifados fica guardado até o ajuste terminar: se o app fechar no meio, ele continua ao reabrir
  function guardaParaAjuste(l) {
    const P = S.partes[l.id]; if (!P) throw new Error("O texto ainda está abrindo. Tente de novo em instantes.");
    const todos = textos(Object.values(P.p), true), t = {};
    for (const [d, x] of Object.entries(todos)) if (S.grifos[l.id]?.[x[0]]) t[d] = x;
    if (Object.keys(t).length) gravaProg(l.id, { ...prog(l.id), ajuste: { v: versao(l), t } });
  }
  function ajustaGrifos(l, partesNovas) {
    const p = prog(l.id); if (!p.ajuste) return null;
    const res = reposiciona(l, p.ajuste.t, textos(partesNovas)), n = { ...p, perdidos: [...(p.perdidos || []), ...res.perd] };
    delete n.ajuste; if (!n.perdidos.length) delete n.perdidos;
    gravaProg(l.id, n); return res;
  }

  function cliques(e) {
    const m = e.target.closest("mark");
    if (m) {
      const t = Date.now(), g = m.dataset.g, duplo = ultClique.g === g && (e.detail >= 2 || t - ultClique.t < 450);
      ultClique = { t: duplo ? 0 : t, g: duplo ? "" : g };
      if (duplo || (caneta() === "x" && !temSelecao())) { clearTimeout(espera); apagaGrupo(g); }
      return;
    }
    ultClique = { t: 0, g: "" };
    const b = e.target.closest("[data-a]"); if (b && raiz.contains(b) && !b.disabled) A[b.dataset.a]?.(b);
  }
  function envia(e) {
    if (e.target.dataset.f !== "ir") return; e.preventDefault();
    const l = lei(), v = e.target.querySelector("input").value.trim().toUpperCase().replace(/^ART\.?\s*/, "").replace(/[º°\s.]/g, ""), er = raiz.querySelector("#ls-ir-erro");
    const id = "art-" + v.replace("-", ""), b = l.blocos.find((x) => x.arts.includes(id));
    if (!v || !b) { er.textContent = v ? `O art. ${v} não está em vigor no ${l.sigla} ou não existe.` : "Digite o número do artigo."; return; }
    if (pref.cobrados && !cobrado(l, id)) { pref.cobrados = false; salvaPref(); }
    abreBloco(l, b.id, id);
  }
  function alturaMenu() { const n = document.querySelector("nav"); raiz?.style.setProperty("--ls-topo", (n ? Math.round(n.getBoundingClientRect().height) : 0) + "px"); }
  window.addEventListener("resize", alturaMenu);

  function peloEndereco() {
    const m = /^#lei=([\w-]+)(?:&topico=([\w-]+))?$/.exec(location.hash); if (!m || !raiz) return false;
    const l = lei(m[1]); if (!l) return false;
    history.replaceState(null, "", location.pathname + location.search);
    if (m[2] && l.topicos?.[m[2]]) { const t = l.topicos[m[2]]; vai("lista", { lei: l.id, ids: t, titulo: `${l.sigla} deste tópico` }); } else vai("lei", { lei: l.id });
    return true;
  }
  window.addEventListener("hashchange", peloEndereco);
  window.addEventListener("estudai:leis", () => { if (raiz) vai("home"); });

  window.estudaiLeiSeca = {
    montar(el) {
      raiz = el; el.classList.add("ls"); el.addEventListener("click", cliques); el.addEventListener("submit", envia);
      liga(); if (!peloEndereco()) { redesenha(); window.scrollTo(0, V.scroll || 0); }
      const tira = () => { if (/^#lei=/.test(location.hash) && S.pronto) { peloEndereco(); ouvintes.delete(tira); } }; ouvintes.add(tira);
      const ro = typeof ResizeObserver !== "undefined" && document.querySelector("nav") ? new ResizeObserver(alturaMenu) : null; ro?.observe(document.querySelector("nav"));
      return () => { V.scroll = window.scrollY; ouvintes.delete(tira); ro?.disconnect(); fechaPaleta(); el.removeEventListener("click", cliques); el.removeEventListener("submit", envia); if (raiz === el) raiz = null; };
    },
    assinar(f) { ouvintes.add(f); liga(); return () => ouvintes.delete(f); },
    doTopico(id) { for (const l of S.leis) if (l.topicos?.[id]?.length) return { lei: l.id, sigla: l.sigla, n: l.topicos[id].length }; return null; },
  };

  /* ---------------- aparência ---------------- */
  const css = document.createElement("style"); css.id = "estudai-leiseca";
  css.textContent = `
.ls{color:#e4e4e7;font-family:"Open Sans",system-ui,sans-serif}
.ls *{box-sizing:border-box}.ls button{font-family:inherit}
.ls [hidden]{display:none!important}
.ls-wrap{max-width:1152px;margin:0 auto;padding:24px 16px 72px}
.ls-ler{max-width:860px}
@media(min-width:768px){.ls-wrap{padding:40px 24px 80px}}
.ls-vazio{color:#a1a1aa;font-size:14px;text-align:center;padding:56px 16px}
.ls-cab{margin-bottom:22px}.ls-cab h2{font-size:28px;font-weight:900;color:#fff;letter-spacing:-.02em;line-height:1.15;margin:0}
.ls-cab p{color:#a1a1aa;font-size:14px;margin:6px 0 0;line-height:1.5}
.ls-cab-ler{margin-bottom:14px}.ls-cab-ler h2{font-size:22px}
.ls-card{background:#141416;border:1px solid rgba(255,255,255,.07);border-radius:16px;padding:18px}
.ls-linha{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.ls-entre{justify-content:space-between;gap:16px}.ls-centro{justify-content:center}.ls-dir{margin-left:auto}
.ls-cresce{flex:1;min-width:0}
.ls-mini{font-size:12px;font-weight:700;color:#a1a1aa}.ls-ceu{color:#38bdf8}
.ls-h2{font-size:20px;font-weight:800;color:#fff;line-height:1.3;margin-top:2px}.ls-h3{font-size:17px;font-weight:800;color:#fff;line-height:1.3}
.ls-sub{font-size:13px;color:#a1a1aa;line-height:1.5;font-weight:400}
.ls-prox{margin-bottom:22px}.ls-tempo{margin-top:16px}
.ls-btn,.ls-chip,.ls-ico,.ls-cor{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:42px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:#1c1c1f;color:#e4e4e7;font-size:13px;font-weight:700;cursor:pointer;padding:0 15px;transition:background .15s,border-color .15s;touch-action:manipulation}
.ls-btn:hover,.ls-chip:hover,.ls-ico:hover,.ls-cor:hover{border-color:rgba(255,255,255,.3)}
.ls button:focus-visible,.ls a:focus-visible,.ls input:focus-visible,.ls-paleta button:focus-visible,.ls-toast button:focus-visible{outline:2px solid #818cf8;outline-offset:2px}
.ls-prim{background:#fff;color:#09090b;border-color:#fff;font-weight:800}.ls-prim:hover{background:#e4e4e7}
.ls-btn:disabled{opacity:.6;cursor:default}
.ls-chip{min-height:38px;border-radius:999px;padding:0 13px;font-weight:600;color:#a1a1aa;background:transparent}
.ls-chip[aria-pressed=true]{background:rgba(129,140,248,.16);border-color:rgba(129,140,248,.5);color:#c7d2fe}
.ls-ico,.ls-cor{width:40px;min-height:40px;padding:0;color:#a1a1aa}
.ls-ico[aria-pressed=true],.ls-cor[aria-pressed=true]{background:rgba(255,255,255,.12);border-color:#e4e4e7;color:#fff}
.ls-cor i{width:18px;height:18px;border-radius:50%;display:block}
i[data-c=a]{background:#facc15}i[data-c=v]{background:#4ade80}i[data-c=r]{background:#f87171}
.ls-grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:16px}
.ls-lei{display:flex;flex-direction:column;gap:4px;text-align:left;cursor:pointer;color:inherit;transition:border-color .15s}.ls-lei:hover{border-color:rgba(255,255,255,.22)}
.ls-barra{display:block;height:6px;border-radius:9px;background:#27272a;overflow:hidden;margin-top:8px}.ls-barra i{display:block;height:100%;background:#818cf8}
.ls-alerta{display:flex;align-items:center;gap:6px;color:#fbbf24;font-size:13px;font-weight:700;margin-top:8px}
.ls-voltar{display:inline-flex;align-items:center;gap:4px;background:none;border:0;color:#a1a1aa;font-size:14px;cursor:pointer;padding:8px 8px 8px 0;margin-bottom:4px}.ls-voltar:hover{color:#fff}
.ls-faixa{display:flex;align-items:center;gap:14px;flex-wrap:wrap;border-color:rgba(251,191,36,.4);margin-bottom:16px;font-size:14px}
.ls-ir{display:flex;align-items:center;gap:8px;margin-left:auto;font-size:13px;color:#a1a1aa}
.ls-ir input{width:84px;height:38px;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:#0a0a0a;color:#fff;padding:0 10px;font-size:16px}
.ls-erro{color:#f87171;font-size:13px;margin:8px 0 0;min-height:18px}
.ls-sumario{list-style:none;margin:6px 0 0;padding:0;border-top:1px solid rgba(255,255,255,.07)}
.ls-sumario li{border-bottom:1px solid rgba(255,255,255,.07)}
.ls-sumario button{width:100%;display:flex;align-items:center;gap:12px;text-align:left;background:none;border:0;color:inherit;cursor:pointer;padding:13px 6px;touch-action:manipulation}.ls-sumario button:hover{background:rgba(255,255,255,.03)}
.ls-marca{width:22px;height:22px;border-radius:50%;border:1.5px solid #3f3f46;flex:none;display:flex;align-items:center;justify-content:center}.lido .ls-marca{background:#10b981;border-color:#10b981;color:#052e1b}
.ls-rot{display:block;font-size:15px;font-weight:700;color:#fff}.ls-tit{display:block;font-size:13px;color:#a1a1aa;line-height:1.45}
.ls-info{display:flex;align-items:center;gap:12px;font-size:12px;color:#a1a1aa;flex:none}.ls-info span{display:inline-flex;align-items:center;gap:4px}.ls-info svg{width:13px;height:13px}.ls-amb{color:#fbbf24}
.ls-rodape{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;color:#a1a1aa;font-size:12px;margin-top:22px;line-height:1.6}
.ls-link{display:inline-flex;align-items:center;gap:6px;background:none;border:0;color:#93c5fd;font-size:13px;cursor:pointer;padding:6px 8px;text-decoration:none}.ls-link:hover{text-decoration:underline}
.ls-ferr{position:sticky;top:var(--ls-topo,0);z-index:30;display:flex;align-items:center;gap:8px 16px;flex-wrap:wrap;background:#0b0b0c;border:1px solid rgba(255,255,255,.09);border-radius:14px;padding:8px 10px;margin-bottom:18px;box-shadow:0 0 0 6px #050505}
.ls-texto{font-size:var(--ls-f,17px);line-height:1.85;color:#e4e4e7;-webkit-user-select:text;user-select:text;touch-action:manipulation;-webkit-touch-callout:default;overflow-wrap:break-word}
.ls-art{padding:4px 0 14px;scroll-margin-top:calc(var(--ls-topo,0px) + 76px)}
.ls-texto .ls-div{font-size:.82em;font-weight:700;color:#d4d4d8;margin:14px 0 8px;line-height:1.5;-webkit-user-select:none;user-select:none}.ls-div span{color:#818cf8;margin-right:.55em}
.ls-div.n0,.ls-div.n1{font-size:.95em;color:#fff}
.ls-d{margin:0 0 .75em}.ls-d b{color:#a5b4fc;font-weight:700;margin-right:.4em;-webkit-user-select:none;user-select:none}
.ls-d.cap>b{color:#fff}.ls-d.inc{padding-left:1.4em}.ls-d.ali{padding-left:2.6em}.ls-d.ite{padding-left:3.6em}.ls-d.txt{padding-left:1.4em;color:#d4d4d8}
.ls-tab{display:flex;justify-content:space-between;gap:16px;font-size:.88em;color:#d4d4d8;border-bottom:1px solid rgba(255,255,255,.06);padding:3px 0;margin-left:1.4em;max-width:520px;line-height:1.6}
.ls-nota{font-size:.7em;color:#8b8b94;margin-left:.6em;font-weight:400;-webkit-user-select:none;user-select:none}.ls-nota.novo{color:#d6a544}
.sem-notas .ls-nota{display:none}
.ls-vig{font-size:.7em;color:#fbbf24;border:1px solid rgba(251,191,36,.4);border-radius:6px;padding:1px 6px;margin-left:.6em}
.ls-rev{font-size:.76em;color:#8b8b94;border-top:1px dashed rgba(255,255,255,.12);padding-top:7px;margin:0}
.ls-est{display:inline-flex;align-items:center;gap:4px;vertical-align:middle;background:none;border:0;color:#52525b;cursor:pointer;padding:6px;margin:-6px 0 -4px -4px;font-size:12px;line-height:1;-webkit-user-select:none;user-select:none;touch-action:manipulation}.ls-est:hover{color:#a1a1aa}
.ls-est[aria-pressed=true]{color:#fbbf24}.ls-est[aria-pressed=true] path{fill:currentColor}
.ls-texto mark{color:inherit;border-radius:3px;padding:.12em 0;cursor:pointer;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.ls-texto mark[data-c=a]{background:rgba(250,204,21,.36)}.ls-texto mark[data-c=v]{background:rgba(74,222,128,.32)}.ls-texto mark[data-c=r]{background:rgba(248,113,113,.4)}
.ls-texto ::selection{background:rgba(129,140,248,.55);color:#fff}
.ls-pisca{animation:lsp 1.8s ease-out}@keyframes lsp{0%,30%{background:rgba(129,140,248,.16)}100%{background:transparent}}
@media(prefers-reduced-motion:reduce){.ls-pisca{animation:none}}
.ls-pe{display:flex;align-items:center;justify-content:space-between;gap:12px;border-top:1px solid rgba(255,255,255,.08);padding-top:18px;margin-top:10px}
.ls-fim{text-align:center;padding:40px 20px}.ls-fim .ls-linha{margin-top:20px}
.ls-mud{margin-bottom:14px}.ls-mud .ls-mini{margin-top:12px}.ls-antes{white-space:pre-line;font-size:14px;line-height:1.7;color:#d4d4d8;margin-top:4px}
.ls-antes del{background:rgba(248,113,113,.25);text-decoration:line-through}.ls-antes ins{background:rgba(74,222,128,.22);text-decoration:none}
.ls-paleta,.ls-toast{position:fixed;left:50%;transform:translateX(-50%);bottom:max(20px,env(safe-area-inset-bottom));z-index:9000;display:flex;align-items:center;gap:8px;background:#27272a;border:1px solid rgba(255,255,255,.16);border-radius:999px;padding:7px 10px 7px 18px;color:#fff;font:600 13px "Open Sans",system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.5);max-width:calc(100vw - 24px)}
.ls-toast{padding:12px 18px;z-index:9001}.ls-toast button{background:none;border:0;color:#a5b4fc;font:800 13px "Open Sans",sans-serif;cursor:pointer;padding:4px 8px;margin:-4px -6px -4px 6px}
.ls-tbtn{display:inline-flex;align-items:center;height:36px;padding:0 16px;margin-right:8px;border-radius:999px;font-size:10px;font-weight:900;letter-spacing:.1em;border:1px solid rgba(251,191,36,.3);background:rgba(251,191,36,.1);color:#fbbf24;cursor:pointer;white-space:nowrap}.ls-tbtn:hover{background:rgba(251,191,36,.2);border-color:rgba(251,191,36,.5)}
@media(max-width:640px){.ls-ir{margin-left:0}.ls-info{gap:8px}.ls-dir{margin-left:0}.ls-d.inc{padding-left:.9em}.ls-d.ali{padding-left:1.7em}.ls-prim{flex:1}.ls-entre .ls-prim{flex:none;width:100%}.ls-ferr{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;gap:8px}.ls-ferr .ls-linha{flex-wrap:nowrap;flex:none}.ls-ferr .ls-chip{padding:0 11px;font-size:12px;white-space:nowrap}}
`;
  document.head.append(css);
})();
