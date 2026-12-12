import { useState } from 'react'
import { changeMotDePasse } from '../lib/comptes'
import { supabase } from '../lib/supabase'
import { IconeAlerte } from './Icones'

interface Props {
  /** Écran imposé à la première connexion, ou simple formulaire dans les réglages. */
  impose?: boolean
  surFini: () => void
}

/** Remplace le mot de passe : imposé tant que le compte a un mot de passe provisoire. */
export default function ChoixMotDePasse({ impose = false, surFini }: Props) {
  const [mdp, setMdp] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [erreur, setErreur] = useState('')
  const [enCours, setEnCours] = useState(false)

  const valide = async (e: React.FormEvent) => {
    e.preventDefault()
    setErreur('')
    if (mdp.length < 8) { setErreur('Au moins 8 caractères.'); return }
    if (mdp !== confirmation) { setErreur('Les deux mots de passe ne sont pas identiques.'); return }
    setEnCours(true)
    try {
      await changeMotDePasse(mdp)
      setMdp(''); setConfirmation('')
      surFini()
    } catch (e) {
      setErreur((e as Error).message)
    } finally {
      setEnCours(false)
    }
  }

  const formulaire = (
    <form className="carte pile" style={impose ? { width: '100%', maxWidth: 380 } : undefined} onSubmit={valide}>
      <h2>{impose ? 'Choisissez votre mot de passe' : 'Changer mon mot de passe'}</h2>
      {impose && (
        <p className="petit doux">
          Vous vous êtes connecté avec un mot de passe provisoire. Choisissez-en un à vous :
          c'est lui que vous utiliserez ensuite.
        </p>
      )}
      <div>
        <label htmlFor="mdp1">Nouveau mot de passe</label>
        <input id="mdp1" type="password" autoComplete="new-password" value={mdp} onChange={(e) => setMdp(e.target.value)} />
      </div>
      <div>
        <label htmlFor="mdp2">Le même, une seconde fois</label>
        <input id="mdp2" type="password" autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
      </div>
      {erreur && <p className="petit" style={{ color: 'var(--danger)' }}><IconeAlerte /> {erreur}</p>}
      <button type="submit" className="principal" disabled={enCours}>{enCours ? 'Enregistrement…' : 'Enregistrer'}</button>
      {impose && (
        <button type="button" className="discret" onClick={() => void supabase.auth.signOut()}>Se déconnecter</button>
      )}
    </form>
  )

  if (!impose) return formulaire
  return <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 20 }}>{formulaire}</div>
}
