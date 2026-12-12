// Gestion des magasins et de leurs comptes.
//
// Tourne côté serveur parce que créer un compte demande la clé secrète
// (service role), qui ne doit jamais être dans l'application.
//
// Actions (POST { action, ... }) :
//   moi              → { admin, role, magasin }
//   magasins         → (administrateur) liste des magasins et de leurs comptes
//   creer_magasin    → (administrateur) { nom, email } : magasin + compte gérant
//   membres          → (gérant) comptes de son magasin
//   ajouter_membre   → (gérant) { email, role } : compte dans son magasin
//   reinitialiser    → (gérant du magasin, ou administrateur) { user_id }
//
// Les comptes créés reçoivent un mot de passe provisoire, renvoyé une seule
// fois à celui qui les crée ; l'application oblige à le changer à la première
// connexion (user_metadata.doit_changer_mdp).
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const reponse = (corps: unknown, statut = 200) =>
  new Response(JSON.stringify(corps), { status: statut, headers: { ...cors, 'Content-Type': 'application/json' } })

const erreur = (message: string, statut = 400) => reponse({ erreur: message }, statut)

/** 12 caractères sans ambiguïté de lecture (pas de 0/O, 1/l/I). */
function motDePasseProvisoire(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const octets = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(octets, (o) => alphabet[o % alphabet.length]).join('')
}

