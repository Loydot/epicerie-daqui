import { useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getReglage, setReglage, uid } from '../db/db'
import type { CategorieCoupe, Ouverture } from '../db/types'
import { normalise } from '../lib/format'
import { photoReduite } from '../lib/photo'
import { useOperateur } from '../lib/operateur'
import { IconeCorbeille, IconePlus, IconeRecherche, IconeValide } from '../components/Icones'

/** L'ordre des rayons de la coupe, tel qu'on les range au magasin. */
const DE_BASE: Array<{ cle: CategorieCoupe; nom: string }> = [
  { cle: 'charcuterie', nom: 'Charcuterie' },
  { cle: 'boucherie', nom: 'Boucherie' },
  { cle: 'fromage', nom: 'Fromage' },
  { cle: 'traiteur', nom: 'Traiteur' },
]

/** Rayons ajoutés à la main, partagés entre appareils (réglage synchronisé). */
const CLE_RAYONS = 'rayonsCoupe'

function litRayons(valeur: string): string[] {
  try {
    const l = JSON.parse(valeur)
    return Array.isArray(l) ? l.filter((x) => typeof x === 'string' && x.trim()) : []
  } catch {
    return []
  }
}

/** Les rayons de base puis ceux ajoutés, et « + » pour en créer un. */
function useCategories() {
  const ajoutes = useLiveQuery(async () => litRayons(await getReglage(CLE_RAYONS)), [], []) ?? []
  const categories = [...DE_BASE, ...ajoutes.map((n) => ({ cle: n, nom: n }))]
  const ajoute = async (): Promise<string> => {
    const nom = prompt('Nom du nouveau rayon :')?.trim()
    if (!nom) return ''
    const existant = categories.find((c) => normalise(c.nom) === normalise(nom))
    if (existant) return existant.cle
    await setReglage(CLE_RAYONS, JSON.stringify([...ajoutes, nom]))
    return nom
  }
  return { categories, ajoute }
}

/** Bouton « Prendre une photo » : ouvre l'appareil photo sur téléphone. */
function ChoixPhoto({ photo, surPhoto, nomFichier = 'photo-coupe', description, apercuVisible = true }: {
  photo: string
  surPhoto: (p: string) => void
  nomFichier?: string
  description: string
  apercuVisible?: boolean
}) {
  const [enCours, setEnCours] = useState(false)
  const [agrandie, setAgrandie] = useState(false)
  const [niveauZoom, setNiveauZoom] = useState(1)
  const appareil = useRef<HTMLInputElement>(null)
  const galerie = useRef<HTMLInputElement>(null)
  const lit = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setEnCours(true)
    try { surPhoto(await photoReduite(f)) } catch { alert('Impossible de lire cette photo.') }
    finally { setEnCours(false) }
  }
  const telecharge = () => {
    if (!photo) return
    const lien = document.createElement('a')
    lien.href = photo
    lien.download = `${normalise(nomFichier).replace(/[^a-z0-9]+/g, '-') || 'photo-coupe'}.jpg`
    lien.click()
  }
  const ouvreZoom = () => { setNiveauZoom(1); setAgrandie(true) }
  return (
    <div className="pile">
      {photo && (
        <>
          {apercuVisible && (
            <button type="button" className="photo-coupe-apercu" onClick={ouvreZoom} aria-label="Agrandir la photo">
              <img src={photo} alt={description} />
            </button>
          )}
          <div className="ligne" style={{ flexWrap: 'wrap' }}>
            <button type="button" className="champ" onClick={ouvreZoom}>
              {apercuVisible ? 'Agrandir la photo' : "Voir l'étiquette"}
            </button>
            <button type="button" className="champ" onClick={telecharge}>Télécharger la photo</button>
          </div>
          {agrandie && (
              <div className="photo-coupe-zoom" role="dialog" aria-modal="true" aria-label={`${description} agrandie`}
              onClick={() => setAgrandie(false)}>
              <button type="button" className="photo-coupe-fermer" onClick={() => setAgrandie(false)}>Fermer</button>
              <div className="photo-coupe-commandes" onClick={(e) => e.stopPropagation()}>
                <button type="button" aria-label="Réduire le zoom" disabled={niveauZoom === 1}
                  onClick={() => setNiveauZoom((n) => Math.max(1, n - 0.5))}>−</button>
                <span>Zoom {niveauZoom}×</span>
                <button type="button" aria-label="Augmenter le zoom" disabled={niveauZoom === 3}
                  onClick={() => setNiveauZoom((n) => Math.min(3, n + 0.5))}>+</button>
                <button type="button" className="champ" onClick={telecharge}>Télécharger la photo</button>
              </div>
              <div className="photo-coupe-zone" onClick={(e) => e.stopPropagation()}>
                <img src={photo} alt={`${description} agrandie`}
                  style={niveauZoom === 1 ? undefined : {
                    width: `${niveauZoom * 80}vw`, maxWidth: 'none', maxHeight: 'none',
                  }} />
              </div>
            </div>
          )}
        </>
      )}
      <div className="ligne" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="champ" disabled={enCours} onClick={() => appareil.current?.click()}>
          {enCours ? 'Photo…' : 'Prendre une photo'}
        </button>
        <button type="button" className="champ" disabled={enCours} onClick={() => galerie.current?.click()}>
          Choisir une photo
        </button>
        {photo && <button type="button" onClick={() => { if (confirm('Retirer la photo ?')) surPhoto('') }}>Retirer</button>}
      </div>
      {/* Avec « capture » : l'appareil photo. Sans : la galerie et les fichiers. */}
      <input ref={appareil} type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={lit} />
      <input ref={galerie} type="file" accept="image/*" style={{ display: 'none' }} onChange={lit} />
    </div>
  )
}

