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
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "estudai4-auth" },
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

  const { data } = await supabase.auth.getSession();
  if (data.session) {
    start(data.session);
  } else {
    gate.hidden = false;
  }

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
