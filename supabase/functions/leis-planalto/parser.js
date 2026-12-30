// Limpeza do texto compilado do Planalto para a aba Lei Seca.
// Entrada: HTML da página. Saída: lista de artigos com dispositivos (caput, §, inciso, alínea),
// notas de alteração separadas do texto, e um relatório do que foi descartado.
// Sem dependências: roda igual na função do Supabase (Deno) e nos testes (Node).

/* ---------- 1. HTML -> parágrafos ---------- */
const ENT = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', ordm: "º", ordf: "ª", sect: "§", ndash: "–", mdash: "—", deg: "°",
  laquo: "«", raquo: "»", middot: "·", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", hellip: "…", shy: "" };
"Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml"
  .split(" ").forEach((n, i) => { ENT[n] = String.fromCharCode(192 + i); });
const W1252 = { 128: "€", 130: "‚", 132: "„", 133: "…", 145: "‘", 146: "’", 147: "“", 148: "”", 149: "•", 150: "–", 151: "—", 153: "™" };

function entidades(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);?/gi, (m, k) => {
    if (k[0] === "#") {
      const n = /^#x/i.test(k) ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
      return W1252[n] || (n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " ");
    }
    return ENT[k] ?? ENT[k.toLowerCase()] ?? m;
  }).replace(/[\u0080-\u009f]/g, (c) => W1252[c.charCodeAt(0)] || " ");
}

