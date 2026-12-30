// Monta os documentos da aba Lei Seca a partir do HTML e compara versões (sem acesso à rede ou ao banco).
import { analisa, blocos, textoArt } from "./parser.js";

export function montar(html, meta) {
  const { arts, descartes } = analisa(html);
  const bs = blocos(arts);
  const vis = arts.filter((a) => !a.rev);
  const existe = new Set(vis.map((a) => a.id));
  // tópicos do Gerenciador de Estudos: { id: [[de, ate], ...] } -> { id: [artigos] }
  const topicos = {};
  for (const [t, fx] of Object.entries(meta.topicos || {})) {
    const l = vis.filter((a) => { const k = parseInt(a.id.slice(4), 10); return fx.some(([de, ate]) => k >= de && k <= ate); }).map((a) => a.id);
    if (l.length) topicos[t] = l;
  }
  const indice = {
    ...meta,
    cobrados: (meta.cobrados || []).map((n) => "art-" + String(n).replace("-", "")).filter((x) => existe.has(x)),
    topicos,
    totalArts: vis.length,
    palavras: bs.reduce((n, b) => n + b.pal, 0),
    blocos: bs.map((b) => ({ id: b.id, rot: b.rot, tit: b.tit, sup: b.sup, pal: b.pal, arts: b.arts.filter((a) => !a.rev).map((a) => a.id) })),
  };
  const partes = Object.fromEntries(bs.map((b, i) => [b.id, { ordem: i, arts: b.arts }]));
  return { indice, partes, descartes };
}

const mapa = (partes) => {
  const m = new Map();
  for (const p of Object.values(partes).sort((a, b) => a.ordem - b.ordem)) for (const a of p.arts) m.set(a.id, a);
  return m;
};

// Diferenças de TEXTO entre duas versões (notas e títulos não contam)
export function compara(antes, depois) {
  const A = mapa(antes), B = mapa(depois), out = [];
  const rot = (a) => a.r || a.rev;
  for (const [id, b] of B) {
    const a = A.get(id);
    if (!a) out.push({ id, r: rot(b), tipo: b.rev ? "revogado" : "incluído", antes: "", depois: textoArt(b) });
    else if (textoArt(a) !== textoArt(b)) out.push({ id, r: rot(b), tipo: b.rev && !a.rev ? "revogado" : "alterado", antes: textoArt(a), depois: textoArt(b) });
  }
  for (const [id, a] of A) if (!B.has(id)) out.push({ id, r: rot(a), tipo: "saiu do texto", antes: textoArt(a), depois: "" });
  return out;
}
