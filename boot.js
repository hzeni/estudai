// Inicialização do EstudAI 4.0: login no Supabase e carregamento do app.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import { createDb, downloads } from "./storage.js";
import { runMigration } from "./migrate.js";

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
  const authStorage = {
    async getItem(k) {
      let v = ls.get(k);
      if (v == null) { v = (await idb.get(k)) ?? null; if (v != null) ls.set(k, v); }
      return v;
    },
    async setItem(k, v) { ls.set(k, v); await idb.set(k, v); },
    async removeItem(k) { ls.del(k); await idb.del(k); },
  };
  try { navigator.storage?.persist?.(); } catch {}

  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: STORAGE_KEY, storage: authStorage },
  });

  let started = false;
  async function start(session) {
    if (started) return;
    started = true;
    gate.hidden = true;
    const db = createDb(supabase, session.user.id);
    const services = { db, downloads, desktop: null };
    window.claude = { use: async (name) => services[name] ?? null };
    window.estudaiSignOut = async () => { await supabase.auth.signOut(); location.reload(); };
    await import("./app.js");
    runMigration(db).catch((e) => console.warn("Migração:", e));
  }

  // Se o login for renovado a qualquer momento (ex.: a internet voltou), entra direto.
  supabase.auth.onAuthStateChange((event, session) => {
    if (session && (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION")) start(session);
  });

  // Ao abrir: usa a sessão salva. Se a renovação falhar por rede (4G fraco, app acordando),
  // tenta de novo em vez de mostrar a tela de login.
  async function restore() {
    const hasStored = (await authStorage.getItem(STORAGE_KEY)) != null;
    for (let i = 0; i < (hasStored ? 6 : 1); i++) {
      const { data, error } = await supabase.auth.getSession();
      if (data.session) return start(data.session);
      if (!hasStored || (await authStorage.getItem(STORAGE_KEY)) == null) break; // sessão inválida de verdade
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
  await restore();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    show("Entrando…", true);
    const email = form.email.value.trim();
    const password = form.password.value;
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      if (/confirm/i.test(error.message)) return show("Conta ainda não confirmada: confirme o e-mail ou desligue \"Confirm email\" no Supabase.");
      return show("E-mail ou senha incorretos. Se é o primeiro acesso, toque em \"Criar conta\".");
    }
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