export function paragrafos(html) {
  html = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|head|title)\b[\s\S]*?<\/\1>/gi, "").replace(/<!\[[^>]*>/g, "");
  const out = [];
  let cur = null, risco = 0, sup = 0, tab = 0, linha = 0;
  const pilha = [];
  const novo = (al = "") => { if (cur && (cur.t.trim() || cur.riscado.trim())) out.push(cur); cur = { t: "", riscado: "", al, tab, linha }; };
  novo();
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>|([^<]+)|</g;
  let m;
  while ((m = re.exec(html))) {
    if (m[4] !== undefined || m[0] === "<") {
      const x = entidades(m[4] ?? "<").replace(/\s+/g, " ");
      if (risco > 0) cur.riscado += x;
      else cur.t += sup ? x.replace(/^\s*o\s*$/, "º").replace(/^\s*a\s*$/, "ª") : x;
      continue;
    }
    const fecha = !!m[1], tag = m[2].toLowerCase(), at = m[3] || "";
    if (/^(p|div|center|td|th|tr|table|blockquote|li|h[1-6])$/.test(tag)) {
      if (tag === "table") tab = Math.max(0, tab + (fecha ? -1 : 1));
      if (tag === "tr" && !fecha) linha++;
      const al = (/align\s*=\s*["']?(\w+)/i.exec(at) || /text-align\s*:\s*(\w+)/i.exec(at) || [])[1] || "";
      novo(fecha ? "" : al.toLowerCase());
    } else if (tag === "br") { if (risco > 0) cur.riscado += " "; else cur.t += "\n"; }
    else if (tag === "sup") sup = Math.max(0, sup + (fecha ? -1 : 1));
    else if (tag === "strike" || tag === "s" || tag === "del") risco = Math.max(0, risco + (fecha ? -1 : 1));
    else if (tag === "span" || tag === "font") {
      if (!fecha) { const l = /line-through/i.test(at); pilha.push([tag, l]); if (l) risco++; }
      else for (let i = pilha.length - 1; i >= 0; i--) if (pilha[i][0] === tag) { if (pilha[i][1]) risco = Math.max(0, risco - 1); pilha.splice(i, 1); break; }
    }
  }
  novo();
  const lim = (s) => s.replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n").trim();
  return out.map((p) => ({ ...p, t: lim(p.t), riscado: lim(p.riscado) })).filter((p) => p.t || p.riscado);
}

/* ---------- 2. Notas de alteração ---------- */
const NOTA = /^\s*(Reda[çc][ãa]o dada|(Artigo|Par[áa]grafo( [úu]nico)?|Inciso|Al[íi]nea|Cap[íi]tulo|Se[çc][ãa]o|T[íi]tulo|Caput|Item)?\s*(inclu[íi]d|acrescid|acrescentad|renumerad|revogad)|Vide\b|Vig[êe]ncia|Produ[çc][ãa]o de efeito|Regulament|Suspens[ao] a|Express[ãa]o|Promulga|Convers|VETAD|Parte mantida|Parte vetada|Rejei|Restabelec|Transformad|Prazo)/i;

function abrevia(n) {
  return n.replace(/\s+/g, " ").trim()
    .replace(/\bAto Complementar\s*n?[ºo°.]*\s*(?=\d)/gi, "Ato Compl. ")
    .replace(/\b(Lei Complementar|Lcp|LCp|LCP|Complementar)\s*n?[ºo°.]*\s*(?=\d)/g, "LC ")
    .replace(/\bEmenda Constitucional\s*n?[ºo°.]*\s*(?=\d)/gi, "EC ")
    .replace(/\bMedida Provis[óo]ria\s*n?[ºo°.]*\s*(?=\d)/gi, "MP ")
    .replace(/\bDecreto[- ]lei\s*n?[ºo°.]*\s*(?=\d)/gi, "DL ")
    .replace(/\bDecreto\s*n[ºo°.]*\s*(?=\d)/gi, "Decreto ")
    .replace(/\bLei\s*n[ºo°.]*\s*(?=\d)/gi, "Lei ")
    .replace(/,?\s+de\s+(?:\d{1,2}[ºo°]?\s*(?:de\s+\w+\s+de|[./]\d{1,2}[./])\s*)?(\d{4})\b/g, "/$1")
    .replace(/^(.)/, (c) => c.toUpperCase());
}

// Separa as notas do texto. Devolve { t, n:[{t,rec}], fim } (fim = revogado/vetado/suspenso)
export function separaNotas(txt, anoRecente = 2025) {
  const n = [];
  let fim = "";
  const guarda = (c) => {
    c = c.replace(/^\(|\)$/g, "").trim().replace(/[.;,]$/, "");
    if (/^VETAD/i.test(c)) { fim ||= "vetado"; return; }
    if (/revogad/i.test(c)) fim ||= "revogado";
    if (/^Suspens/i.test(c)) fim ||= "suspenso";
    const t = abrevia(c);
    const ano = Math.max(0, ...[...t.matchAll(/\/(\d{4})\b/g)].map((x) => +x[1]));
    n.push(ano >= anoRecente ? { t, rec: 1 } : { t });
  };
  let t = txt.replace(/\(([^()]*(?:\([^()]*\)[^()]*)*)(\)|$)/g, (m, c) => { if (NOTA.test(c)) { guarda(c); return " "; } return m; });
  t = t.replace(/\s(Produção de efeitos?|Vigência)\s*\.?\s*$/i, (m, c) => { guarda(c); return ""; });
  t = t.replace(/\s+/g, " ").replace(/\s+([.;,:])/g, "$1").trim();
  if (!t.replace(/[\s.;,:–—-]/g, "")) t = "";
  return { t, n, fim };
}

/* ---------- 3. Parágrafos -> artigos ---------- */
const R = {
  art: /^Art\.?\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:\s?[º°]|o(?=[\s.\-–]))?(-[A-Z]{1,2}(?=[\s.–-]|$))?\s*[.\-–]*\s*/,
  arts: /^Arts\.?\s*(\d+)[º°o]?\s*(a|e)\s*(\d+)[º°o]?/i,
  par: /^§\s*(\d+)(?:\s?[º°]|o(?=[\s.\-–]))?(-[A-Z](?=[\s.–-]))?\s*[.\-–]*\s*/,
  uni: /^Par[áa]grafo\s+[úu]nico\s*[.\-–]*\s*/i,
  inc: /^([IVXLCDM]+)(-[A-Z])?\s*[-–—.]\s*/,
  ali: /^([a-z]{1,2})\)\s*/,
  ite: /^(\d{1,2})\s*[.)\-–]\s+/,
  tit: /^(LIVRO|PARTE|T[ÍI]TULO|CAP[ÍI]TULO|SE[ÇC][ÃA]O|SUBSE[ÇC][ÃA]O)\s+((?:[IVXLCDM]+(?:-[A-Z])?|PRIMEIR[OA]|SEGUND[OA]|TERCEIR[OA]|QUART[OA]|[ÚU]NIC[OA]|GERAL|ESPECIAL))\b\.?\s*/i,
  sol: /^(DAS )?DISPOSI[ÇC](ÃO|ÕES) (PRELIMINAR|FINA|TRANSIT)/i,
};
const NIVEL = { PARTE: 0, LIVRO: 0, TITULO: 1, CAPITULO: 2, SECAO: 3, SUBSECAO: 4 };
const semAcento = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const caixa = (s) => (s === s.toUpperCase() && s.replace(/[^A-ZÀ-Ú]/g, "").length > 3 ? s.charAt(0) + s.slice(1).toLowerCase() : s);
const romano = (x) => { const v = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }; let n = 0; for (let i = 0; i < x.length; i++) n += v[x[i]] < (v[x[i + 1]] || 0) ? -v[x[i]] : v[x[i]]; return n; };
const rotuloArt = (n, s) => `Art. ${n}${+n.replace(/\./g, "") < 10 ? "º" : ""}${s || ""}`;

