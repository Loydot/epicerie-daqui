/** Prépare aussi les anciens équipements, créés avant les calendriers. */
export function versServeur(nom: string, ligne: Record<string, unknown>): Record<string, unknown> {
  const sortie: Record<string, unknown> = {}
  for (const [cle, valeur] of Object.entries(ligne)) {
    if (cle === 'aSynchroniser' || valeur === undefined) continue
    sortie[cle.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)] = valeur
  }
  if (nom === 'equipements') {
    // Un upsert groupé peut transformer les champs absents en NULL.
    // Vide signifie tous les jours / aucune exception dans le modèle existant.
    sortie.jours_ouverture ??= ''
    sortie.exceptions ??= ''
  }
  if (nom === 'factures') {
    // Factures créées avant les devis : mêmes raisons qu'au-dessus.
    sortie.type ??= 'facture'
    sortie.lien ??= ''
    // Cette colonne reste NOT NULL sur les anciens projets Supabase. Certaines
    // fiches locales historiques ou importées peuvent tout de même la contenir
    // à null : normaliser avant l'upsert évite de bloquer tout l'envoi.
    sortie.remise_association ??= false
  }
  if (nom === 'ouvertures') {
    // Compatibilité avec les pièces créées avant l'ajout de leurs photos.
    sortie.photo ??= ''
    sortie.photo_etiquette ??= ''
    sortie.allergenes ??= ''
  }
  return sortie
}

/** Garde en attente une édition locale arrivée pendant l'envoi de l'instantané. */
export function contenuEnvoyeToujoursActuel(
  nom: string,
  instantane: Record<string, unknown>,
  actuel: Record<string, unknown>,
): boolean {
  const stable = (ligne: Record<string, unknown>) => JSON.stringify(
    Object.entries(versServeur(nom, ligne))
      .filter(([cle]) => cle !== 'magasin_id')
      .sort(([a], [b]) => a.localeCompare(b)),
  )
  return stable(instantane) === stable(actuel)
}
