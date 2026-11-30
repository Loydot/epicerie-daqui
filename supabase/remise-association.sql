-- Remise commerciale optionnelle de 10 % pour les associations.
-- Migration additive : les lignes existantes gardent leur montant sans remise.
begin;

alter table public.commandes
  add column if not exists remise_association boolean not null default false;

alter table public.factures
  add column if not exists remise_association boolean not null default false;

notify pgrst, 'reload schema';
commit;
