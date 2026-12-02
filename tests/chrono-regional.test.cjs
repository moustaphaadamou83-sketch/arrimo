'use strict';
/** Chrono régional (cahier n° 3, 2 déc. 2026) : un niveau du moteur Chrono ; permissions par niveau, agrégé par défaut, petits effectifs
 *  masqués, nominatif limité aux établissements de l'utilisateur, couverture honnête, interventions sans doublon, réseau Ontario idempotent. */
const test = require('node:test');
const assert = require('node:assert');
const { demarrerServeur } = require('./serveur-test.cjs');
const { creerPool } = require('../src/db');
const { creerApp } = require('../src/app');
const { viderBase } = require('../db/vider');
const { seed, MOT_DE_PASSE_DEMO } = require('../db/seed');
const { hacher } = require('../src/auth');

let pool; let serveur; let base; const tok = {}; const ids = {}; const envAvant = process.env.ARRIMO_ENV; const mdpAvant = process.env.DEMO_MOT_DE_PASSE;
async function appel(qui, m, c) { const r = await fetch(`${base}/api${c}`, { method: m, headers: { Authorization: `Bearer ${tok[qui]}` } }); return { status: r.status, body: await r.json().catch(() => null) }; }
async function connecter(cle, email) {
  tok[cle] = (await (await fetch(`${base}/api/connexion`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, mot_de_passe: MOT_DE_PASSE_DEMO }) })).json()).token;
}
async function compte(cle, role, etab) {
  const u = (await pool.query('INSERT INTO utilisateurs (email, nom, mot_de_passe_hash, role) VALUES ($1, $2, $3, $4) RETURNING id', [`${cle}@demo.arrimo`, `Nom ${cle}`, hacher(MOT_DE_PASSE_DEMO), role])).rows[0].id;
  if (etab) await pool.query('INSERT INTO utilisateur_etablissements VALUES ($1, $2)', [u, etab]);
  await connecter(cle, `${cle}@demo.arrimo`); return u;
}

test.before(async () => {
  process.env.ARRIMO_ENV = 'demo'; process.env.DEMO_MOT_DE_PASSE = MOT_DE_PASSE_DEMO; require('./routeur-fictif.cjs').activer();
  pool = creerPool(process.env.TEST_DATABASE_URL); await viderBase(pool); await seed(pool, { silencieux: true });
  serveur = await demarrerServeur(creerApp(pool)); base = `http://127.0.0.1:${serveur.address().port}`;
  // Réseau de démonstration de l'Ontario (idempotent)
  assert.ok((await require('../db/demo-ontario').reseauOntario(pool)).crees > 10);
  assert.strictEqual((await require('../db/demo-ontario').reseauOntario(pool)).crees, 0, 'aucun doublon au deuxième passage');
  ids.region = (await pool.query("SELECT id FROM regions WHERE code = 'CA-ON-CEN'")).rows[0].id;
  ids.h1 = (await pool.query("SELECT id FROM etablissements WHERE code = 'ON-H1'")).rows[0].id;
  ids.h2 = (await pool.query("SELECT id FROM etablissements WHERE code = 'ON-H2'")).rows[0].id;
  ids.mb = (await pool.query("SELECT id FROM etablissements WHERE code = 'MB'")).rows[0].id;
  await compte('dir1', 'admin_etab', ids.h1); await compte('quebec', 'admin_etab', ids.mb); await compte('ges', 'gestionnaire', null);
  await connecter('region', 'region.on@demo.arrimo');
});
test.after(async () => { process.env.ARRIMO_ENV = envAvant; if (mdpAvant === undefined) delete process.env.DEMO_MOT_DE_PASSE; else process.env.DEMO_MOT_DE_PASSE = mdpAvant; await new Promise((r) => serveur.close(r)); await pool.end(); });

test('Niveaux autorisés : direction régionale = sa région ; établissement = sa région si activée ; sinon refus', async () => {
  const r = (await appel('region', 'GET', '/chrono/regional/perimetres')).body.niveaux;
  assert.deepStrictEqual(r.map((x) => x.code), ['CA-ON-CEN']);
  const q = (await appel('quebec', 'GET', '/chrono/regional/perimetres')).body.niveaux;
  assert.ok(!q.some((x) => x.niveau === 'region' && x.id === ids.region), 'un établissement du Québec ne voit pas la région Ontario');
  assert.strictEqual((await appel('quebec', 'GET', `/chrono/regional?niveau=region&id=${ids.region}`)).status, 403);
  assert.strictEqual((await appel('region', 'GET', '/chrono/regional?niveau=tout')).status, 403, 'la direction ne voit jamais tout le réseau');
  assert.ok((await appel('dir1', 'GET', '/chrono/regional/perimetres')).body.niveaux.some((x) => x.niveau === 'region' && x.id === ids.region));
  assert.ok((await appel('ges', 'GET', '/chrono/regional/perimetres')).body.niveaux.some((x) => x.niveau === 'province' && x.code === 'CA-ON'));
});

test('Vue régionale : agrégée, couverture honnête, petits effectifs masqués hors de ses établissements, interventions sans doublon', async () => {
  const r = await appel('dir1', 'GET', `/chrono/regional?niveau=region&id=${ids.region}`);
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.strictEqual(r.body.couverture.total, r.body.etablissements.length); assert.match(r.body.couverture.note, /connect/);
  const ids2 = r.body.interventions.map((i) => i.id); assert.strictEqual(new Set(ids2).size, ids2.length, 'aucune intervention en double');
  for (const i of r.body.interventions) { assert.ok(i.action_attendue && i.responsable && i.sources.length); assert.ok(require('../src/chrono-regional').CAUSES.includes(i.cause)); }
  // Masquage : un autre hôpital avec 1 à 4 patients NSA est masqué pour cet utilisateur, jamais pour son propre établissement
  for (const x of r.body.etablissements.filter((y) => y.type === 'hopital' && y.nsa)) {
    const v = x.nsa.patients;
    if (x.id !== ids.h1 && typeof v === 'object') assert.strictEqual(v.masque, true);
    if (x.id === ids.h1) assert.strictEqual(typeof v, 'number');
  }
  assert.ok(!JSON.stringify(r.body).match(/P-\d{5}/), 'aucune référence patient dans la vue agrégée');
  assert.ok(r.body.mesure_ms >= 0);
});

test('Liste nominative NSA : seulement les établissements de l’utilisateur', async () => {
  const r = await appel('dir1', 'GET', `/chrono/regional/nsa?niveau=region&id=${ids.region}`);
  assert.strictEqual(r.status, 200);
  const noms = new Set(r.body.lignes.map((x) => x.hopital));
  assert.ok([...noms].every((n) => /Lakeshore/.test(n)), JSON.stringify([...noms]));
  const d = await appel('region', 'GET', `/chrono/regional/nsa?niveau=region&id=${ids.region}`);
  assert.strictEqual(d.status, 403, 'la direction régionale n’a aucun accès nominatif');
});
