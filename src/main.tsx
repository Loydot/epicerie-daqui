import { createRoot } from 'react-dom/client'
import './index.css'
import Connexion from './components/Connexion'
import { supabase } from './lib/supabase'
import { ouvrirMagasin } from './lib/magasin'

const root = createRoot(document.getElementById('root')!)
let compte: string | null | undefined
async function ouvrir(userId: string | null) {
  if (compte === userId) return
  if (compte !== undefined) { location.reload(); return }
  compte = userId
  if (!userId) {
    root.render(<Connexion surConnexion={() => location.reload()} />)
    return
  }
  try {
    await ouvrirMagasin(userId)
    const { default: App } = await import('./App')
    root.render(<App />)
  } catch (e) {
    root.render(<main className="carte"><p>{(e as Error).message}</p>
      <button onClick={() => location.reload()}>Réessayer</button>
      <button onClick={() => void supabase.auth.signOut()}>Changer de compte</button></main>)
  }
}
supabase.auth.onAuthStateChange((_event, session) => {
  window.setTimeout(() => void ouvrir(session?.user.id ?? null), 0)
})
