// Função "leis-planalto" do EstudAI: importa leis do site do Planalto e confere se o texto mudou.
// - importar / conferir_todas: só pelo agendamento interno (senha guardada no Vault);
// - conferir / aplicar: também pelo próprio usuário, logado no app.
// O texto nunca é trocado sozinho: a conferência só deixa um aviso; "aplicar" troca depois do ok.
import postgres from "npm:postgres@3.4.5";
import { compara, montar } from "./nucleo.js";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
const CORS = {
  "Access-Control-Allow-Origin": "https://hzeni.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });

async function quem(req: Request): Promise<{ interno: boolean; uid: string | null }> {
  const t = req.headers.get("x-leis-token") || "";
  if (t.length >= 32) {
    const [r] = await sql`select decrypted_secret = ${t} as ok from vault.decrypted_secrets where name = 'leis_token'`;
    if (r?.ok) return { interno: true, uid: null };
  }
  const auth = req.headers.get("authorization") || "";
  if (/^Bearer\s+\S+/i.test(auth)) {
    const r = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", {
      headers: { Authorization: auth, apikey: req.headers.get("apikey") || Deno.env.get("SUPABASE_ANON_KEY") || "" },
    });
    if (r.ok) { const u = await r.json(); if (u?.id) return { interno: false, uid: u.id }; } else await r.body?.cancel();
  }
  return { interno: false, uid: null };
}

async function baixar(url: string) {
  const u = new URL(url);
  if (u.protocol !== "https:" || u.hostname !== "www.planalto.gov.br") throw new Error("endereço não permitido");
  const r = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0 (compatible; EstudAI; leitura pessoal de leis)", Accept: "text/html" }, signal: AbortSignal.timeout(40000) });
  if (!r.ok) { await r.body?.cancel(); throw new Error("o Planalto respondeu " + r.status); }
  const buf = new Uint8Array(await r.arrayBuffer());
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return new TextDecoder("windows-1252").decode(buf); }
}

type Fonte = { id: string; user_id: string; url: string; meta: Record<string, unknown> };
const agora = () => Date.now();

async function partesAtuais(f: Fonte) {
  const rows = await sql`select path, data from public.docs where user_id = ${f.user_id} and parent = ${"leis/" + f.id + "/partes"}`;
  return Object.fromEntries(rows.map((r) => [String(r.path).split("/").pop(), r.data]));
}
async function poe(tx: any, f: Fonte, path: string, data: unknown) {
  const parent = path.slice(0, path.lastIndexOf("/"));
  await tx`insert into public.docs (user_id, path, parent, data, updated_at) values (${f.user_id}, ${path}, ${parent}, ${tx.json(data)}, now())
    on conflict (user_id, path) do update set data = excluded.data, updated_at = now()`;
}
// chaves em ordem fixa: o jsonb não guarda a ordem original
const estavel = (v: any): any => Array.isArray(v) ? v.map(estavel) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, estavel(v[k])])) : v;
const igual = (a: unknown, b: unknown) => JSON.stringify(estavel(a)) === JSON.stringify(estavel(b));

async function grava(f: Fonte, novo: ReturnType<typeof montar>, extra: Record<string, unknown>) {
  const atuais = await partesAtuais(f);
  await sql.begin(async (tx: any) => {
    for (const [id, p] of Object.entries(novo.partes)) if (!atuais[id] || !igual(atuais[id], p)) await poe(tx, f, `leis/${f.id}/partes/${id}`, p);
    const sobram = Object.keys(atuais).filter((id) => !(id in novo.partes)).map((id) => `leis/${f.id}/partes/${id}`);
    if (sobram.length) await tx`delete from public.docs where user_id = ${f.user_id} and path in ${tx(sobram)}`;
    await poe(tx, f, `leis/${f.id}`, { ...novo.indice, userId: "me", fonte: f.url, ...extra });
  });
}

