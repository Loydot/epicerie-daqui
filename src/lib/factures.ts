import { db } from '../db/db'
import type { Facture, LigneFacture, TypeDocument } from '../db/types'

export const LIBELLE_REMISE_ARTICLES = 'Remises sur les articles'

/**
 * Les informations de l'entreprise qui figurent sur chaque facture.
 * Elles vivent dans les réglages synchronisés, sous la clé « ent.<champ> ».
 */
export interface Entreprise {
  raisonSociale: string
  formeJuridique: string
  capital: string
  adresse: string
  codePostal: string
  ville: string
  telephone: string
  email: string
  siret: string
  rcs: string
  tvaIntra: string
  /** « 1 » : micro-entreprise en franchise, pas de TVA facturée. */
  franchiseTva: string
  iban: string
  bic: string
  conditionsPaiement: string
  mentions: string
}

/** Repris de l'affiche du magasin : il ne reste qu'à vérifier et compléter. */
export const ENTREPRISE_DEFAUT: Entreprise = {
  raisonSociale: "L'Épicerie d'Aquí",
  formeJuridique: '',
  capital: '',
  adresse: '35 rue Maréchal Joffre',
  codePostal: '66600',
  ville: 'Vingrau',
  telephone: '07 70 80 12 35',
  email: 'lepiceriedaqui@orange.fr',
  siret: '',
  rcs: '',
  tvaIntra: '',
  franchiseTva: '',
  iban: '',
  bic: '',
  conditionsPaiement: '',
  mentions: '',
}

export const CHAMPS_ENTREPRISE = Object.keys(ENTREPRISE_DEFAUT) as Array<keyof Entreprise>

export const cleEntreprise = (champ: keyof Entreprise) => `ent.${champ}`

/** Une valeur jamais saisie prend la valeur par défaut ; une valeur effacée reste vide. */
export async function litEntreprise(): Promise<Entreprise> {
  const lignes = await db.reglages.where('cle').startsWith('ent.').toArray()
  const e = { ...ENTREPRISE_DEFAUT }
  for (const l of lignes) {
    const champ = l.cle.slice(4) as keyof Entreprise
    if (champ in e) e[champ] = l.valeur
  }
  return e
}

export function litLignes(f: Pick<Facture, 'lignes'>): LigneFacture[] {
  try {
    const l = JSON.parse(f.lignes || '[]')
    return Array.isArray(l) ? l : []
  } catch {
    return []
  }
}

const arrondi = (n: number) => Math.round(n * 100) / 100

export interface Totaux {
  ht: number
  tva: number
  ttc: number
  /** Détail par taux, exigé sur la facture quand plusieurs taux coexistent. */
  parTaux: Array<{ taux: number; base: number; montant: number }>
}

/**
 * Montants d'une ligne. Les prix de l'épicerie sont TTC : on part donc du TTC
 * (prix unitaire TTC arrondi au centime × quantité) et le HT s'en déduit.
 * Partir du HT arrondi puis rajouter la TVA ferait perdre ou gagner un centime.
 */
export function tauxRemiseFacture(l: LigneFacture, ancienneRemiseAssociation = false): number {
  const taux = l.remisePourcent ?? (ancienneRemiseAssociation ? 10 : 0)
  return Math.min(100, Math.max(0, Number.isFinite(taux) ? taux : 0))
}

export function montantsLigne(
  l: LigneFacture, franchise: boolean, remisePourcent = 0,
): { ht: number; ttc: number } {
  const tva = franchise ? 0 : (l.tva || 0)
  const unitaireTTC = arrondi((l.prixHT || 0) * (1 + tva / 100))
  const montantTtc = arrondi((l.quantite || 0) * unitaireTTC)
  const remise = Math.min(100, Math.max(0, Number.isFinite(remisePourcent) ? remisePourcent : 0))
  const ttc = remise > 0 ? arrondi(montantTtc * (100 - remise) / 100) : montantTtc
  return { ttc, ht: arrondi(ttc / (1 + tva / 100)) }
}

