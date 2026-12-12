-- Comptes qui peuvent créer des magasins (l'éditeur de l'application).
-- Appliqué le 2026-12-12. Remplacer l'identifiant par celui du compte administrateur.
create table if not exists public.administrateurs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  cree_le timestamptz not null default now()
);
alter table public.administrateurs enable row level security;
revoke all on public.administrateurs from anon, authenticated;

-- insert into public.administrateurs (user_id) values ('<id du compte administrateur>');

create or replace function public.est_administrateur()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.administrateurs where user_id = auth.uid())
$$;
revoke all on function public.est_administrateur() from public, anon;
grant execute on function public.est_administrateur() to authenticated;

-- Rôle du compte dans son magasin : « gestionnaire » ou « employe ».
create or replace function public.role_courant()
returns text language sql stable security definer set search_path = public as $$
  select role from public.magasins_membres where user_id = auth.uid() limit 1
$$;
revoke all on function public.role_courant() from public, anon;
grant execute on function public.role_courant() to authenticated;

-- La fonction « comptes » (service_role) gère magasins, rattachements et réglages initiaux.
grant select, insert, update, delete on public.magasins, public.magasins_membres, public.administrateurs to service_role;
grant select, insert, delete on public.reglages to service_role;
