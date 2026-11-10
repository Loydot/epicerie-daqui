# Migration multi-magasin

`separation-magasins.sql` s'applique une fois, après sauvegarde des données serveur et du schéma. Exécuter le fichier entier : sa transaction vérifie les empreintes des 14 tables métier avant de valider. Elle ne supprime aucune ligne métier, ne change pas les dates et conserve les comptes autorisés du magasin historique.

Le frontend doit être publié avec cette migration. Les anciennes versions doivent être rechargées : leur envoi des réglages utilise encore la clé globale `cle`, remplacée par `(magasin_id, cle)`. Les saisies locales en attente restent sur l'appareil. Ne pas effacer le stockage du navigateur ni désinstaller l'application.

Le premier lancement de la nouvelle version demande Internet pour vérifier le magasin du compte. Les lancements hors ligne suivants utilisent ce rattachement mémorisé. Le stockage IndexedDB et les curseurs historiques gardent leurs noms ; les autres magasins ont des noms distincts. L'isolation serveur repose sur RLS, jamais sur le cache du navigateur.

## Validation

- `npm test` : migration PostgreSQL locale, conservation, deux magasins, compte sans magasin, refus d'écriture croisée et protection contre une politique permissive accidentelle.
- `node tests/validate-snapshot.mjs <schema.json> <donnees.json>` : restauration du snapshot serveur dans PostgreSQL WASM en mémoire, puis migration et comparaison de chaque ligne. Aucun serveur distant n'est utilisé par cette commande.
- `npm run build` et `npm run lint`.

Les sauvegardes réelles restent hors du dépôt. Le snapshot des tables publiques comprend les photos stockées en texte dans les tables. Il ne sauvegarde pas les mots de passe Supabase Auth ni d'éventuels fichiers externes référencés par URL. Il ne remplace pas une sauvegarde complète du service.

## Suite avant commercialisation

Cette étape isole les magasins ; elle ne fournit pas encore une inscription autonome ni un abonnement payant. Un compte appartient actuellement à un seul magasin. La création de magasins et des rattachements reste réservée à l'administration. Il reste à implémenter l'onboarding, les invitations, le support et la facturation, puis à tester les parcours réels sur deux appareils, hors ligne et après conflit.

Ne jamais réappliquer les anciens scripts de politiques sur une base migrée : ils contiennent désormais un garde-fou. En cas d'incident, conserver les données locales en attente et corriger en avant ; ne pas retirer l'isolation ou restaurer aveuglément un ancien snapshot sur les nouvelles saisies.