const emailValide = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return erreur('Méthode non permise.', 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // Qui appelle ? Vérifié par le serveur d'authentification, pas par le client.
  const jeton = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: qui, error: errQui } = await service.auth.getUser(jeton)
  if (errQui || !qui.user) return erreur('Connexion requise.', 401)
  const appelant = qui.user

  const { data: adm } = await service.from('administrateurs').select('user_id').eq('user_id', appelant.id).maybeSingle()
  const admin = Boolean(adm)
  const { data: rattachement } = await service.from('magasins_membres')
    .select('magasin_id, role, magasins(nom)').eq('user_id', appelant.id).maybeSingle()
  const monMagasin = rattachement?.magasin_id as string | undefined
  const gerant = rattachement?.role === 'gestionnaire'

  let corps: Record<string, unknown>
  try { corps = await req.json() } catch { return erreur('Requête illisible.') }
  const action = String(corps.action ?? '')

  /** Comptes d'un ou plusieurs magasins, avec leur e-mail. */
  const comptesDe = async (magasins: string[]) => {
    const { data: membres } = await service.from('magasins_membres')
      .select('magasin_id, user_id, role, cree_le').in('magasin_id', magasins)
    const sortie = []
    for (const m of membres ?? []) {
      const { data } = await service.auth.admin.getUserById(m.user_id)
      sortie.push({
        magasin_id: m.magasin_id, user_id: m.user_id, role: m.role,
        email: data.user?.email ?? '', provisoire: Boolean(data.user?.user_metadata?.doit_changer_mdp),
        derniere_connexion: data.user?.last_sign_in_at ?? null,
      })
    }
    return sortie
  }

  /** Crée le compte ; renvoie son id et le mot de passe provisoire. */
  const creeCompte = async (email: string) => {
    const motDePasse = motDePasseProvisoire()
    const { data, error } = await service.auth.admin.createUser({
      email, password: motDePasse, email_confirm: true,
      user_metadata: { doit_changer_mdp: true },
    })
    if (error || !data.user) {
      const deja = /already|registered|exists/i.test(error?.message ?? '')
      throw new Error(deja ? 'Cette adresse a déjà un compte.' : `Création du compte impossible : ${error?.message}`)
    }
    return { id: data.user.id, motDePasse }
  }

  try {
    switch (action) {
      case 'moi':
        return reponse({
          admin, role: rattachement?.role ?? null,
          // deno-lint-ignore no-explicit-any
          magasin: monMagasin ? { id: monMagasin, nom: (rattachement as any)?.magasins?.nom ?? '' } : null,
        })

      case 'magasins': {
        if (!admin) return erreur('Réservé à l’administrateur.', 403)
        const { data: magasins } = await service.from('magasins').select('id, nom, cree_le').order('cree_le')
        const comptes = await comptesDe((magasins ?? []).map((m) => m.id))
        return reponse({ magasins: (magasins ?? []).map((m) => ({ ...m, comptes: comptes.filter((c) => c.magasin_id === m.id) })) })
      }

      case 'creer_magasin': {
        if (!admin) return erreur('Réservé à l’administrateur.', 403)
        const nom = String(corps.nom ?? '').trim()
        const email = String(corps.email ?? '').trim().toLowerCase()
        if (!nom) return erreur('Indiquez le nom du magasin.')
        if (!emailValide(email)) return erreur('Adresse e-mail invalide.')
        const compte = await creeCompte(email)
        const magasinId = crypto.randomUUID()
        const etapes = [
          () => service.from('magasins').insert({ id: magasinId, nom }),
          () => service.from('magasins_membres').insert({ magasin_id: magasinId, user_id: compte.id, role: 'gestionnaire' }),
          () => service.from('reglages').insert([
            { magasin_id: magasinId, cle: 'magasin', valeur: nom },
            { magasin_id: magasinId, cle: 'ent.raisonSociale', valeur: nom },
            { magasin_id: magasinId, cle: 'ent.email', valeur: email },
          ]),
        ]
        for (const etape of etapes) {
          const { error } = await etape()
          if (error) {
            // Rien à moitié : on retire ce qui vient d'être créé pour ce magasin neuf.
            await service.from('reglages').delete().eq('magasin_id', magasinId)
            await service.from('magasins_membres').delete().eq('magasin_id', magasinId)
            await service.from('magasins').delete().eq('id', magasinId)
            await service.auth.admin.deleteUser(compte.id)
            return erreur(`Création du magasin impossible : ${error.message}`, 500)
          }
        }
        return reponse({ magasin: { id: magasinId, nom }, email, motDePasse: compte.motDePasse })
      }

      case 'membres': {
        if (!monMagasin) return erreur('Ce compte n’est rattaché à aucun magasin.', 403)
        return reponse({ comptes: await comptesDe([monMagasin]), gerant })
      }

      case 'ajouter_membre': {
        if (!monMagasin || !gerant) return erreur('Réservé au gérant du magasin.', 403)
        const email = String(corps.email ?? '').trim().toLowerCase()
        const role = corps.role === 'gestionnaire' ? 'gestionnaire' : 'employe'
        if (!emailValide(email)) return erreur('Adresse e-mail invalide.')
        const compte = await creeCompte(email)
        const { error } = await service.from('magasins_membres').insert({ magasin_id: monMagasin, user_id: compte.id, role })
        if (error) {
          await service.auth.admin.deleteUser(compte.id)
          return erreur(`Ajout impossible : ${error.message}`, 500)
        }
        return reponse({ email, role, motDePasse: compte.motDePasse })
      }

      case 'reinitialiser': {
        const cible = String(corps.user_id ?? '')
        const { data: m } = await service.from('magasins_membres').select('magasin_id').eq('user_id', cible).maybeSingle()
        if (!m) return erreur('Compte introuvable.', 404)
        if (!admin && !(gerant && m.magasin_id === monMagasin)) return erreur('Non autorisé.', 403)
        const motDePasse = motDePasseProvisoire()
        const { error } = await service.auth.admin.updateUserById(cible, {
          password: motDePasse, user_metadata: { doit_changer_mdp: true },
        })
        if (error) return erreur(`Réinitialisation impossible : ${error.message}`, 500)
        return reponse({ motDePasse })
      }

      default:
        return erreur('Action inconnue.')
    }
  } catch (e) {
    return erreur(e instanceof Error ? e.message : 'Erreur inattendue.', 500)
  }
})
