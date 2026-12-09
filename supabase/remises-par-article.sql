-- Remise facultative et différente sur chaque ligne de commande.
-- NULL conserve le comportement des anciennes commandes (notamment les
-- anciennes remises globales) ; les nouvelles lignes enregistrent leur taux.
begin;

alter table public.lignes_commande
  add column if not exists remise_pourcent numeric
  check (remise_pourcent is null or (remise_pourcent >= 0 and remise_pourcent <= 100));

notify pgrst, 'reload schema';
commit;
