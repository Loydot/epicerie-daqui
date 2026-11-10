import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const historique = 'd5dcf94a-9826-4e46-9e89-1afcbd172a11'
const autre = '00000000-0000-4000-8000-000000000002'
const compteA = '00000000-0000-4000-8000-000000000011'
const compteB = '00000000-0000-4000-8000-000000000012'
const inconnu = '00000000-0000-4000-8000-000000000013'
const sql = name => readFile(new URL('../supabase/' + name, import.meta.url), 'utf8')
const tables = ['produits', 'equipements', 'releves', 'receptions', 'lots', 'taches', 'nettoyages', 'operateurs', 'reglages', 'clients', 'commandes', 'lignes_commande', 'factures', 'ouvertures']

test('migration, conservation et isolation réelle entre magasins', async () => {
  const pg = new PGlite()
  try {
    await pg.exec(`create role anon; create role authenticated;
      create schema auth; create table auth.users(id uuid primary key, email text);
      create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated;
      create publication supabase_realtime;
      insert into auth.users values ('${compteA}', 'loic.david6@hotmail.com'), ('${compteB}', 'test@example.invalid'), ('${inconnu}', 'inconnu@example.invalid');`)
    for (const name of ['schema.sql', 'factures.sql', 'acces-reserve.sql', 'ouvertures.sql']) await pg.exec(await sql(name))
    await pg.exec(`insert into produits(id, ean, nom) values ('${compteA}', '123', 'Historique');
      insert into equipements(id, nom) values ('${compteA}', 'Frigo');
      insert into releves(id,equipement_id,temp,date,jour,moment) values ('${compteA}','${compteA}',3,now(),'2026-11-10','matin');
      insert into ouvertures(id,photo,photo_etiquette,allergenes) values ('${compteA}','photo-produit','photo-etiquette','lait');
      insert into reglages(cle,valeur) values ('nom','Historique');`)
    const avant = {}
    for (const t of tables) avant[t] = (await pg.query(`select to_jsonb(t) as ligne from ${t} t`)).rows
    await pg.exec(await sql('separation-magasins.sql'))
    for (const t of tables) {
      assert.deepEqual((await pg.query(`select to_jsonb(t) - 'magasin_id' as ligne from ${t} t`)).rows, avant[t], t + ' préservée')
      assert.equal((await pg.query(`select count(*)::int as n from ${t} where magasin_id <> '${historique}'`)).rows[0].n, 0)
    }
    await pg.exec(`insert into magasins(id,nom) values ('${autre}','Test');
      insert into magasins_membres(magasin_id,user_id) values ('${autre}','${compteB}');`)
    const connect = async id => {
      await pg.exec('reset role')
      await pg.query("select set_config('request.jwt.claim.sub', $1, false)", [id])
      await pg.exec('set role authenticated')
    }
    await connect(compteB)
    for (const t of tables) assert.equal((await pg.query(`select count(*)::int as n from ${t}`)).rows[0].n, 0, t + ' invisible au magasin B')
    await pg.exec(`insert into produits(id,ean,nom) values ('${compteB}','123','Autre');
      insert into reglages(cle,valeur) values ('nom','Autre') on conflict(magasin_id,cle) do update set valeur=excluded.valeur;`)
    await assert.rejects(pg.exec(`insert into produits(id,ean,magasin_id) values ('${inconnu}','456','${historique}')`), /row-level security/)
    assert.equal((await pg.query(`update produits set nom='attaque' where id='${compteA}' returning id`)).rows.length, 0)
    assert.equal((await pg.query(`delete from releves where id='${compteA}' returning id`)).rows.length, 0)
    await assert.rejects(pg.exec(`update produits set magasin_id='${historique}' where id='${compteB}'`), /row-level security/)
    await assert.rejects(pg.exec(`insert into magasins_membres(magasin_id,user_id) values ('${autre}','${inconnu}')`), /permission denied/)
    await connect(compteA)
    assert.equal((await pg.query('select nom from produits')).rows[0].nom, 'Historique')
    assert.equal((await pg.query('select valeur from reglages')).rows[0].valeur, 'Historique')
    assert.equal((await pg.query('select count(*)::int as n from magasins_membres')).rows[0].n, 1)
    await connect(inconnu)
    for (const t of tables) assert.equal((await pg.query(`select count(*)::int as n from ${t}`)).rows[0].n, 0)
    await assert.rejects(pg.exec(`insert into reglages(cle,valeur,magasin_id) values ('intrus','x','${historique}')`), /row-level security/)
    await pg.exec('reset role')
    for (const name of ['schema.sql', 'factures.sql', 'acces-reserve.sql', 'ouvertures.sql']) {
      await assert.rejects(pg.exec(await sql(name)), /Base déjà migrée/)
    }
    await pg.exec('create policy "ancienne règle oubliée" on produits for select to authenticated using (true)')
    await connect(compteB)
    assert.equal((await pg.query('select count(*)::int as n from produits')).rows[0].n, 1, 'Une règle permissive ne contourne pas la limite magasin')
    await pg.exec('reset role; set role anon')
    await assert.rejects(pg.exec('select * from magasins_membres'), /permission denied/)
  } finally { await pg.close() }
})
