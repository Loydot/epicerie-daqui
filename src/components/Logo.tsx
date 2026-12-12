import { useLiveQuery } from 'dexie-react-hooks'
import { getReglage } from '../db/db'
import { CLE_LOGO } from '../lib/logo'

interface Props {
  /** Hauteur du logo, en pixels. */
  hauteur?: number
  className?: string
}

/**
 * Le logo du magasin, lu dans ses réglages. Posé sur une plaque blanche pour
 * rester lisible en thème sombre. Rien n'est affiché tant qu'il n'y en a pas.
 */
export default function Logo({ hauteur = 48, className = '' }: Props) {
  // Avant la connexion, aucun magasin n'est ouvert : lire ses réglages lèverait
  // une erreur. On n'affiche alors simplement pas de logo.
  const logo = useLiveQuery(async () => {
    try { return await getReglage(CLE_LOGO) } catch { return '' }
  }, [], '') ?? ''
  if (!logo) return null
  const marge = Math.max(3, Math.round(hauteur * 0.07))
  return (
    <span
      className={className}
      style={{
        display: 'inline-flex',
        padding: marge,
        background: '#fff',
        borderRadius: Math.max(4, Math.round(hauteur * 0.1)),
        flex: '0 0 auto',
        lineHeight: 0,
      }}
    >
      <img src={logo} alt="Logo du magasin" height={hauteur}
        style={{ display: 'block', height: hauteur, width: 'auto' }} />
    </span>
  )
}