/** OCR en français : les pistes restent éditables et doivent être vérifiées. */
function LectureAllergenes({ id, photo, valeur, surValeur }: {
  id: string
  photo: string
  valeur: string
  surValeur: (v: string) => void
}) {
  const [enCours, setEnCours] = useState(false)
  const [etat, setEtat] = useState('')
  const [texteLu, setTexteLu] = useState('')
  const analyse = async () => {
    if (!photo) return
    setEnCours(true)
    setEtat('Démarrage de la lecture…')
    try {
      const { litAllergenesEtiquette } = await import('../lib/allergenes')
      const lecture = await litAllergenesEtiquette(photo, setEtat)
      setTexteLu(lecture.texte)
      if (lecture.allergenes.length) {
        // Une nouvelle lecture complète la saisie : elle ne remplace jamais
        // les allergènes déjà notés manuellement.
        const dejaSaisis = valeur.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean)
        const cles = new Set(dejaSaisis.map(normalise))
        const ajoutes = lecture.allergenes.filter((x) => !cles.has(normalise(x)))
        if (ajoutes.length) surValeur([...dejaSaisis, ...ajoutes].join(', '))
      }
      setEtat(lecture.allergenes.length
        ? `${lecture.allergenes.length} allergène${lecture.allergenes.length > 1 ? 's' : ''} possible${lecture.allergenes.length > 1 ? 's' : ''} détecté${lecture.allergenes.length > 1 ? 's' : ''} — à vérifier sur l'étiquette.`
        : "Aucun allergène reconnu : vérifie l'étiquette et complète la liste toi-même.")
    } catch {
      setEtat("Lecture impossible. Vérifie la connexion, puis réessaie ou saisis les allergènes manuellement.")
    } finally {
      setEnCours(false)
    }
  }
  return (
    <div className="pile">
      <button type="button" className="champ" disabled={!photo || enCours} onClick={() => void analyse()}>
        {enCours ? etat || 'Lecture…' : "Lire les allergènes de l'étiquette"}
      </button>
      <div>
        <label htmlFor={id}>Allergènes repérés (à vérifier)</label>
        <textarea id={id} rows={2} value={valeur} placeholder="Ex. lait, moutarde, fruits à coque…"
          onChange={(e) => surValeur(e.target.value)} />
      </div>
      {texteLu && (
        <details>
          <summary className="petit">Afficher le texte lu sur l'étiquette</summary>
          <textarea aria-label="Texte reconnu sur l'étiquette" rows={6} value={texteLu} readOnly />
        </details>
      )}
      <p className="petit doux">La détection peut se tromper ou en manquer. Vérifie toujours la liste d'ingrédients sur la photo.</p>
      {etat && !enCours && <p className="petit doux" role="status">{etat}</p>}
    </div>
  )
}

/** Nom affiché, y compris pour une catégorie qui n'est plus dans la liste (ancien « Autre »). */
const nomDe = (cle: string, categories: Array<{ cle: string; nom: string }>) =>
  categories.find((c) => c.cle === cle)?.nom ?? (cle === 'autre' || !cle ? 'Autre' : cle)

