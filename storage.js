// Camada de armazenamento do EstudAI 4.0
// Implementa a mesma interface que o app usava dentro do Claude
// (window.claude.use("db") / "downloads"), gravando no Supabase.
//
// Funciona também sem internet:
// - tudo o que é lido fica guardado no aparelho (IndexedDB);
// - ao abrir com internet, o app baixa uma cópia de tudo (as anotações vão por último,
//   em lotes; depois disso só o que mudou);
// - sem conexão, as leituras vêm da cópia local e as gravações entram numa fila,
//   enviada sozinha quando a internet volta.

const TABLE = "docs";
const READ_TIMEOUT = 7000;
const WRITE_TIMEOUT = 15000;
const OFFLINE_PAUSE = 20000; // depois de uma falha de rede, usa só a cópia local por 20 s
const FULL_SYNC_EVERY = 12 * 3600e3;

function parentOf(path) {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}
function idOf(path) {
  return path.split("/").pop() || "";
}
function unwrap(v) {
  if (v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 1 && typeof v.__ts === "number") return v.__ts;
  return v;
}
function matches(data, f) {
  const a = unwrap(data ? data[f.field] : undefined);
  const b = Array.isArray(f.value) ? f.value.map(unwrap) : unwrap(f.value);
  switch (f.op) {
    case "==": case "eq": return a === b;
    case "!=": case "ne": return a !== b;
    case "<": case "lt": return a != null && a < b;
    case "<=": case "lte": return a != null && a <= b;
    case ">": case "gt": return a != null && a > b;
    case ">=": case "gte": return a != null && a >= b;
    case "in": return Array.isArray(b) && b.includes(a);
    case "not-in": return Array.isArray(b) && !b.includes(a);
    case "array-contains": return Array.isArray(a) && a.includes(b);
    default: return true;
  }
}
const clone = (v) => (v === undefined ? undefined : typeof structuredClone === "function" ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
function snapDoc(path, row, fromCache = false) {
  const data = row ? row.data : undefined;
  return { id: idOf(path), exists: !!row, fromCache, data: () => clone(data) };
}
function snapCol(rows, fromCache = false) {
  const docs = rows.map((r) => ({ id: idOf(r.path), data: () => clone(r.data) }));
  return { docs, size: docs.length, empty: docs.length === 0, fromCache };
}

/* ------------------------------------------------------------------ */
/* Cópia local (IndexedDB), com reserva em memória                     */
/* ------------------------------------------------------------------ */

function reqP(req) {
  return new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
}
function txDone(t) {
  return new Promise((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
}

function makeCache(userId) {
  let dbp = null;
  const mem = { docs: new Map(), outbox: new Map(), meta: new Map(), seq: 1 };
  const open = () => (dbp ??= new Promise((res) => {
    try {
      const r = indexedDB.open("estudai-dados-" + userId, 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        const s = d.createObjectStore("docs", { keyPath: "path" });
        s.createIndex("parent", "parent");
        d.createObjectStore("outbox", { keyPath: "id", autoIncrement: true });
        d.createObjectStore("meta");
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => { console.warn("IndexedDB indisponível; usando memória."); res(null); };
    } catch { res(null); }
  }));

  async function withStore(names, mode, fn) {
    const d = await open();
    if (!d) return fn(null);
    const t = d.transaction(names, mode);
    const out = await fn(t);
    await txDone(t);
    return out;
  }

  return {
    async get(path) {
      return withStore(["docs"], "readonly", async (t) => (t ? (await reqP(t.objectStore("docs").get(path))) || null : mem.docs.get(path) || null));
    },
    async byParent(parent) {
      return withStore(["docs"], "readonly", async (t) =>
        t ? await reqP(t.objectStore("docs").index("parent").getAll(parent)) : [...mem.docs.values()].filter((r) => r.parent === parent));
    },
    async allPaths() {
      return withStore(["docs"], "readonly", async (t) => (t ? await reqP(t.objectStore("docs").getAllKeys()) : [...mem.docs.keys()]));
    },
    async put(rows) {
      if (!rows.length) return;
      return withStore(["docs"], "readwrite", async (t) => {
        for (const r of rows) {
          const v = { path: r.path, parent: r.parent ?? parentOf(r.path), data: r.data };
          if (t) t.objectStore("docs").put(v); else mem.docs.set(r.path, v);
        }
      });
    },
    async del(paths) {
      if (!paths.length) return;
      return withStore(["docs"], "readwrite", async (t) => {
        for (const p of paths) { if (t) t.objectStore("docs").delete(p); else mem.docs.delete(p); }
      });
    },
    async outboxAll() {
      return withStore(["outbox"], "readonly", async (t) => (t ? await reqP(t.objectStore("outbox").getAll()) : [...mem.outbox.values()]));
    },
    // grava o documento e enfileira a operação numa transação só
    async writeAndQueue(kind, path, data, extra) {
      return withStore(["docs", "outbox"], "readwrite", async (t) => {
        const item = { kind, path, data: kind === "set" ? data : null, ts: Date.now(), ...extra };
        if (t) {
          if (kind === "set") t.objectStore("docs").put({ path, parent: parentOf(path), data });
          else t.objectStore("docs").delete(path);
          t.objectStore("outbox").add(item);
        } else {
          if (kind === "set") mem.docs.set(path, { path, parent: parentOf(path), data }); else mem.docs.delete(path);
          item.id = mem.seq++; mem.outbox.set(item.id, item);
        }
      });
    },
    async outboxDel(id) {
      return withStore(["outbox"], "readwrite", async (t) => { if (t) t.objectStore("outbox").delete(id); else mem.outbox.delete(id); });
    },
    async meta(k) {
      return withStore(["meta"], "readonly", async (t) => (t ? await reqP(t.objectStore("meta").get(k)) : mem.meta.get(k)));
    },
    async setMeta(k, v) {
      return withStore(["meta"], "readwrite", async (t) => { if (t) t.objectStore("meta").put(v, k); else mem.meta.set(k, v); });
    },
  };
}

/* ------------------------------------------------------------------ */
/* Erros de rede                                                       */
/* ------------------------------------------------------------------ */

function withTimeout(builder, ms) {
  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const q = ctl && builder.abortSignal ? builder.abortSignal(ctl.signal) : builder;
  let timer;
  const t = new Promise((_, rej) => { timer = setTimeout(() => { ctl?.abort(); rej(Object.assign(new Error("timeout"), { retry: true })); }, ms); });
  return Promise.race([Promise.resolve(q), t]).finally(() => clearTimeout(timer));
}
function retryable(res, e) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  if (e && (e.retry || e.name === "AbortError" || e.name === "TypeError")) return true;
  const err = e || res?.error;
  const msg = String(err?.message || err || "");
  if (/Failed to fetch|NetworkError|Load failed|network|timeout|aborted|fetch/i.test(msg)) return true;
  if (/JWT|jwt|token/i.test(msg) || err?.code === "PGRST301" || err?.code === "PGRST303") return true;
  const st = res?.status;
  return st === 0 || st === 401 || st === 408 || st === 429 || (st >= 500 && st < 600);
}

/* ------------------------------------------------------------------ */
/* Banco                                                               */
/* ------------------------------------------------------------------ */

export function createDb(supabase, userId) {
  const cache = makeCache(userId);
  const listeners = new Set();
  const statusListeners = new Set();
  const pending = new Map(); // caminho -> nº de operações na fila
  let offlineUntil = 0;
  let online = typeof navigator === "undefined" || navigator.onLine !== false;
  let flushing = null;
  let syncing = null;
  // Relógio de gravações: cada gravação local (e cada envio concluído) marca o caminho.
  // Uma leitura do servidor iniciada antes dessa marca pode trazer a versão antiga
  // e não pode sobrescrever a cópia local.
  let clock = 0;
  const touched = new Map(); // caminho -> valor do relógio na última gravação
  const touch = (p) => touched.set(p, ++clock);
  const changedSince = (p, t0) => pending.has(p) || (touched.get(p) || 0) > t0;
  const hasPendingUnder = (parent) => { for (const p of pending.keys()) if (parentOf(p) === parent) return true; return false; };

  const ready = cache.outboxAll().then((items) => { for (const it of items) pending.set(it.path, (pending.get(it.path) || 0) + 1); }).catch(() => {});

  const pendingCount = () => { let n = 0; for (const v of pending.values()) n += v; return n; };
  function emit() {
    const s = { online, pending: pendingCount() };
    for (const cb of statusListeners) { try { cb(s); } catch {} }
  }
  function setOnline(v) {
    if (!v) offlineUntil = Date.now() + OFFLINE_PAUSE;
    if (online !== v) { online = v; emit(); }
  }
  const mayTry = () => !(typeof navigator !== "undefined" && navigator.onLine === false) && Date.now() >= offlineUntil;
  const decPending = (p) => { const n = (pending.get(p) || 1) - 1; if (n <= 0) pending.delete(p); else pending.set(p, n); };

  async function remote(builder, ms = READ_TIMEOUT) {
    let res;
    try { res = await withTimeout(builder, ms); }
    catch (e) { if (retryable(null, e)) { setOnline(false); throw Object.assign(e, { retry: true }); } throw e; }
    if (res.error) {
      if (retryable(res)) { setOnline(false); throw Object.assign(new Error(res.error.message || "erro de rede"), { retry: true, status: res.status }); }
      throw res.error;
    }
    setOnline(true);
    return res;
  }

  /* -------- leitura -------- */

  async function fetchDoc(path) {
    await ready;
    if (!pending.has(path) && mayTry()) {
      const t0 = clock;
      try {
        const { data } = await remote(supabase.from(TABLE).select("path,data").eq("user_id", userId).eq("path", path).maybeSingle());
        if (!changedSince(path, t0)) {
          if (data) await cache.put([{ path, data: data.data }]); else await cache.del([path]);
          return { row: data, fromCache: false };
        }
      } catch (e) { if (!e.retry) throw e; }
    }
    const c = await cache.get(path);
    return { row: c ? { path, data: c.data } : null, fromCache: true };
  }

  async function fetchCol(path, filters) {
    await ready;
    let rows = null;
    let fromCache = true;
    // Com gravação local ainda não enviada nesta coleção, a cópia local é a versão certa:
    // mostra na hora, sem esperar a rede.
    if (mayTry() && !hasPendingUnder(path)) {
      const t0 = clock;
      try {
        const got = [];
        const page = 1000;
        for (let from = 0; ; from += page) {
          const { data } = await remote(supabase.from(TABLE).select("path,data").eq("user_id", userId).eq("parent", path).order("path").range(from, from + page - 1));
          got.push(...data);
          if (data.length < page) break;
        }
        const server = new Set(got.map((r) => r.path));
        const cached = await cache.byParent(path);
        // o que foi gravado aqui depois que a leitura começou vale sobre o que veio do servidor
        const mexeu = cached.some((c) => changedSince(c.path, t0)) || got.some((r) => changedSince(r.path, t0)) || hasPendingUnder(path);
        await cache.del(cached.filter((c) => !server.has(c.path) && !changedSince(c.path, t0)).map((c) => c.path));
        await cache.put(got.filter((r) => !changedSince(r.path, t0)).map((r) => ({ path: r.path, parent: path, data: r.data })));
        rows = mexeu ? null : got;
        fromCache = false;
      } catch (e) { if (!e.retry) throw e; }
    }
    if (!rows) rows = (await cache.byParent(path)).map((r) => ({ path: r.path, data: r.data })).sort((a, b) => (a.path < b.path ? -1 : 1));
    return { rows: rows.filter((r) => filters.every((f) => matches(r.data, f))), fromCache };
  }

  /* -------- escrita (cópia local + fila) -------- */

  async function write(kind, path, data) {
    await ready;
    const existed = !!(await cache.get(path));
    // Documento que não estava na cópia local e foi gravado sem conexão:
    // ao enviar, mescla com o que já houver no servidor para não apagar campos.
    const mergeOnFlush = kind === "set" && !existed && !mayTry();
    await cache.writeAndQueue(kind, path, clone(data), { mergeOnFlush });
    pending.set(path, (pending.get(path) || 0) + 1);
    touch(path);
    emit();
    notify(path);
    flush();
  }

  function flush() {
    if (flushing) return flushing;
    flushing = (async () => {
      try {
        await ready;
        // repete enquanto houver itens (os que chegarem durante o envio também vão)
        for (let rodada = 0; rodada < 50; rodada++) {
        const items = (await cache.outboxAll()).sort((a, b) => a.id - b.id);
        if (!items.length || !mayTry()) break;
        let parou = false;
        for (const it of items) {
          if (!mayTry()) { parou = true; break; }
          try {
            if (it.kind === "set") {
              let data = it.data;
              if (it.mergeOnFlush) {
                const { data: srv } = await remote(supabase.from(TABLE).select("data").eq("user_id", userId).eq("path", it.path).maybeSingle(), WRITE_TIMEOUT);
                if (srv?.data) data = { ...srv.data, ...it.data };
              }
              await remote(supabase.from(TABLE).upsert(
                { user_id: userId, path: it.path, parent: parentOf(it.path), data, updated_at: new Date().toISOString() },
                { onConflict: "user_id,path" }
              ), WRITE_TIMEOUT);
            } else {
              await remote(supabase.from(TABLE).delete().eq("user_id", userId).eq("path", it.path), WRITE_TIMEOUT);
            }
            touch(it.path);
          } catch (e) {
            if (e.retry) { parou = true; break; } // sem conexão: tenta de novo depois
            console.error("Não foi possível salvar", it.path, e);
            await cache.setMeta("falha:" + it.id, { ...it, erro: String(e?.message || e) });
          }
          await cache.outboxDel(it.id);
          decPending(it.path);
          emit();
        }
        if (parou) break;
        }
      } finally {
        flushing = null;
        emit();
      }
    })();
    return flushing;
  }

  /* -------- cópia completa para usar offline -------- */

  function syncAll() {
    if (syncing || !mayTry()) return syncing;
    syncing = (async () => {
      try {
        await ready;
        // 1) tudo menos as anotações longas; 2) anotações (em lotes menores)
        const fases = [
          { nome: "geral", like: false, page: 500, every: FULL_SYNC_EVERY },
          { nome: "notas", like: true, page: 40, every: 7 * 24 * 3600e3 },
        ];
        for (const f of fases) {
          const lastFull = (await cache.meta("lastFull:" + f.nome)) || 0;
          const full = Date.now() - lastFull > f.every;
          const since = full ? null : await cache.meta("lastSync:" + f.nome);
          const seen = new Set();
          let maxTs = since || null;
          for (let from = 0; ; from += f.page) {
            let q = supabase.from(TABLE).select("path,parent,data,updated_at").eq("user_id", userId);
            q = f.like ? q.like("parent", "%notes_chunks") : q.not("parent", "like", "%notes_chunks");
            if (since) q = q.gt("updated_at", since);
            const t0 = clock;
            const { data } = await remote(q.order("path").range(from, from + f.page - 1), 30000);
            await cache.put(data.filter((r) => !changedSince(r.path, t0)).map((r) => ({ path: r.path, parent: r.parent, data: r.data })));
            for (const r of data) { seen.add(r.path); if (!maxTs || r.updated_at > maxTs) maxTs = r.updated_at; }
            if (data.length < f.page) break;
          }
          if (full) {
            const local = await cache.allPaths();
            const daFase = (p) => p.includes("/notes_chunks/") === f.like;
            await cache.del(local.filter((p) => daFase(p) && !seen.has(p) && !pending.has(p) && !touched.has(p)));
            await cache.setMeta("lastFull:" + f.nome, Date.now());
          }
          if (maxTs) {
            // margem de 5 min para relógios diferentes entre aparelhos
            await cache.setMeta("lastSync:" + f.nome, new Date(new Date(maxTs).getTime() - 5 * 60e3).toISOString());
          }
        }
      } catch (e) {
        if (!e.retry) console.warn("Cópia offline:", e);
      } finally {
        syncing = null;
      }
    })();
    return syncing;
  }

  /* -------- avisos para a interface -------- */

  function notify(path) {
    const parent = parentOf(path);
    for (const l of listeners) {
      if ((l.kind === "doc" && l.path === path) || (l.kind === "col" && l.path === parent)) l.refresh();
    }
  }
  function refreshAll() {
    for (const l of listeners) l.refresh();
  }
  function voltouConexao() {
    offlineUntil = 0;
    flush().then(() => { syncAll(); refreshAll(); });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") { if (pending.size) flush(); refreshAll(); }
  });
  window.addEventListener("focus", refreshAll);
  window.addEventListener("online", voltouConexao);
  window.addEventListener("offline", () => setOnline(false));
  setInterval(() => { if (pending.size && mayTry()) flush(); else if (!online && mayTry()) voltouConexao(); }, 15000);

  function listen(kind, path, load, cb, onErr) {
    let timer = null;
    let alive = true;
    const l = {
      kind, path,
      refresh() {
        clearTimeout(timer);
        timer = setTimeout(async () => {
          try { const v = await load(); if (alive) cb(v); }
          catch (e) { if (alive && onErr) onErr(e); }
        }, 60);
      },
    };
    listeners.add(l);
    l.refresh();
    return () => { alive = false; clearTimeout(timer); listeners.delete(l); };
  }

  function doc(path) {
    return {
      async get() { const r = await fetchDoc(path); return snapDoc(path, r.row, r.fromCache); },
      async set(value) { await write("set", path, value); },
      async delete() { await write("delete", path, null); },
      onSnapshot(cb, onErr) {
        return listen("doc", path, async () => { const r = await fetchDoc(path); return snapDoc(path, r.row, r.fromCache); }, cb, onErr);
      },
    };
  }

  function collection(path, filters = []) {
    return {
      where(field, op, value) { return collection(path, [...filters, { field, op, value }]); },
      async get() { const r = await fetchCol(path, filters); return snapCol(r.rows, r.fromCache); },
      onSnapshot(cb, onErr) {
        return listen("col", path, async () => { const r = await fetchCol(path, filters); return snapCol(r.rows, r.fromCache); }, cb, onErr);
      },
    };
  }

  // Ao abrir: envia o que ficou pendente e atualiza a cópia offline
  ready.then(() => { emit(); flush().then(() => syncAll()); });

  return {
    doc,
    collection,
    onStatus(cb) { statusListeners.add(cb); cb({ online, pending: pendingCount() }); return () => statusListeners.delete(cb); },
    syncNow: () => voltouConexao(),
  };
}

export const downloads = {
  async save({ filename, data, mimeType }) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mimeType || "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "arquivo";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return true;
  },
};