async function conferir(f: Fonte) {
  const html = await baixar(f.url);
  const novo = montar(html, f.meta);
  const [doc] = await sql`select data from public.docs where user_id = ${f.user_id} and path = ${"leis/" + f.id}`;
  const base = doc?.data || {};
  if (!doc) throw new Error("lei ainda não importada");
  // página fora do ar, cortada ou com outro formato: não mexe em nada
  if (novo.indice.totalArts < base.totalArts * 0.9) throw new Error(`a página veio incompleta (${novo.indice.totalArts} de ${base.totalArts} artigos)`);
  const atuais = await partesAtuais(f);
  const dif = compara(atuais, novo.partes);
  const extra: Record<string, unknown> = { importadoEm: base.importadoEm, atualizadoEm: base.atualizadoEm, conferidoEm: agora() };
  if (!dif.length) {
    await grava(f, novo, extra); // só notas ou dados de apoio podem ter mudado
    await sql`delete from leis.pendente where lei = ${f.id}`;
    await sql`delete from public.docs where user_id = ${f.user_id} and path = ${`leis/${f.id}/avisos/atual`}`;
    return { mudou: 0 };
  }
  await sql.begin(async (tx: any) => {
    await tx`insert into leis.pendente (lei, novo) values (${f.id}, ${tx.json(novo)}) on conflict (lei) do update set novo = excluded.novo, em = now()`;
    await poe(tx, f, `leis/${f.id}/avisos/atual`, { em: agora(), itens: dif });
    await poe(tx, f, `leis/${f.id}`, { ...base, conferidoEm: agora(), falha: null, aviso: { em: agora(), n: dif.length } });
  });
  return { mudou: dif.length, artigos: dif.map((d) => `${d.r} (${d.tipo})`) };
}

async function registra(lei: string, acao: string, ok: boolean, detalhe: unknown) {
  await sql`insert into leis.registro (lei, acao, ok, detalhe) values (${lei}, ${acao}, ${ok}, ${sql.json(detalhe as any)})`;
  await sql`delete from leis.registro where em < now() - interval '180 days'`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ erro: "use POST" }, 405);
  let acao = "", lei = "";
  try {
    const q = await quem(req);
    if (!q.interno && !q.uid) return json({ erro: "não autorizado" }, 401);
    ({ acao = "", lei = "" } = await req.json().catch(() => ({})));
    const fontes = (await sql`select id, user_id, url, meta from leis.fontes order by id`) as unknown as Fonte[];
    const minhas = q.interno ? fontes : fontes.filter((f) => f.user_id === q.uid);

    if (acao === "conferir_todas" && q.interno) {
      const res: Record<string, unknown> = {};
      for (const f of minhas) {
        try { res[f.id] = await conferir(f); await registra(f.id, "conferir", true, res[f.id]); }
        catch (e) {
          const msg = String((e as Error)?.message || e);
          res[f.id] = { erro: msg }; await registra(f.id, "conferir", false, { erro: msg });
          await sql`update public.docs set data = data || ${sql.json({ falha: { em: agora(), msg } })}, updated_at = now() where user_id = ${f.user_id} and path = ${"leis/" + f.id}`;
        }
      }
      return json({ ok: true, res });
    }
    const f = minhas.find((x) => x.id === lei);
    if (!f) return json({ erro: "lei não encontrada" }, 404);

    if (acao === "importar" && q.interno) {
      const novo = montar(await baixar(f.url), f.meta);
      if (!novo.indice.totalArts) throw new Error("nenhum artigo reconhecido");
      await grava(f, novo, { importadoEm: agora(), conferidoEm: agora() });
      const det = { artigos: novo.indice.totalArts, blocos: novo.indice.blocos.length, palavras: novo.indice.palavras, descartes: novo.descartes.length };
      await registra(lei, acao, true, { ...det, descartados: novo.descartes });
      return json({ ok: true, ...det });
    }
    if (acao === "conferir") { const r = await conferir(f); await registra(lei, acao, true, r); return json({ ok: true, ...r }); }
    if (acao === "aplicar") {
      const [p] = await sql`select novo from leis.pendente where lei = ${lei}`;
      if (!p) return json({ erro: "não há mudança pendente" }, 409);
      const [doc] = await sql`select data->>'importadoEm' as imp from public.docs where user_id = ${f.user_id} and path = ${"leis/" + f.id}`;
      await grava(f, p.novo, { importadoEm: Number(doc?.imp) || agora(), atualizadoEm: agora(), conferidoEm: agora() });
      await sql`delete from leis.pendente where lei = ${lei}`;
      await sql`delete from public.docs where user_id = ${f.user_id} and path = ${`leis/${f.id}/avisos/atual`}`;
      await registra(lei, acao, true, {});
      return json({ ok: true });
    }
    return json({ erro: "ação desconhecida" }, 400);
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    if (lei && /^[\w-]{1,40}$/.test(lei)) await registra(lei, acao.slice(0, 30), false, { erro: msg }).catch(() => {});
    return json({ erro: msg }, 502);
  }
});