export function totaux(
  lignes: LigneFacture[], franchise: boolean,
  ancienneRemiseAssociation = false, appliquerRemises = true,
): Totaux {
  // Par taux : base HT = somme des HT des lignes (le document s'additionne),
  // TVA = TTC encaissé moins cette base.
  const parTaux = new Map<number, { ht: number; ttc: number }>()
  for (const l of lignes) {
    const tauxTva = franchise ? 0 : (l.tva || 0)
    const remise = appliquerRemises ? tauxRemiseFacture(l, ancienneRemiseAssociation) : 0
    const m = montantsLigne(l, franchise, remise)
    const cumul = parTaux.get(tauxTva) ?? { ht: 0, ttc: 0 }
    parTaux.set(tauxTva, { ht: cumul.ht + m.ht, ttc: cumul.ttc + m.ttc })
  }
  const detail = [...parTaux.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([taux, c]) => ({ taux, base: arrondi(c.ht), montant: arrondi(c.ttc - c.ht) }))
  const ttc = arrondi(detail.reduce((s, d) => s + d.base + d.montant, 0))
  const ht = arrondi(detail.reduce((s, d) => s + d.base, 0))
  return { ht, tva: arrondi(ttc - ht), ttc, parTaux: detail }
}

/**
 * Numéro suivant pour l'année : 2026-0001, 2026-0002…
 * La loi impose une suite continue, sans trou : on repart du plus grand existant.
 */
export async function prochainNumero(annee: string, type: TypeDocument = 'facture'): Promise<string> {
  const factures = await db.factures.toArray()
  // Les devis ont leur propre suite (D-2026-0001) : ils ne trouent pas celle des factures.
  const prefixe = type === 'devis' ? `D-${annee}-` : `${annee}-`
  const max = factures
    .map((f) => f.numero)
    .filter((n) => n.startsWith(prefixe))
    .map((n) => Number.parseInt(n.slice(prefixe.length), 10))
    .filter((n) => Number.isFinite(n))
    .reduce((a, b) => Math.max(a, b), 0)
  return `${prefixe}${String(max + 1).padStart(4, '0')}`
}

export const MODES_PAIEMENT = ['Espèces', 'Carte bancaire', 'Chèque', 'Virement']

export const TAUX_TVA = [5.5, 10, 20, 2.1, 0]

export const estDevis = (f: Pick<Facture, 'type'>) => f.type === 'devis'

/** Durée de validité proposée pour un devis, modifiable sur chacun. */
export const VALIDITE_DEVIS_JOURS = 30

function ajouteJours(jour: string, n: number): string {
  const d = new Date(`${jour}T12:00:00`)
  d.setDate(d.getDate() + n)
  const p = (x: number) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Document vierge, prêt à remplir. */
export async function nouveauDocument(type: TypeDocument, date: string): Promise<Facture> {
  return {
    id: crypto.randomUUID(), type, lien: '',
    numero: await prochainNumero(date.slice(0, 4), type), date, dateVente: '',
    // Sur un devis, l'échéance est la date de fin de validité.
    echeance: type === 'devis' ? ajouteJours(date, VALIDITE_DEVIS_JOURS) : '',
    clientNom: '', clientAdresse: '', clientCodePostal: '', clientVille: '',
    clientTelephone: '', clientEmail: '', clientSiret: '', clientTva: '',
    lignes: '[]', modePaiement: '', acquittee: 0, remiseAssociation: false, note: '', creeLe: new Date().toISOString(),
  }
}

/**
 * Transforme un devis accepté en facture : même client, mêmes articles, datée
 * du jour avec le numéro de facture suivant. Le devis reste tel quel, relié à elle.
 */
export async function factureDepuisDevis(devis: Facture, date: string): Promise<Facture> {
  const f = await nouveauDocument('facture', date)
  Object.assign(f, {
    lien: devis.id, dateVente: devis.dateVente,
    clientNom: devis.clientNom, clientAdresse: devis.clientAdresse,
    clientCodePostal: devis.clientCodePostal, clientVille: devis.clientVille,
    clientTelephone: devis.clientTelephone, clientEmail: devis.clientEmail,
    clientSiret: devis.clientSiret, clientTva: devis.clientTva,
    lignes: devis.lignes, remiseAssociation: devis.remiseAssociation ?? false, note: devis.note,
  })
  await db.transaction('rw', db.factures, async () => {
    await db.factures.add(f)
    await db.factures.update(devis.id, { lien: f.id })
  })
  return f
}
