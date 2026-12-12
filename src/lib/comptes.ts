import { supabase } from './supabase'

/**
 * Appels au service « comptes » (fonction Supabase). Lui seul peut créer des
 * comptes : il tient la clé secrète, l'application jamais.
 */
export interface Compte {
  magasin_id: string
  user_id: string
  role: 'gestionnaire' | 'employe'
  email: string
  provisoire: boolean
  derniere_connexion: string | null
}

export interface MagasinAdmin {
  id: string
  nom: string
  cree_le: string
  comptes: Compte[]
}

export async function appelComptes<T>(action: string, params: Record<string, unknown> = {}): Promise<T> {
  if (!navigator.onLine) throw new Error('Il faut du réseau pour gérer les comptes.')
  const { data, error } = await supabase.functions.invoke('comptes', { body: { action, ...params } })
  if (error) {
    // Le message utile est dans le corps de la réponse.
    let message = error.message
    try {
      const corps = await (error as { context?: Response }).context?.json()
      if (corps?.erreur) message = corps.erreur
    } catch { /* corps illisible : on garde le message général */ }
    throw new Error(message)
  }
  if (data?.erreur) throw new Error(data.erreur)
  return data as T
}

export const NOMS_ROLES = { gestionnaire: 'Gérant', employe: 'Employé' } as const

/** Le compte connecté doit-il remplacer son mot de passe provisoire ? */
export async function doitChangerMotDePasse(): Promise<boolean> {
  const { data } = await supabase.auth.getSession()
  return Boolean(data.session?.user.user_metadata?.doit_changer_mdp)
}

export async function changeMotDePasse(motDePasse: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password: motDePasse, data: { doit_changer_mdp: false } })
  if (error) {
    throw new Error(/should be different|same/i.test(error.message)
      ? 'Choisissez un mot de passe différent du provisoire.'
      : /at least|short|weak/i.test(error.message)
        ? 'Mot de passe trop court ou trop simple : au moins 8 caractères.'
        : `Changement impossible : ${error.message}`)
  }
}
