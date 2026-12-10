-- EstudAI 4.0 — estrutura do banco (rodar uma vez no SQL Editor do Supabase)
create table if not exists public.docs (
  user_id    uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  path       text        not null,
  parent     text        not null,
  data       jsonb       not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, path)
);

create index if not exists docs_user_parent_idx on public.docs (user_id, parent);

alter table public.docs enable row level security;

drop policy if exists "docs: dono lê"      on public.docs;
drop policy if exists "docs: dono cria"    on public.docs;
drop policy if exists "docs: dono altera"  on public.docs;
drop policy if exists "docs: dono apaga"   on public.docs;

create policy "docs: dono lê"     on public.docs for select using (auth.uid() = user_id);
create policy "docs: dono cria"   on public.docs for insert with check (auth.uid() = user_id);
create policy "docs: dono altera" on public.docs for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "docs: dono apaga"  on public.docs for delete using (auth.uid() = user_id);

-- Uso do armazenamento (mostrado nas Configurações do app). Aplicado em 10/12/2026.
create or replace function public.uso_armazenamento()
returns json language sql security definer set search_path = public, pg_catalog as $$
  select json_build_object(
    'banco', pg_database_size(current_database()),
    'limite', 500 * 1024 * 1024,
    'meus_dados', coalesce((select sum(pg_column_size(d.data)) from public.docs d where d.user_id = auth.uid()), 0)
  );
$$;
revoke all on function public.uso_armazenamento() from public, anon;
grant execute on function public.uso_armazenamento() to authenticated;
