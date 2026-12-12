import { magasinActif } from './magasin'

/**
 * La base du magasin ne peut être chargée qu'une fois le magasin ouvert (après
 * la connexion) : on ne l'importe donc qu'à la demande, jamais avant.
 */
export async function litLogo(): Promise<string> {
  try { magasinActif() } catch { return '' }
  const { getReglage } = await import('../db/db')
  return getReglage(CLE_LOGO)
}

/**
 * Le logo du magasin. Il n'est pas dans le code : chaque magasin dépose le sien
 * dans Factures → Entreprise, et il est rangé dans ses réglages synchronisés
 * (clé « ent.logo », image en data URL). Sans logo, rien ne s'affiche.
 */
export const CLE_LOGO = 'ent.logo'

/**
 * Proportions de la case du logo dans les PDF (largeur / hauteur). L'image y
 * est centrée sans être déformée, quelles que soient ses proportions.
 */
export const RAPPORT = 2 / 3

let cache: { source: string; jpeg: string } | null = null

/** Version JPEG pour les PDF : jsPDF ne sait pas placer un SVG. */
export async function logoPourPdf(largeurCible = 600): Promise<string | null> {
  const source = await litLogo()
  if (!source) return null
  if (cache?.source === source) return cache.jpeg
  try {
    const image = await new Promise<HTMLImageElement>((resolve, rejeter) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => rejeter(new Error('logo illisible'))
      img.src = source
    })
    const l = largeurCible
    const h = Math.round(l / RAPPORT)
    const canvas = document.createElement('canvas')
    canvas.width = l
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, l, h)
    const echelle = Math.min(l / image.width, h / image.height)
    const w = image.width * echelle
    const hh = image.height * echelle
    ctx.drawImage(image, (l - w) / 2, (h - hh) / 2, w, hh)
    cache = { source, jpeg: canvas.toDataURL('image/jpeg', 0.92) }
    return cache.jpeg
  } catch {
    // Pas de logo : les documents restent lisibles sans.
    return null
  }
}
