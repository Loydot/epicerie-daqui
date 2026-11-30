import { createWorker, PSM } from 'tesseract.js'
import { normalise } from './format'

/** Synonymes fréquemment rencontrés dans les listes d'ingrédients. */
const ALLERGENES: Array<{ nom: string; termes: string[] }> = [
  { nom: 'Céréales contenant du gluten', termes: [
    'gluten', 'ble', 'orge', 'seigle', 'avoine', 'epeautre', 'kamut', 'khorasan',
    'malt', 'semoule de ble', 'boulgour', 'couscous', 'amidon de ble',
  ] },
  { nom: 'Crustacés', termes: [
    'crustace', 'crevette', 'crabe', 'homard', 'langoustine', 'ecrevisse', 'krill',
  ] },
  { nom: 'Œufs', termes: [
    'oeuf', 'albumine', 'ovalbumine', 'ovoproduit', 'blanc d oeuf', 'jaune d oeuf', 'lysozyme',
  ] },
  { nom: 'Poissons', termes: [
    'poisson', 'saumon', 'thon', 'anchois', 'cabillaud', 'morue', 'truite', 'sardine',
    'maquereau', 'hareng', 'colin', 'haddock', 'surimi',
  ] },
  { nom: 'Arachides', termes: ['arachide', 'cacahuete', 'peanut'] },
  { nom: 'Soja', termes: [
    'soja', 'soya', 'edamame', 'tofu', 'tempeh', 'miso', 'shoyu', 'proteine de soja',
    'farine de soja', 'lecithine de soja',
  ] },
  { nom: 'Lait', termes: [
    'lait', 'lactose', 'lactoserum', 'petit lait', 'caseine', 'caseinate', 'whey',
    'beurre', 'fromage', 'creme', 'yaourt', 'yogourt', 'ghee', 'lait en poudre',
  ] },
  { nom: 'Fruits à coque', termes: [
    'amande', 'noisette', 'noix', 'cajou', 'pecan', 'bresil', 'pistache', 'macadamia',
    'noix de queensland', 'pignon de pin',
  ] },
  { nom: 'Céleri', termes: ['celeri'] },
  { nom: 'Moutarde', termes: ['moutarde', 'graine de moutarde'] },
  { nom: 'Graines de sésame', termes: ['sesame', 'tahini', 'tahin'] },
  { nom: 'Anhydride sulfureux et sulfites', termes: [
    'sulfite', 'dioxyde de soufre', 'e220', 'e221', 'e222', 'e223', 'e224',
    'e225', 'e226', 'e227', 'e228',
  ] },
  { nom: 'Lupin', termes: ['lupin'] },
  { nom: 'Mollusques', termes: [
    'mollusque', 'moule', 'huitre', 'calmar', 'seiche', 'escargot', 'palourde',
    'coquille saint jacques', 'saint jacques', 'poulpe', 'encornet',
  ] },
]

export interface LectureEtiquette {
  allergenes: string[]
  texte: string
}

function nettoie(s: string): string {
  return normalise(s)
    .replace(/[œ]/g, 'oe')
    .replace(/[æ]/g, 'ae')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\be\s+(22[0-8])\b/g, 'e$1')
    .trim()
}

function distanceUneFrappe(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  let j = 0
  let differences = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue }
    if (++differences > 1) return false
    if (a.length > b.length) i++
    else if (b.length > a.length) j++
    else { i++; j++ }
  }
  return differences + Number(i < a.length || j < b.length) <= 1
}

function contientTerme(texte: string, termeBrut: string): boolean {
  const terme = nettoie(termeBrut)
  const expression = terme.split(' ').map((mot) => {
    const pluriel = /[sx]$/.test(mot) ? '' : '(?:s|x)?'
    return `${mot}${pluriel}`
  }).join(' +')
  if (new RegExp(`(?:^| )${expression}(?: |$)`).test(texte)) return true

  // L'OCR confond parfois une lettre sur les petits caractères imprimés.
  // Cette tolérance ne concerne que les mots suffisamment longs.
  if (terme.includes(' ') || terme.length < 6) return false
  return texte.split(' ').some((mot) => mot.length >= 5 && distanceUneFrappe(mot, terme))
}

async function imageContrastee(photo: string): Promise<string> {
  const reponse = await fetch(photo)
  const image = await createImageBitmap(await reponse.blob())
  try {
    const echelle = Math.min(1.5, 2700 / Math.max(image.width, image.height))
    const toile = document.createElement('canvas')
    toile.width = Math.round(image.width * echelle)
    toile.height = Math.round(image.height * echelle)
    const contexte = toile.getContext('2d')
    if (!contexte) return photo
    contexte.filter = 'grayscale(1) contrast(1.65) brightness(1.04)'
    contexte.drawImage(image, 0, 0, toile.width, toile.height)
    contexte.filter = 'none'
    return toile.toDataURL('image/png')
  } finally {
    image.close()
  }
}

/** Lit deux versions de l'étiquette et renvoie les pistes et le texte OCR complet à vérifier. */
export async function litAllergenesEtiquette(
  photo: string,
  progression?: (etat: string) => void,
): Promise<LectureEtiquette> {
  const worker = await createWorker('fra', 1, {
    logger: (message) => {
      if (message.status === 'recognizing text') {
        progression?.(`Lecture de l'étiquette… ${Math.round(message.progress * 50)} %`)
      } else if (message.status.includes('load')) {
        progression?.('Préparation de la lecture (connexion Internet nécessaire la première fois)…')
      }
    },
  })
  try {
    await worker.setParameters({ preserve_interword_spaces: '1' })
    const versions = [photo]
    try { versions.push(await imageContrastee(photo)) } catch { /* la photo d'origine reste analysée */ }

    const lectures: string[] = []
    for (let i = 0; i < versions.length; i++) {
      if (i === 1) await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })
      const { data } = await worker.recognize(versions[i])
      if (data.text.trim()) lectures.push(data.text.trim())
      progression?.(`Lecture de l'étiquette… ${Math.round(((i + 1) / versions.length) * 100)} %`)
    }

    const texte = [...new Set(lectures)].join('\n\n')
    const normaliseTexte = ` ${nettoie(texte)} `
    const allergenes = ALLERGENES
      .filter(({ termes }) => termes.some((terme) => contientTerme(normaliseTexte, terme)))
      .map(({ nom }) => nom)
    return { allergenes, texte }
  } finally {
    await worker.terminate()
  }
}
