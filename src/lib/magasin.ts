import { supabase } from './supabase'

const historique = 'd5dcf94a-9826-4e46-9e89-1afcbd172a11'
let actif = ''

export async function ouvrirMagasin(userId: string) {
  const cle = 'haccp-magasin-compte-' + userId
  let id: string | null
  if (navigator.onLine) {
    const { data, error } = await supabase.from('magasins_membres')
      .select('magasin_id').eq('user_id', userId).single()
    if (error || !data) throw new Error('Impossible de vérifier le magasin de ce compte.')
    id = String(data.magasin_id)
    localStorage.setItem(cle, id)
  } else {
    id = localStorage.getItem(cle)
  }
  if (!id) throw new Error('Connectez cet appareil à Internet pour ouvrir ce magasin une première fois.')
  actif = id
}

export function magasinActif() {
  if (!actif) throw new Error('Magasin non ouvert.')
  return actif
}

export function nomDuStockage(nom: string) {
  return magasinActif() === historique ? nom : nom + '-' + actif
}
