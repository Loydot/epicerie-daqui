-- Séparation des données par magasin.
-- Migration additive : toutes les lignes déjà présentes sont rattachées au
-- magasin historique. Aucune ligne métier n'est supprimée ni remplacée.
-- À exécuter une seule fois dans Supabase après sauvegarde de la base.

begin;

create table if not exists public.magasins (
  id uuid primary key,
  nom text not null default '',
  cree_le timestamptz not null default now()
);

create table if not exists public.magasins_membres (
  magasin_id uuid not null references public.magasins(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'gestionnaire',
  cree_le timestamptz not null default now(),
  primary key (magasin_id, user_id),
  unique (user_id)
);

alter table public.magasins enable row level security;
alter table public.magasins_membres enable row level security;
revoke all on public.magasins from anon, authenticated;
revoke all on public.magasins_membres from anon, authenticated;
grant select on public.magasins, public.magasins_membres to authenticated;

create or replace function public.magasin_courant_id()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select magasin_id
  from public.magasins_membres
  where user_id = auth.uid()
  limit 1
$$;
revoke all on function public.magasin_courant_id() from public, anon;
grant execute on function public.magasin_courant_id() to authenticated;

drop policy if exists "membre lit son magasin" on public.magasins;
create policy "membre lit son magasin" on public.magasins
  for select to authenticated
  using (id = public.magasin_courant_id());

drop policy if exists "membre lit ses rattachements" on public.magasins_membres;
create policy "membre lit ses rattachements" on public.magasins_membres
  for select to authenticated
  using (user_id = auth.uid());

-- UUID stable réservé aux données historiques du premier magasin.
insert into public.magasins (id, nom)
values ('d5dcf94a-9826-4e46-9e89-1afcbd172a11', 'Magasin historique')
on conflict (id) do nothing;

-- Chaque compte Supabase déjà existant conservant actuellement l'accès au
-- magasin historique reste rattaché à celui-ci après le changement de règles.
do $$
begin
  if to_regclass('public.comptes_autorises') is null then
    raise exception 'La table public.comptes_autorises est absente. Vérifiez les comptes autorisés avant la migration.';
  end if;
end $$;

insert into public.magasins_membres (magasin_id, user_id, role)
select 'd5dcf94a-9826-4e46-9e89-1afcbd172a11', user_id, 'gestionnaire'
from public.comptes_autorises
on conflict (user_id) do nothing;

-- Champs ajoutés par les évolutions précédentes : les ajouter ici aussi évite
-- qu'un magasin dont les scripts manuels n'avaient pas tous été appliqués
-- perde sa synchronisation après le passage à l'isolation.
alter table public.equipements add column if not exists jours_ouverture text not null default '';
alter table public.equipements add column if not exists exceptions text not null default '';
alter table public.produits add column if not exists section text not null default 'nonclasse';
alter table public.clients add column if not exists adresse text not null default '';
alter table public.commandes add column if not exists mode text not null default 'retrait';
alter table public.commandes add column if not exists adresse_livraison text not null default '';
alter table public.factures add column if not exists type text not null default 'facture';
alter table public.factures add column if not exists lien text not null default '';
alter table public.ouvertures add column if not exists photo text not null default '';
alter table public.ouvertures add column if not exists photo_etiquette text not null default '';
alter table public.ouvertures add column if not exists allergenes text not null default '';

-- Ajout sans toucher aux champs métier existants, puis rattachement de toutes
-- les lignes au magasin historique avant de rendre le champ obligatoire.
create temporary table controle_migration_magasin (
  nom text primary key, empreinte text not null
) on commit drop;
do $$
declare
  t text;
  p record;
begin
  foreach t in array array[
    'produits', 'equipements', 'releves', 'receptions', 'lots',
    'taches', 'nettoyages', 'operateurs', 'reglages', 'clients',
    'commandes', 'lignes_commande', 'factures', 'ouvertures'
  ] loop
    if to_regclass(format('public.%I', t)) is null then
      raise exception 'La table public.% n’existe pas. Appliquez d’abord les scripts de schéma existants.', t;
    end if;
    execute format(
      'insert into controle_migration_magasin select %L, md5(coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text)::text, ''[]'')) from public.%I r', t, t);
    -- Un défaut constant attribue les lignes historiques sans déclencher les
    -- triggers de modification des relevés ni changer leurs dates.
    execute format(
      'alter table public.%I add column magasin_id uuid not null default %L::uuid',
      t, 'd5dcf94a-9826-4e46-9e89-1afcbd172a11');
    execute format('alter table public.%I alter column magasin_id set default public.magasin_courant_id()', t);
    execute format(
      'alter table public.%I add constraint %I foreign key (magasin_id) references public.magasins(id)',
      t, t || '_magasin_id_fkey');
    execute format('alter table public.%I enable row level security', t);
    execute format('create index %I on public.%I (magasin_id, maj_le)', t || '_magasin_maj_le', t);
    -- Les politiques permissives se combinent par OU : supprimer toutes les
    -- anciennes politiques évite qu'une règle oubliée contourne l'isolation.
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format(
      'create policy "isolation par magasin" on public.%I for all to authenticated '
      'using (magasin_id = public.magasin_courant_id()) '
      'with check (magasin_id = public.magasin_courant_id())', t);
    -- Une future politique permissive ne doit pas rouvrir les autres magasins.
    execute format(
      'create policy "limite magasin" on public.%I as restrictive for all to authenticated '
      'using (magasin_id = public.magasin_courant_id()) '
      'with check (magasin_id = public.magasin_courant_id())', t);
  end loop;
end $$;

-- Les clés de réglages (ex. nom du magasin) doivent être uniques par magasin,
-- pas globalement. La clé locale IndexedDB reste inchangée.
alter table public.reglages drop constraint if exists reglages_pkey;
alter table public.reglages
  add constraint reglages_pkey primary key (magasin_id, cle);

-- Le même EAN est naturellement présent dans plusieurs magasins.
drop index if exists public.produits_ean_unique;
create unique index produits_ean_unique
  on public.produits (magasin_id, ean) where not supprime;

grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.produits, public.equipements, public.releves, public.receptions,
  public.lots, public.taches, public.nettoyages, public.operateurs,
  public.reglages, public.clients, public.commandes, public.lignes_commande,
  public.factures, public.ouvertures
to authenticated;

-- Toute différence dans les valeurs métier fait annuler la transaction.
do $$
declare r record; apres text;
begin
  for r in select * from controle_migration_magasin loop
    execute format(
      'select md5(coalesce(jsonb_agg(to_jsonb(t) - ''magasin_id'' order by (to_jsonb(t) - ''magasin_id'')::text)::text, ''[]'')) from public.%I t', r.nom)
      into apres;
    if apres <> r.empreinte then
      raise exception 'Contrôle de conservation échoué pour % : migration annulée.', r.nom;
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