/** « 2026-10-26T09:12 » à l'heure locale : c'est ce qu'attend un champ datetime-local. */
function maintenant(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

/** Date locale seule, sans forcer l'utilisateur à préciser une heure. */
function dateLocale(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function quand(iso: string): string {
  if (!iso) return '—'
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)
  if (Number.isNaN(d.getTime())) return '—'
  const options: Intl.DateTimeFormatOptions = {
    weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit',
    ...(iso.length > 10 ? { hour: '2-digit', minute: '2-digit' } : {}),
  }
  return d.toLocaleString('fr-FR', options)
}

/** « aujourd'hui », « hier », « il y a 4 jours ». */
function depuis(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)
  if (Number.isNaN(d.getTime())) return ''
  const jour = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const n = Math.round((jour(new Date()) - jour(d)) / 86_400_000)
  if (n <= 0) return 'aujourd’hui'
  if (n === 1) return 'hier'
  return `il y a ${n} jours`
}

/**
 * Dans le catalogue, la recherche est celle du catalogue : on la reçoit en
 * « recherche » et l'on n'affiche pas la sienne.
 */
export default function ALaCoupe({ recherche }: { recherche?: string } = {}) {
  const [operateur] = useOperateur()
  const { categories, ajoute } = useCategories()
  const [qLocal, setQ] = useState('')
  const integre = recherche !== undefined
  const q = integre ? recherche : qLocal
  const [filtre, setFiltre] = useState<CategorieCoupe | ''>('')
  const [voirFinies, setVoirFinies] = useState(true)
  const [ouvert, setOuvert] = useState(false)
  const [nom, setNom] = useState('')
  const [categorie, setCategorie] = useState<CategorieCoupe>('fromage')
  const [date, setDate] = useState(dateLocale())
  const [heure, setHeure] = useState('')
  const [detail, setDetail] = useState('')
  const [photo, setPhoto] = useState('')
  const [photoEtiquette, setPhotoEtiquette] = useState('')
  const [allergenes, setAllergenes] = useState('')

  const toutes = useLiveQuery(() => db.ouvertures.toArray(), [], []) ?? []

  const groupes = useMemo(() => {
    const mots = normalise(q).split(/\s+/).filter(Boolean)
    const gardees = toutes
      .filter((o) => !filtre || o.categorie === filtre)
      .filter((o) => voirFinies || !o.finiLe)
      .filter((o) => {
        const texte = normalise(`${o.nom} ${o.note}`)
        return mots.every((m) => texte.includes(m))
      })
      // La plus récemment ouverte en premier.
      .sort((a, b) => b.ouvertLe.localeCompare(a.ouvertLe))
    // Les rayons de la liste dans l'ordre, puis ceux de pièces plus anciennes.
    const cles = [...categories.map((c) => c.cle)]
    for (const o of gardees) if (!cles.includes(o.categorie || 'autre')) cles.push(o.categorie || 'autre')
    return cles
      .map((cle) => ({ cle, nom: nomDe(cle, categories), pieces: gardees.filter((o) => (o.categorie || 'autre') === cle) }))
      .filter((g) => g.pieces.length > 0)
  }, [toutes, q, filtre, voirFinies, categories])

  /** Les noms déjà saisis, pour ne pas les retaper à chaque nouvelle pièce. */
  const suggestions = useMemo(() => {
    const cle = normalise(nom)
    if (!cle) return []
    const vus = new Map<string, Ouverture>()
    for (const o of [...toutes].sort((a, b) => b.ouvertLe.localeCompare(a.ouvertLe))) {
      const k = normalise(o.nom)
      if (k.includes(cle) && k !== cle && !vus.has(k)) vus.set(k, o)
    }
    return [...vus.values()].slice(0, 5)
  }, [toutes, nom])

  const enregistre = async () => {
    if (!nom.trim() || !date) return
    await db.ouvertures.add({
      id: uid(), nom: nom.trim(), categorie, ouvertLe: `${date}${heure ? `T${heure}` : ''}`, finiLe: '',
      operateur, note: '', photo, photoEtiquette, allergenes, creeLe: new Date().toISOString(),
    })
    setNom('')
    setPhoto('')
    setPhotoEtiquette('')
    setAllergenes('')
    setDate(dateLocale())
    setHeure('')
    setOuvert(false)
  }

  const total = groupes.reduce((n, g) => n + g.pieces.length, 0)

  return (
    <div className="pile">
      <div className="carte pile">
        {integre ? <h2>À la coupe</h2> : (
          <div className="ligne">
            <IconeRecherche className="doux" />
            <input className="champ" placeholder="Chercher : brebis, jambon, terrine…" value={q}
              onChange={(e) => setQ(e.target.value)} autoComplete="off" />
          </div>
        )}
        <div className="puces">
          <button type="button" className={filtre === '' ? 'actif' : ''} onClick={() => setFiltre('')}>Tout</button>
          {categories.map((c) => (
            <button key={c.cle} type="button" className={filtre === c.cle ? 'actif' : ''}
              onClick={() => setFiltre(filtre === c.cle ? '' : c.cle)}>{c.nom}</button>
          ))}
          <button type="button" aria-label="Ajouter un rayon"
            onClick={async () => { const c = await ajoute(); if (c) setFiltre(c) }}>+</button>
        </div>
        <label className="ligne petit" style={{ gap: 8, margin: 0 }}>
          <input type="checkbox" style={{ width: 'auto', minHeight: 0 }} checked={voirFinies}
            onChange={(e) => setVoirFinies(e.target.checked)} />
          Afficher aussi les pièces terminées
        </label>
      </div>

      {!ouvert ? (
        <button type="button" className="principal haut large" onClick={() => { setDate(dateLocale()); setHeure(''); setOuvert(true) }}>
          <IconePlus /> Ouvrir une pièce
        </button>
      ) : (
        <div className="carte pile">
          <h2>Nouvelle pièce ouverte</h2>
          <div>
            <label htmlFor="c-nom">Article</label>
            <input id="c-nom" autoFocus value={nom} placeholder="Ex. Brebis Ossau-Iraty" autoComplete="off"
              onChange={(e) => setNom(e.target.value)} />
          </div>
          {suggestions.length > 0 && (
            <div className="liste">
              {suggestions.map((o) => (
                <button key={o.id} type="button" className="item"
                  onClick={() => { setNom(o.nom); setCategorie(o.categorie) }}>
                  <div className="item-corps"><div className="item-nom">{o.nom}</div></div>
                  <span className="petit doux">{nomDe(o.categorie, categories)}</span>
                </button>
              ))}
            </div>
          )}
          <div>
            <label>Rayon</label>
            <div className="puces">
              {categories.map((c) => (
                <button key={c.cle} type="button" className={categorie === c.cle ? 'actif' : ''}
                  onClick={() => setCategorie(c.cle)}>{c.nom}</button>
              ))}
              <button type="button" aria-label="Ajouter un rayon"
                onClick={async () => { const c = await ajoute(); if (c) setCategorie(c) }}>+</button>
            </div>
          </div>
          <div className="deux-champs">
            <div>
              <label htmlFor="c-date">Date d'ouverture</label>
              <input id="c-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div>
              <label htmlFor="c-heure">Heure (facultative)</label>
              <input id="c-heure" type="time" value={heure} onChange={(e) => setHeure(e.target.value)} />
            </div>
          </div>
          <div className="deux-champs photos-coupe">
            <div className="pile">
              <h3>Photo du produit</h3>
              <ChoixPhoto photo={photo} surPhoto={setPhoto} nomFichier={`${nom || 'produit'}-produit`} description="Photo du produit" />
            </div>
            <div className="pile">
              <h3>Photo de l'étiquette</h3>
              <ChoixPhoto photo={photoEtiquette} surPhoto={setPhotoEtiquette} nomFichier={`${nom || 'produit'}-etiquette`} description="Photo de l'étiquette" apercuVisible={false} />
              <LectureAllergenes id="allergenes-nouvelle-piece" photo={photoEtiquette}
                valeur={allergenes} surValeur={setAllergenes} />
            </div>
          </div>
          <div className="ligne">
            <button type="button" className="champ" onClick={() => setOuvert(false)}>Annuler</button>
            <button type="button" className="champ principal" disabled={!nom.trim() || !date} onClick={enregistre}>
              <IconeValide /> Enregistrer
            </button>
          </div>
        </div>
      )}

      {total === 0 && !(integre && q) && (
        <div className="carte vide">
          <p>{toutes.length === 0 ? 'Aucune pièce enregistrée pour l’instant.' : 'Rien ne correspond.'}</p>
        </div>
      )}

      {groupes.map((g) => (
        <div key={g.cle} className="carte pile">
          <div className="ligne-espace">
            <h2>{g.nom}</h2>
            <span className="petit doux">{g.pieces.length}</span>
          </div>
          <div className="liste">
            {g.pieces.map((o) => (
              <div key={o.id}>
                <button type="button" className="item" style={{ width: '100%', textAlign: 'left' }}
                  onClick={() => setDetail(detail === o.id ? '' : o.id)}>
                  {o.photo && <img className="vignette" src={o.photo} alt="" loading="lazy" />}
                  <div className="item-corps">
                    <div className="item-nom">{o.nom}</div>
                    <div className="petit doux">
                      Ouvert {quand(o.ouvertLe)} · {depuis(o.ouvertLe)}
                      {o.operateur && ` · ${o.operateur}`}
                    </div>
                    {o.allergenes && (
                      <div className="petit allergenes-piece">
                        <strong>Allergènes (à vérifier) :</strong> {o.allergenes}
                      </div>
                    )}
                  </div>
                  {o.finiLe
                    ? <span className="etiquette">Terminé</span>
                    : <span className="etiquette ok">En vente</span>}
                  {o.photoEtiquette && <span className="etiquette">Étiquette en photo</span>}
                </button>
                {detail === o.id && <EditionPiece piece={o} categories={categories} ajoute={ajoute} surFermer={() => setDetail('')} />}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function EditionPiece({ piece, categories, ajoute, surFermer }: {
  piece: Ouverture
  categories: Array<{ cle: string; nom: string }>
  ajoute: () => Promise<string>
  surFermer: () => void
}) {
  const maj = (m: Partial<Ouverture>) => void db.ouvertures.update(piece.id, m)
  return (
    <div className="pile" style={{ padding: '4px 0 14px' }}>
      <div>
        <label>Article</label>
        <input value={piece.nom} onChange={(e) => maj({ nom: e.target.value })} />
      </div>
      <div className="puces">
        {categories.map((c) => (
          <button key={c.cle} type="button" className={piece.categorie === c.cle ? 'actif' : ''}
            onClick={() => maj({ categorie: c.cle })}>{c.nom}</button>
        ))}
        <button type="button" aria-label="Ajouter un rayon"
          onClick={async () => { const c = await ajoute(); if (c) maj({ categorie: c }) }}>+</button>
      </div>
      <div className="deux-champs">
        <div>
          <label htmlFor={`ouvert-date-${piece.id}`}>Date d'ouverture</label>
          <input id={`ouvert-date-${piece.id}`} type="date" value={piece.ouvertLe.slice(0, 10)}
            onChange={(e) => maj({ ouvertLe: e.target.value
              ? `${e.target.value}${piece.ouvertLe.length > 10 ? `T${piece.ouvertLe.slice(11, 16)}` : ''}`
              : '' })} />
        </div>
        <div>
          <label htmlFor={`ouvert-heure-${piece.id}`}>Heure (facultative)</label>
          <input id={`ouvert-heure-${piece.id}`} type="time" value={piece.ouvertLe.length > 10 ? piece.ouvertLe.slice(11, 16) : ''}
            onChange={(e) => maj({ ouvertLe: `${piece.ouvertLe.slice(0, 10)}${e.target.value ? `T${e.target.value}` : ''}` })} />
        </div>
      </div>
      <div>
        <label>Note</label>
        <input value={piece.note} placeholder="Ex. lot, fournisseur…" onChange={(e) => maj({ note: e.target.value })} />
      </div>
      <div className="deux-champs photos-coupe">
        <div className="pile">
          <h3>Photo du produit</h3>
          <ChoixPhoto photo={piece.photo ?? ''} surPhoto={(p) => maj({ photo: p })}
            nomFichier={`${piece.nom}-produit`} description="Photo du produit" />
        </div>
        <div className="pile">
          <h3>Photo de l'étiquette</h3>
          <ChoixPhoto photo={piece.photoEtiquette ?? ''} surPhoto={(p) => maj({ photoEtiquette: p })}
            nomFichier={`${piece.nom}-etiquette`} description="Photo de l'étiquette" apercuVisible={false} />
          <LectureAllergenes id={`allergenes-${piece.id}`} photo={piece.photoEtiquette ?? ''}
            valeur={piece.allergenes ?? ''} surValeur={(allergenes) => maj({ allergenes })} />
        </div>
      </div>
      <div className="ligne">
        {piece.finiLe ? (
          <button type="button" className="champ" onClick={() => maj({ finiLe: '' })}>Remettre en vente</button>
        ) : (
          <button type="button" className="champ principal" onClick={() => { maj({ finiLe: maintenant() }); surFermer() }}>
            <IconeValide /> Pièce terminée
          </button>
        )}
        <button type="button" className="destructif" aria-label="Supprimer"
          onClick={() => {
            if (!confirm(`Supprimer « ${piece.nom} » ouvert ${quand(piece.ouvertLe)} ?`)) return
            void db.ouvertures.delete(piece.id)
            surFermer()
          }}>
          <IconeCorbeille />
        </button>
      </div>
    </div>
  )
}