export function analisa(html, opc = {}) {
  const ps = paragrafos(html);
  const descartes = [], arts = [];
  // linhas: divide parágrafos com <br> quando cada linha é um dispositivo
  const linhas = [];
  for (const p of ps) {
    if (!p.t) { descartes.push({ motivo: "riscado", t: p.riscado }); continue; }
    if (p.riscado) descartes.push({ motivo: "trecho riscado", t: p.riscado });
    const ls = p.t.split("\n").filter(Boolean);
    const disp = (x) => R.art.test(x) || R.arts.test(x) || R.par.test(x) || R.uni.test(x) || R.inc.test(x) || R.ali.test(x);
    let ac = [];
    for (const l of ls) { if (ac.length && disp(l)) { linhas.push({ ...p, t: ac.join(" ") }); ac = []; } ac.push(l); }
    if (ac.length) linhas.push({ ...p, t: ac.join(" ") });
  }
  const ini = linhas.findIndex((l) => R.art.test(l.t));
  let i0 = ini;
  while (i0 > 0 && !/decreta|sanciono|promulga|resolve/i.test(linhas[i0 - 1].t) && !linhas[i0 - 1].tab) i0--;

  let trilha = [], novos = [], art = null, pai = {}, esperaNome = null, usados = new Set();
  const poeTitulo = (nv, r, t, n) => { trilha = trilha.filter((x) => x.nv < nv); const h = { nv, r, t }; if (n.length) h.n = n; trilha.push(h); novos = novos.filter((x) => x.nv < nv || !x.t && !x.r); novos.push(h); return h; };
  const id = (base) => { let x = base, k = 2; while (usados.has(x)) x = `${base}~${k++}`; usados.add(x); return x; };
  const abre = (rot, idb) => { art = { id: idb, r: rot, d: [] }; if (novos.length) { art.h = novos.map((h) => h); novos = []; } art.tr = trilha.map((h) => h); arts.push(art); };
  const some = (motivo, t, ref) => descartes.push({ motivo, ref, t });

  for (let i = i0; i < linhas.length; i++) {
    const L = linhas[i];
    let t = L.t;
    if (/^Bras[íi]lia\s*,|^Este texto não substitui/i.test(t)) break;
    let m;
    // títulos
    if ((m = R.tit.exec(t)) && !L.tab && t.length < 400) {
      const tipo = semAcento(m[1]).toUpperCase();
      const s = separaNotas(t.slice(m[0].length));
      esperaNome = poeTitulo(NIVEL[tipo], `${caixa(m[1].toUpperCase())} ${/^[IVXLCDM]+(-[A-Z])?$/i.test(m[2]) ? m[2].toUpperCase() : caixa(m[2].toUpperCase()).toLowerCase()}`, caixa(s.t), s.n);
      if (s.t) esperaNome = null;
      continue;
    }
    if (esperaNome && !R.art.test(t) && !R.arts.test(t)) {
      const s = separaNotas(t);
      if (s.n.length) esperaNome.n = [...(esperaNome.n || []), ...s.n];
      if (s.t) { esperaNome.t = caixa(s.t); esperaNome = null; }
      continue;
    }
    if (R.sol.test(t) && t.length < 120 && !L.tab) { const s = separaNotas(t); poeTitulo(1, "", caixa(s.t), s.n); esperaNome = null; continue; }
    esperaNome = null;

    // "Arts. 52 a 58 (Revogados...)"
    if ((m = R.arts.exec(t))) {
      const s = separaNotas(t.slice(m[0].length));
      const idr = id(`art-${m[1]}-a-${m[3]}`);
      abre("", idr);
      art.rev = `Arts. ${m[1]} ${m[2].toLowerCase()} ${m[3]} ${s.fim === "vetado" ? "vetados" : "revogados"}`; art.n = s.n; art.faixa = [+m[1], +m[3]];
      some(s.fim || "faixa", t, art.rev); art = null; continue;
    }
    if (!L.tab && (m = R.art.exec(t))) {
      const num = m[1].replace(/\./g, ""), suf = m[2] || "";
      const s = separaNotas(t.slice(m[0].length));
      const rot = rotuloArt(m[1], suf), ida = id(`art-${num}${suf.replace("-", "")}`);
      abre(rot, ida); pai = { art: ida };
      if (!s.t || s.fim) {
        some(s.fim || "vazio", t, rot);
        art.rev = `${rot} ${s.fim || "sem texto"}`; art.n = s.n; art.faixa = [+num, +num];
        continue;
      }
      const d = { id: ida, k: "cap", r: rot, t: s.t }; if (s.n.length) d.n = s.n; art.d.push(d);
      continue;
    }
    if (!art) { some("fora de artigo", t); continue; }

    // tabela: uma linha por <tr>
    if (L.tab) {
      const cel = [L.t]; while (linhas[i + 1]?.tab && linhas[i + 1].linha === L.linha) cel.push(linhas[++i].t);
      const s = separaNotas(cel.map((c) => c.replace(/\s*\.{4,}[\s.]*/g, "")).join(" | "));
      const base = pai.ali || pai.inc || pai.par || pai.art;
      const d = { id: id(`${base}-t1`), k: "tab", r: "", t: s.t }; if (s.n.length) d.n = s.n; art.d.push(d);
      continue;
    }
    let k = "txt", r = "", resto = t, idd;
    const topo = pai.par || pai.art;
    if ((m = R.uni.exec(t))) { k = "par"; r = "Parágrafo único."; idd = `${pai.art}-pu`; }
    else if ((m = R.par.exec(t))) { k = "par"; r = `§ ${m[1]}${+m[1] < 10 ? "º" : ""}${m[2] || ""}${+m[1] < 10 ? "" : "."}`; idd = `${pai.art}-p${m[1]}${(m[2] || "").replace("-", "")}`; }
    else if ((m = R.inc.exec(t))) { k = "inc"; r = `${m[1]}${m[2] || ""} –`; idd = `${topo}-i${romano(m[1])}${(m[2] || "").replace("-", "")}`; }
    else if ((m = R.ali.exec(t))) { k = "ali"; r = `${m[1]})`; idd = `${pai.inc || topo}-${m[1]}`; }
    else if (pai.ali && (m = R.ite.exec(t))) { k = "ite"; r = `${m[1]}.`; idd = `${pai.ali}-${m[1]}`; }
    if (k !== "txt") resto = t.slice(m[0].length);
    if (/^§§/.test(t)) { const s = separaNotas(t.replace(/^§§[^(]*/, "")); if (s.fim || !s.t) { some(s.fim || "faixa", t, art.r); continue; } }
    const s = separaNotas(resto.replace(/\s*\.{4,}[\s.]*/g, " | "));
    // o "pai" muda mesmo quando o dispositivo sai, para não pendurar os filhos no lugar errado
    if (k === "par") pai = { art: pai.art, par: idd };
    if (k === "inc") pai = { art: pai.art, par: pai.par, inc: idd };
    if (k === "ali") pai = { ...pai, ali: idd };
    if (!s.t || s.fim) {
      if (k === "txt" && !s.t && !s.fim) { const u = art.d[art.d.length - 1]; if (u && s.n.length) u.n = [...(u.n || []), ...s.n]; continue; }
      some(s.fim || "vazio", t, `${art.r}${r ? ", " + r : ""}`); continue;
    }
    if (k === "txt") idd = `${pai.ali || pai.inc || pai.par || pai.art}-t1`;
    const d = { id: id(idd), k, r, t: s.t }; if (s.n.length) d.n = s.n;
    art.d.push(d);
  }
  if (novos.length) some("título sem artigo", novos.map((h) => `${h.r} ${h.t}`).join(" / "));

  // junta artigos revogados vizinhos numa linha só (ex.: "Arts. 86 e 87 revogados")
  const saida = [];
  for (const a of arts) {
    const u = saida[saida.length - 1];
    if (a.rev && !a.h && u?.rev && u.faixa && a.faixa && a.faixa[0] === u.faixa[1] + 1 && /revogad/.test(a.rev) && /revogad/.test(u.rev)) {
      u.faixa = [u.faixa[0], a.faixa[1]];
      u.rev = `Arts. ${u.faixa[0]} ${u.faixa[1] - u.faixa[0] === 1 ? "e" : "a"} ${u.faixa[1]} revogados`;
      continue;
    }
    saida.push(a);
  }
  return { arts: saida, descartes };
}

/* ---------- 4. Blocos de leitura ---------- */
const palavras = (a) => (a.d || []).reduce((n, d) => n + d.t.split(/\s+/).length, 0);

const GENERICO = /^Disposi[çc](ão|ões) (gera|prelimina)/i;

export function blocos(arts, { alvo = 620, minimo = 330, maximo = 900, sobra = 150 } = {}) {
  let out = [];
  let b = null;
  const fecha = () => { if (b && b.arts.length) out.push(b); b = null; };
  for (const a of arts) {
    const p = palavras(a), nv = a.h ? Math.min(...a.h.map((h) => h.nv)) : 9;
    if (b && b.pal && (nv <= 1 || (nv <= 3 && b.pal >= minimo) || b.pal >= alvo || b.pal + p > maximo)) fecha();
    b ||= { arts: [], pal: 0 };
    b.arts.push(a); b.pal += p;
  }
  fecha();
  // sobras muito curtas entram no bloco vizinho
  for (let i = out.length - 1; i > 0; i--) if (out[i].pal < sobra) { out[i - 1].arts.push(...out[i].arts); out[i - 1].pal += out[i].pal; out.splice(i, 1); }
  if (out.length > 1 && out[0].pal < sobra) { out[1].arts.unshift(...out[0].arts); out[1].pal += out[0].pal; out.shift(); }
  return out.map((x) => {
    const vis = x.arts.filter((a) => !a.rev);
    const nm = (a) => a.r.replace(/^Art\.\s*/, "");
    const de = nm(vis[0]), ate = nm(vis[vis.length - 1]);
    // assuntos do bloco: a divisão mais específica de cada artigo ("Disposições Gerais" vira o nome de cima)
    const assuntos = [];
    for (const a of vis) {
      const tr = (a.tr || []).filter((h) => h.t);
      let h = tr[tr.length - 1];
      if (h && GENERICO.test(h.t) && h.nv > 1 && tr.length > 1) h = tr[tr.length - 2];
      if (h && !assuntos.includes(h.t)) assuntos.push(h.t);
    }
    const tr0 = (vis[0].tr || []).filter((h) => h.t && !assuntos.includes(h.t));
    return { id: "b-" + vis[0].id, rot: de === ate ? `art. ${de}` : `arts. ${de} ${vis.length === 2 ? "e" : "a"} ${ate}`,
      tit: assuntos.join(" · "), sup: tr0.slice(-1).map((h) => h.t).join(""),
      pal: x.pal, arts: x.arts.map(({ tr, faixa, ...a }) => a) };
  });
}

// Texto puro de um artigo (sem notas), para comparar versões
export const textoArt = (a) => (a.rev ? "[" + a.rev + "]" : (a.d || []).map((d) => (d.r ? d.r + " " : "") + d.t).join("\n"));
