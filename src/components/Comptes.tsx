import { useEffect, useState } from 'react'
import { appelComptes, NOMS_ROLES, type Compte } from '../lib/comptes'
import { dateHeureFr } from '../lib/format'
import ChoixMotDePasse from './ChoixMotDePasse'

/** Affiche une seule fois le mot de passe provisoire, à transmettre à la personne. */
export function MotDePasseProvisoire({ email, motDePasse, surFermer }: { email: string; motDePasse: string; surFermer: () => void }) {
  const [copie, setCopie] = useState(false)
  return (
    <div className="carte pile" style={{ borderColor: 'var(--accent)' }}>
      <h2>Compte prêt</h2>
      <p className="petit">Transmettez ces deux informations à la personne. Le mot de passe ne sera <strong>plus affiché</strong> ensuite ; elle devra le changer à sa première connexion.</p>
      <div><label>Identifiant</label><div className="mono">{email}</div></div>
      <div><label>Mot de passe provisoire</label><div className="mono" style={{ fontSize: '1.2rem', letterSpacing: 1 }}>{motDePasse}</div></div>
      <div className="ligne">
        <button type="button" className="champ" onClick={async () => {
          try { await navigator.clipboard.writeText(`Identifiant : ${email}\nMot de passe provisoire : ${motDePasse}`); setCopie(true) } catch { /* copie refusée */ }
        }}>{copie ? 'Copié' : 'Copier'}</button>
        <button type="button" className="champ principal" onClick={surFermer}>C'est noté</button>
      </div>
    </div>
  )
}

export function LigneCompte({ c, surReinitialiser }: { c: Compte; surReinitialiser?: () => void }) {
  return (
    <div className="item">
      <div className="item-corps">
        <div className="item-nom">{c.email}</div>
        <div className="petit doux">
          {NOMS_ROLES[c.role] ?? c.role}
          {c.provisoire ? ' · mot de passe provisoire' : ''}
          {c.derniere_connexion ? ` · vu le ${dateHeureFr(c.derniere_connexion)}` : ' · jamais connecté'}
        </div>
      </div>
      {surReinitialiser && <button type="button" className="discret" onClick={surReinitialiser}>Nouveau mot de passe</button>}
    </div>
  )
}

/** Carte des réglages : comptes du magasin, ajout par le gérant, son propre mot de passe. */
export default function ComptesDuMagasin() {
  const [comptes, setComptes] = useState<Compte[] | null>(null)
  const [gerant, setGerant] = useState(false)
  const [erreur, setErreur] = useState('')
  const [ajout, setAjout] = useState(false)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'employe' | 'gestionnaire'>('employe')
  const [enCours, setEnCours] = useState(false)
  const [resultat, setResultat] = useState<{ email: string; motDePasse: string } | null>(null)
  const [changeMdp, setChangeMdp] = useState(false)
  const [mdpChange, setMdpChange] = useState(false)

  const charge = () => appelComptes<{ comptes: Compte[]; gerant: boolean }>('membres')
    .then((r) => { setComptes(r.comptes); setGerant(r.gerant); setErreur('') })
    .catch((e) => setErreur((e as Error).message))
  useEffect(() => { void charge() }, [])

  const ajoute = async () => {
    setEnCours(true); setErreur('')
    try {
      const r = await appelComptes<{ email: string; motDePasse: string }>('ajouter_membre', { email, role })
      setResultat(r); setEmail(''); setAjout(false); void charge()
    } catch (e) { setErreur((e as Error).message) } finally { setEnCours(false) }
  }

  const reinitialise = async (c: Compte) => {
    if (!confirm(`Donner un nouveau mot de passe provisoire à ${c.email} ? L'ancien ne marchera plus.`)) return
    try {
      const r = await appelComptes<{ motDePasse: string }>('reinitialiser', { user_id: c.user_id })
      setResultat({ email: c.email, motDePasse: r.motDePasse }); void charge()
    } catch (e) { setErreur((e as Error).message) }
  }

  return (
    <div className="carte pile">
      <h2>Comptes du magasin</h2>
      {erreur && <p className="petit" style={{ color: 'var(--danger)' }}>{erreur}</p>}
      {resultat && <MotDePasseProvisoire {...resultat} surFermer={() => setResultat(null)} />}
      {comptes === null && !erreur && <p className="petit doux">Chargement…</p>}
      {comptes && (
        <div className="liste">
          {comptes.map((c) => <LigneCompte key={c.user_id} c={c} surReinitialiser={gerant ? () => void reinitialise(c) : undefined} />)}
        </div>
      )}
      {gerant && !ajout && <button type="button" onClick={() => setAjout(true)}>Ajouter un compte</button>}
      {gerant && ajout && (
        <div className="pile">
          <div>
            <label htmlFor="cpt-email">Adresse e-mail de la personne</label>
            <input id="cpt-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
          </div>
          <div className="puces">
            <button type="button" className={role === 'employe' ? 'actif' : ''} onClick={() => setRole('employe')}>Employé</button>
            <button type="button" className={role === 'gestionnaire' ? 'actif' : ''} onClick={() => setRole('gestionnaire')}>Gérant</button>
          </div>
          <p className="petit doux">Un gérant peut aussi ajouter des comptes. Les deux voient et saisissent les mêmes données.</p>
          <div className="ligne">
            <button type="button" className="champ" onClick={() => setAjout(false)}>Annuler</button>
            <button type="button" className="champ principal" disabled={enCours || !email.trim()} onClick={ajoute}>
              {enCours ? 'Création…' : 'Créer le compte'}
            </button>
          </div>
        </div>
      )}
      {mdpChange && <p className="petit">Mot de passe changé.</p>}
      {!changeMdp
        ? <button type="button" className="discret" onClick={() => { setChangeMdp(true); setMdpChange(false) }}>Changer mon mot de passe</button>
        : <ChoixMotDePasse surFini={() => { setChangeMdp(false); setMdpChange(true) }} />}
    </div>
  )
}
