// Inicialização do EstudAI 4.0: login no Supabase e carregamento do app.
// supabase-js fica no próprio site (vendor/) para o app abrir sem internet
import { createClient } from "./vendor/supabase.js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import { createDb, downloads } from "./storage.js?v=20261230f";

// App instalável e disponível offline (service worker em sw.js)
if ("serviceWorker" in navigator) {
  const sw = navigator.serviceWorker;
  let reg = null;
  sw.register("./sw.js", { updateViaCache: "none" })
    .then((r) => { reg = r; r.update?.().catch(() => {}); })
    .catch((e) => console.warn("Service worker:", e));
  // Ao voltar para o app (iPad retoma sem reabrir), confere se há versão nova
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") reg?.update?.().catch(() => {});
  });
  // Versão nova publicada: logo ao abrir, recarrega sozinho; com o app já em uso,
  // mostra um aviso para atualizar com um toque (não perde nada que esteja sendo digitado).
  const abriuEm = Date.now();
  const tinhaVersao = !!sw.controller;
  let avisou = false;
  sw.addEventListener("controllerchange", () => {
    if (!tinhaVersao || avisou) return;
    avisou = true;
    if (Date.now() - abriuEm < 20000) { location.reload(); return; }
    const el = document.createElement("button");
    el.textContent = "Nova versão do app · toque para atualizar";
    el.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:16px;z-index:9001;" +
      "padding:10px 16px;border-radius:999px;border:0;cursor:pointer;font:800 12px/1 'Open Sans',system-ui,sans-serif;" +
      "background:#facc15;color:#18181b;box-shadow:0 6px 20px rgba(0,0,0,.45)";
    el.onclick = () => location.reload();
    document.body.appendChild(el);
  });
}

const gate = document.getElementById("auth-gate");
const form = document.getElementById("auth-form");
const msg = document.getElementById("auth-msg");
const btnSignup = document.getElementById("auth-signup");

function show(text, ok = false) {
  msg.textContent = text;
  msg.style.color = ok ? "#4ade80" : "#f87171";
}

