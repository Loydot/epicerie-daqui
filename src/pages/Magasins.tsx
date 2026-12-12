import { useEffect, useState } from 'react'
import { appelComptes, type MagasinAdmin } from '../lib/comptes'
import { dateFr } from '../lib/format'
import { LigneCompte, MotDePasseProvisoire } from '../components/Comptes'

/** Réservé à l'administrateur : les magasins clients et leurs comptes. */
export default function Magasins() {
  const [magasins, setMagasins] = useState<MagasinAdmin[] | null>(null)
  const [erreur, setErreur] = useState('')
  const [nom, setNom] = useState('')
  const [email, setEmail] = useState('')
  const [enCours, setEnCours] = useState(false)
  const [resultat, setResultat] = useState<{ email: string; motDePasse: string } | null>(null)

  const charge = () => appelComptes<{ magasins: MagasinAdmin[] }>('magasins')
    .then((r) => { setMagasins(r.magasins); setErreur('') })
    .catch((e) => setErreur((e as Error).message))
  useEffect(() => { void charge() }, [])

  const cree = async () => {
    if (!confirm(`Créer le magasin « ${nom.trim()} » avec le compte gérant ${email.trim()} ?`)) return
    setEnCours(true); setErreur('')
    try {
      const r = await appelComptes<{ email: string; motDePasse: string }>('creer_magasin', { nom, email })
      setResultat(r); setNom(''); setEmail(''); void charge()
    } catch (e) { setErreur((e as Error).message) } finally { setEnCours(false) }
  }

  const reinitialise = async (user: string, mail: string) => {
    if (!confirm(`Donner un nouveau mot de passe provisoire à ${mail} ?`)) return
    try {
      const r = await appelComptes<{ motDePasse: string }>('reinitialiser', { user_id: user })
      setResultat({ email: mail, motDePasse: r.motDePasse }); void charge()
    } catch (e) { setErreur((e as Error).message) }
  }

  return (
    <div className="pile">
      {erreur && <div className="carte"><p style={{ color: 'var(--danger)' }}>{erreur}</p></div>}
      {resultat && <MotDePasseProvisoire {...resultat} surFermer={() => setResultat(null)} />}

      <div className="carte pile">
        <h2>Nouveau magasin</h2>
        <p className="petit doux">Crée le magasin, vide, et le compte de son gérant avec un mot de passe provisoire. Ses données sont séparées de tous les autres magasins.</p>
        <div><label htmlFor="m-nom">Nom du magasin</label><input id="m-nom" value={nom} onChange={(e) => setNom(e.target.value)} /></div>
        <div><label htmlFor="m-email">E-mail du gérant</label><input id="m-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" /></div>
        <button type="button" className="principal" disabled={enCours || !nom.trim() || !email.trim()} onClick={cree}>
          {enCours ? 'Création…' : 'Créer le magasin'}
        </button>
      </div>

      {magasins === null && !erreur && <div className="carte"><p className="petit doux">Chargement…</p></div>}
      {magasins?.map((m) => (
        <div key={m.id} className="carte pile">
          <div className="ligne-espace">
            <h2>{m.nom || 'Sans nom'}</h2>
            <span className="petit doux">depuis le {dateFr(m.cree_le.slice(0, 10))}</span>
          </div>
          <div className="liste">
            {m.comptes.map((c) => <LigneCompte key={c.user_id} c={c} surReinitialiser={() => void reinitialise(c.user_id, c.email)} />)}
          </div>
        </div>
      ))}
    </div>
  )
}
