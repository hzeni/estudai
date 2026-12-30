-- Aba Lei Seca (aplicado em 30/12/2026). A área "leis" é interna: não aparece na API pública.
-- A senha 'leis_token' (Vault) é gerada no próprio banco e só o agendamento a usa.
create extension if not exists pg_net with schema extensions;
create schema if not exists leis;
create table if not exists leis.fontes (
  id text primary key, user_id uuid not null references auth.users(id) on delete cascade,
  url text not null check (url like 'https://www.planalto.gov.br/%'), meta jsonb not null default '{}'
);
create table if not exists leis.pendente (lei text primary key references leis.fontes(id) on delete cascade, novo jsonb not null, em timestamptz not null default now());
create table if not exists leis.registro (id bigint generated always as identity primary key, lei text not null, acao text not null, ok boolean not null, detalhe jsonb, em timestamptz not null default now());
-- Conferir à mão:      select leis.chamar('{"acao":"conferir_todas"}');
-- Importar uma lei:    insert em leis.fontes e depois select leis.chamar('{"acao":"importar","lei":"ctn"}');
-- Ver o histórico:     select * from leis.registro order by id desc limit 10;
-- Agendamento semanal (segunda-feira, 5h de Brasília = 8h UTC). Em 30/12/2026 ainda PENDENTE de confirmação:
--   select cron.schedule('estudai-leis-semanal', '0 8 * * 1', $$select leis.chamar('{"acao":"conferir_todas"}'::jsonb)$$);
