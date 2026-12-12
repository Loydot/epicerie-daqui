import { useEffect, useState } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import Accueil from './pages/Accueil'
import Scan from './pages/Scan'
import Catalogue from './pages/Catalogue'
import ProduitDetail from './pages/ProduitDetail'
import Controles from './pages/Controles'
import Temperatures from './pages/Temperatures'
import Receptions from './pages/Receptions'
import Dlc from './pages/Dlc'
import Nettoyage from './pages/Nettoyage'
import Registres from './pages/Registres'
import Commandes from './pages/Commandes'
import CommandeDetail from './pages/CommandeDetail'
import Factures from './pages/Factures'
import FactureDetail from './pages/FactureDetail'
import Reglages from './pages/Reglages'
import Sauvegardes from './pages/Sauvegardes'
import Magasins from './pages/Magasins'
import ChoixMotDePasse from './components/ChoixMotDePasse'
import Connexion from './components/Connexion'
import { amorceSiVide } from './db/seed'
import { supabase } from './lib/supabase'
import { surveilleLeReseau } from './lib/enrichissement'
import { demarreLaSynchronisation } from './lib/sync'

export default function App() {
  const [pret, setPret] = useState(false)
  const [connecte, setConnecte] = useState<boolean | null>(null)
  // Mot de passe provisoire : à remplacer avant d'entrer dans l'application.
  const [provisoire, setProvisoire] = useState(false)

  useEffect(() => { void amorceSiVide().finally(() => setPret(true)) }, [])

  // La session est conservée sur l'appareil : au lancement suivant on entre
  // directement, y compris sans réseau.
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      setConnecte(Boolean(data.session))
      setProvisoire(Boolean(data.session?.user.user_metadata?.doit_changer_mdp))
    })
    const { data: abonnement } = supabase.auth.onAuthStateChange((_evenement, session) => {
      setConnecte(Boolean(session))
      setProvisoire(Boolean(session?.user.user_metadata?.doit_changer_mdp))
    })
    return () => abonnement.subscription.unsubscribe()
  }, [])

  // Complète les fiches scannées hors ligne dès que le réseau revient.
  useEffect(() => (connecte ? surveilleLeReseau() : undefined), [connecte])

  // Échange permanent avec le serveur tant qu'on est connecté.
  useEffect(() => (connecte ? demarreLaSynchronisation() : undefined), [connecte])

  if (connecte === null) return null
  if (!connecte) return <Connexion surConnexion={() => setConnecte(true)} />
  if (provisoire) return <ChoixMotDePasse impose surFini={() => setProvisoire(false)} />
  if (!pret) return null

  // HashRouter : l'appli marche telle quelle sur GitHub Pages et en ouverture directe.
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Accueil />} />
          <Route path="scan" element={<Scan />} />
          <Route path="catalogue" element={<Catalogue />} />
          <Route path="produit/:id" element={<ProduitDetail />} />
          <Route path="controles" element={<Controles />} />
          <Route path="temperatures" element={<Temperatures />} />
          <Route path="receptions" element={<Receptions />} />
          <Route path="dlc" element={<Dlc />} />
          <Route path="nettoyage" element={<Nettoyage />} />
          <Route path="registres" element={<Registres />} />
          <Route path="commandes" element={<Commandes />} />
          <Route path="commande/:id" element={<CommandeDetail />} />
          <Route path="factures" element={<Factures />} />
          <Route path="facture/:id" element={<FactureDetail />} />
          <Route path="reglages" element={<Reglages />} />
          <Route path="sauvegardes" element={<Sauvegardes />} />
          <Route path="magasins" element={<Magasins />} />
          <Route path="*" element={<Accueil />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