if (SUPABASE_URL.startsWith("COLE_AQUI")) {
  gate.hidden = false;
  form.hidden = true;
  show("Configuração pendente: falta conectar o banco de dados (Supabase).");
} else {
  // Sessão guardada em dois lugares (localStorage + IndexedDB): se um for limpo, o outro recupera.
  const STORAGE_KEY = "estudai4-auth";
  const idb = (() => {
    let p;
    const open = () => p ??= new Promise((res, rej) => {
      const r = indexedDB.open("estudai-auth", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const tx = async (mode, fn) => {
      const db = await open();
      return new Promise((res, rej) => {
        const t = db.transaction("kv", mode);
        const req = fn(t.objectStore("kv"));
        t.oncomplete = () => res(req?.result);
        t.onerror = () => rej(t.error);
      });
    };
    return {
      get: (k) => tx("readonly", (st) => st.get(k)).catch(() => null),
      set: (k, v) => tx("readwrite", (st) => st.put(v, k)).catch(() => {}),
      del: (k) => tx("readwrite", (st) => st.delete(k)).catch(() => {}),
    };
  })();
  const ls = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
    del: (k) => { try { localStorage.removeItem(k); } catch {} },
  };
  const ss = {
    get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { sessionStorage.setItem(k, v); } catch {} },
    del: (k) => { try { sessionStorage.removeItem(k); } catch {} },
  };
  // "Permanecer conectado": marcado (padrão), a sessão fica salva no aparelho e o app
  // entra direto nas próximas vezes; desmarcado, vale só até fechar o app/aba.
  const LEMBRAR = "estudai4-lembrar";
  const EMAIL = "estudai4-email";
  const lembrar = () => ls.get(LEMBRAR) !== "0";
  const authStorage = {
    async getItem(k) {
      let v = ss.get(k);
      if (v != null) return v;
      v = ls.get(k);
      if (v == null) { v = (await idb.get(k)) ?? null; if (v != null) ls.set(k, v); }
      return v;
    },
    async setItem(k, v) {
      if (lembrar()) { ss.del(k); ls.set(k, v); await idb.set(k, v); }
      else { ss.set(k, v); ls.del(k); await idb.del(k); }
    },
    async removeItem(k) { ss.del(k); ls.del(k); await idb.del(k); },
  };
  try { navigator.storage?.persist?.(); } catch {}

  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: STORAGE_KEY, storage: authStorage },
  });

  // Indicador discreto: sem internet / alterações aguardando envio
  function statusPill(db) {
    const el = document.createElement("div");
    el.id = "sync-pill";
    el.style.cssText = "position:fixed;left:12px;bottom:12px;z-index:9000;display:none;align-items:center;gap:8px;" +
      "padding:7px 12px;border-radius:999px;font:700 11px/1 'Open Sans',system-ui,sans-serif;letter-spacing:.02em;" +
      "background:#18181b;border:1px solid #3f3f46;color:#e4e4e7;box-shadow:0 6px 20px rgba(0,0,0,.45);cursor:pointer";
    el.title = "Toque para tentar sincronizar agora";
    el.onclick = () => db.syncNow();
    document.body.appendChild(el);
    db.onStatus(({ online, pending }) => {
      if (online && !pending) { el.style.display = "none"; return; }
      el.style.display = "flex";
      const dot = `<span style="width:8px;height:8px;border-radius:50%;background:${online ? "#38bdf8" : "#f59e0b"}"></span>`;
      const fila = pending ? `${pending} ${pending === 1 ? "alteração" : "alterações"} a enviar` : "dados salvos no aparelho";
      el.innerHTML = dot + (online ? `Sincronizando… ${fila}` : `Offline · ${fila}`);
    });
  }

  let started = false;
  async function start(session, offline = false) {
    if (started) return;
    started = true;
    gate.hidden = true;
    const db = createDb(supabase, session.user.id);
    const services = { db, downloads, desktop: null };
    window.claude = { use: async (name) => services[name] ?? null };
    window.estudaiUsoArmazenamento = async () => {
      const { data, error } = await supabase.rpc("uso_armazenamento");
      if (error) throw error;
      return data;
    };
    // Aba Lei Seca: conferir o texto no Planalto / aplicar a mudança (função leis-planalto)
    window.estudaiLeis = async (acao, lei) => {
      const { data, error } = await supabase.functions.invoke("leis-planalto", { body: { acao, lei } });
      if (error) {
        const r = await error.context?.json?.().catch(() => null);
        throw new Error(r?.erro ? `Não consegui conferir: ${r.erro}.` : "Não consegui falar com o servidor. Tente de novo daqui a pouco.");
      }
      return data;
    };
    window.estudaiSignOut = async () => { saindo = true; await supabase.auth.signOut(); location.reload(); };
    statusPill(db);
    if (offline) console.info("EstudAI aberto sem conexão: usando os dados salvos no aparelho.");
    await import("./app.js?v=20261230f");
  }

  // Usuário da sessão salva (para abrir offline, sem falar com o servidor)
  function storedUserId(raw) {
    try {
      const v = typeof raw === "string" ? JSON.parse(raw) : raw;
      return v?.user?.id || v?.currentSession?.user?.id || null;
    } catch { return null; }
  }

  // Se o login for renovado a qualquer momento (ex.: a internet voltou), entra direto.
  let saindo = false;
  supabase.auth.onAuthStateChange((event, session) => {
    if (session && (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION")) {
      if (started) gate.hidden = true; // login renovado com o app já aberto
      start(session);
    }
    // Sessão perdida com o app aberto (ex.: login revogado): pede para entrar de novo,
    // sem perder o que está salvo no aparelho e na fila de envio.
    if (event === "SIGNED_OUT" && started && !saindo) {
      gate.hidden = false;
      form.hidden = false;
      show("Sua sessão expirou. Entre de novo para sincronizar.");
    }
  });

  // Ao abrir: usa a sessão salva. Se a renovação falhar por rede (4G fraco, app acordando),
  // tenta de novo em vez de mostrar a tela de login.
  async function restore() {
    const stored = await authStorage.getItem(STORAGE_KEY);
    const hasStored = stored != null;
    const offlineUid = storedUserId(stored);
    // Sem internet e com login salvo: abre direto com os dados do aparelho
    if (offlineUid && navigator.onLine === false) return start({ user: { id: offlineUid } }, true);
    for (let i = 0; i < (hasStored ? 6 : 1); i++) {
      const r = await Promise.race([
        supabase.auth.getSession(),
        new Promise((res) => setTimeout(() => res({ data: {}, error: { message: "timeout" }, timeout: true }), 4000)),
      ]);
      const { data, error } = r;
      if (data?.session) return start(data.session);
      if (!hasStored || (await authStorage.getItem(STORAGE_KEY)) == null) break; // sessão inválida de verdade
      // Login salvo, mas o servidor não respondeu (sem internet): entra offline.
      // A sessão é renovada sozinha quando a conexão voltar.
      if (offlineUid) return start({ user: { id: offlineUid } }, true);
      if (i === 0) { gate.hidden = false; form.hidden = true; show("Reconectando…", true); }
      if (error) console.warn("Sessão:", error.message);
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
    if (started) return;
    form.hidden = false;
    gate.hidden = false;
    if (hasStored && (await authStorage.getItem(STORAGE_KEY)) != null) {
      show("Sem conexão com o servidor. Verifique a internet — ou entre de novo.");
      window.addEventListener("online", () => location.reload(), { once: true });
    } else {
      show("");
    }
  }
  // Preenche o formulário com a última escolha
  form.keep.checked = lembrar();
  const emailSalvo = ls.get(EMAIL);
  if (emailSalvo && !form.email.value) form.email.value = emailSalvo;

  await restore();

  let entrando = false;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (entrando) return; // evita login duplicado (Enter + toque no botão)
    entrando = true;
    const botao = form.querySelector('button[type="submit"]');
    botao.disabled = true;
    show("Entrando…", true);
    const email = form.email.value.trim();
    const password = form.password.value;
    const manter = form.keep.checked;
    ls.set(LEMBRAR, manter ? "1" : "0");
    if (manter) ls.set(EMAIL, email); else ls.del(EMAIL);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    entrando = false;
    botao.disabled = false;
    if (error) {
      if (/confirm/i.test(error.message)) return show("Conta ainda não confirmada: confirme o e-mail ou desligue \"Confirm email\" no Supabase.");
      return show("E-mail ou senha incorretos.");
    }
    gate.hidden = true;
    start(data.session);
  });

  btnSignup.addEventListener("click", async () => {
    const email = form.email.value.trim();
    const password = form.password.value;
    if (!email || password.length < 6) return show("Preencha o e-mail e uma senha com pelo menos 6 caracteres.");
    show("Criando conta…", true);
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) {
      if (/already|registered/i.test(error.message)) return show("Esse e-mail já tem conta. Use \"Entrar\".");
      return show("Não foi possível criar a conta: " + error.message);
    }
    if (data.session) return start(data.session);
    show("Conta criada. Confirme pelo link enviado ao seu e-mail e depois entre.", true);
  });
}
