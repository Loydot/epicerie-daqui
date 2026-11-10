// Usage : node tests/validate-snapshot.mjs <schema.json> <donnees.json>
// Restaure uniquement dans PostgreSQL WASM en mémoire. Aucun accès réseau.
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'

const [schemaPath, dataPath] = process.argv.slice(2)
if (!schemaPath || !dataPath) throw new Error('Indiquer les deux fichiers JSON de sauvegarde.')
const schema = JSON.parse(await readFile(schemaPath, 'utf8'))
const data = JSON.parse(await readFile(dataPath, 'utf8'))
const q = s => '"' + s.replaceAll('"', '""') + '"'
const pg = new PGlite()
try {
  await pg.exec(`create role anon; create role authenticated;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;`)
  for (const user of data.comptes_autorises) await pg.query('insert into auth.users values ($1)', [user.user_id])
  for (const table of Object.keys(data)) {
    const columns = schema.columns.filter(c => c.table_name === table).sort((a,b) => a.ordinal_position - b.ordinal_position)
    assert.ok(columns.length, 'Colonnes de ' + table)
    await pg.exec(`create table public.${q(table)} (${columns.map(c => `${q(c.column_name)} ${c.udt_name}${c.column_default ? ' default ' + c.column_default : ''}${c.is_nullable === 'NO' ? ' not null' : ''}`).join(',')})`)
  }
  for (const c of schema.constraints) await pg.exec(`alter table public.${q(c.table)} add constraint ${q(c.name)} ${c.definition}`)
  for (const [table, rows] of Object.entries(data)) {
    await pg.query(`insert into public.${q(table)} select * from jsonb_populate_recordset(null::public.${q(table)}, $1::jsonb)`, [JSON.stringify(rows)])
    assert.equal((await pg.query(`select count(*)::int as n from ${q(table)}`)).rows[0].n, rows.length)
  }
  const constraintNames = new Set(schema.constraints.map(c => c.name))
  for (const i of schema.indexes) if (!constraintNames.has(i.indexname)) await pg.exec(i.indexdef)
  for (const f of schema.functions) await pg.exec(f.definition)
  for (const t of schema.triggers) await pg.exec(t)
  const before = {}
  for (const t of Object.keys(data)) before[t] = (await pg.query(`select to_jsonb(t) as ligne from ${q(t)} t order by to_jsonb(t)::text`)).rows
  await pg.exec(await readFile(new URL('../supabase/separation-magasins.sql', import.meta.url), 'utf8'))
  for (const t of Object.keys(data)) {
    const after = (await pg.query(`select to_jsonb(t) - 'magasin_id' as ligne from ${q(t)} t order by (to_jsonb(t) - 'magasin_id')::text`)).rows
    assert.deepEqual(after, before[t], t + ' : valeurs métier et dates inchangées')
    console.log(`${t}: ${after.length} lignes restaurées et préservées`)
  }
  console.log('Restauration locale et migration sur la copie serveur : OK')
} finally { await pg.close() }
