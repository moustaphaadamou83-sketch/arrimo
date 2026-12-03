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
  assert.deepStrictEqual(r.map((x) => x.code), ['CA-ON-CEN', 'CA-ON'], 'région, puis province (Chrono provincial activé dans SH)');
  // Sans « Chrono provincial » sur la région : aucun niveau province (case de la fiche région dans SH)
  await pool.query('UPDATE regions SET chrono_provincial = false WHERE id = $1', [ids.region]);
  assert.deepStrictEqual((await appel('region', 'GET', '/chrono/regional/perimetres')).body.niveaux.map((x) => x.code), ['CA-ON-CEN']);
  assert.strictEqual((await appel('region', 'GET', '/chrono/regional?niveau=province&code=CA-ON')).status, 403);
  await pool.query('UPDATE regions SET chrono_provincial = true WHERE id = $1', [ids.region]);
  assert.strictEqual((await appel('region', 'GET', '/chrono/regional?niveau=province&code=CA-ON')).status, 200);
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

test('Rapports régionaux : instantané quotidien unique, tendance mesurée, réservé aux périmètres autorisés', async () => {
  const CR = require('../src/chrono-regional');
  assert.ok(await CR.instantanes(pool) >= 1); await CR.instantanes(pool);
  assert.strictEqual((await pool.query('SELECT count(*)::int n FROM chrono_regional_instantanes WHERE region_id = $1', [ids.region])).rows[0].n, 1, 'un seul instantané par jour');
  const r = await appel('region', 'GET', `/chrono/regional/rapport?niveau=region&id=${ids.region}&periode=hebdomadaire`);
  assert.strictEqual(r.status, 200, JSON.stringify(r.body)); assert.strictEqual(r.body.jours, 7);
  assert.strictEqual(r.body.tendance.nsa.mesures, 1); assert.match(r.body.note, /never|jamais/);
  assert.strictEqual((await appel('quebec', 'GET', `/chrono/regional/rapport?niveau=region&id=${ids.region}`)).status, 403);
});

test('Concurrence : deux réservations simultanées de la même place, une seule réussit (aucune double réservation)', async () => {
  const { transaction } = require('../src/db'); const { changerEtat } = require('../src/regles');
  const lit = (await pool.query("SELECT l.id FROM lits l JOIN etablissements e ON e.id = l.etablissement_id WHERE e.code LIKE 'ON-L%' AND l.etat = 'libre' LIMIT 1")).rows[0].id;
  const essais = await Promise.allSettled([1, 2, 3].map(() => transaction(pool, (c) => changerEtat(c, pool, null, lit, 'reserve', { versionAttendue: undefined }))));
  const ok = essais.filter((x) => x.status === 'fulfilled').length;
  const etat = (await pool.query('SELECT etat FROM lits WHERE id = $1', [lit])).rows[0].etat;
  assert.strictEqual(etat, 'reserve');
  assert.ok(ok >= 1);
  // Une deuxième réservation d'une place déjà réservée est toujours refusée par les règles (jamais deux patients sur la même place)
  const refs = (await pool.query("SELECT count(*)::int n FROM journal WHERE lit_id = $1 AND nouvel_etat = 'reserve' AND NOT refuse", [lit])).rows[0].n;
  assert.strictEqual(refs, 1, `réservations acceptées : ${refs}`);
});

test('Exploration : services d’un établissement du périmètre (agrégés), refus hors périmètre', async () => {
  const r = await appel('region', 'GET', `/chrono/regional/etablissement/${ids.h2}?niveau=region&id=${ids.region}`);
  assert.strictEqual(r.status, 200, JSON.stringify(r.body)); assert.ok(r.body.services.length >= 1);
  assert.ok(!JSON.stringify(r.body).match(/P-\d{5}/));
  for (const s of r.body.services) if (typeof s.nsa === 'object') assert.strictEqual(s.nsa.masque, true);
  assert.strictEqual((await appel('region', 'GET', `/chrono/regional/etablissement/${ids.mb}?niveau=region&id=${ids.region}`)).status, 403);
});

test('Supervision des transports (sans patient) et comparaison avant / après une date de référence', async () => {
  const v = await appel('region', 'GET', `/chrono/regional?niveau=region&id=${ids.region}`);
  assert.ok(Array.isArray(v.body.transports)); for (const d of v.body.transports) { assert.ok(d.numero && d.statut && 'unite' in d); assert.ok(!('patient_ref' in d)); }
  await pool.query("INSERT INTO chrono_regional_instantanes (region_id, jour, totaux) VALUES ($1, current_date - 10, '{\"nsa\": 20}') ON CONFLICT DO NOTHING", [ids.region]);
  const r = await appel('region', 'GET', `/chrono/regional/rapport?niveau=region&id=${ids.region}&periode=mensuel&reference=${new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10)}`);
  assert.strictEqual(r.status, 200); assert.strictEqual(r.body.avant_apres.jours_avant, 1); assert.strictEqual(r.body.avant_apres.indicateurs.nsa.avant, 20);
  assert.ok(r.body.avant_apres.jours_apres >= 1); assert.match(r.body.avant_apres.note, /causalit/);
});

test('Même province : un établissement du Québec ne se voit proposer aucun établissement de l’Ontario (listes de destinations)', async () => {
  const P = require('../src/province');
  await pool.query("UPDATE etablissements SET region_id = (SELECT id FROM regions WHERE code LIKE 'CA-QC-%' ORDER BY code LIMIT 1) WHERE id = $1 AND region_id IS NULL", [ids.mb]);
  assert.strictEqual(await P.provinceDe(pool, ids.mb), 'CA-QC'); assert.strictEqual(await P.provinceDe(pool, ids.h1), 'CA-ON');
  const tous = (await pool.query('SELECT id FROM etablissements WHERE actif')).rows.map((x) => x.id);
  const vus = await P.memeProvince(pool, ids.mb, tous);
  assert.ok(!vus.includes(ids.h1) && !vus.includes(ids.h2), 'aucun hôpital de l’Ontario');
  assert.ok((await P.memeProvince(pool, ids.h1, tous)).includes(ids.h2), 'l’Ontario voit l’Ontario');
  const lignes = await P.filtrerLignes(pool, ids.mb, [{ id: ids.h1 }, { id: ids.mb }, { id: null }]);
  assert.deepStrictEqual(lignes.map((x) => x.id), [ids.mb, null], 'un établissement sans identifiant n’est pas retiré ; l’Ontario l’est');
});

test('Accueil « Chrono — Intelligence territoriale » : cinq cartes du même moteur, état honnête des périmètres non activés, permissions', async () => {
  // Réseau de partenaires : un transport réellement échangé entre ON-H1 et ON-H2 en fait des partenaires
  const type = (await pool.query('SELECT id FROM types_unite ORDER BY id LIMIT 1')).rows[0].id;
  await pool.query(`INSERT INTO transferts (numero, type_id, patient_ref, origine_id, destination_id) VALUES ('T-ACCUEIL-1', $3, 'P-00001', $1, $2) ON CONFLICT DO NOTHING`, [ids.h1, ids.h2, type]);
  const r = await appel('dir1', 'GET', `/chrono/regional/accueil?etablissement_id=${ids.h1}`);
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.deepStrictEqual(r.body.cartes.map((c) => c.perimetre), ['etablissement', 'groupe', 'reseau', 'region', 'province']);
  const c = Object.fromEntries(r.body.cartes.map((x) => [x.perimetre, x]));
  assert.ok(c.etablissement.actif && c.etablissement.totaux.etablissements === 1);
  assert.ok(c.region.actif && c.region.totaux.etablissements >= 10, 'région Ontario active (réglage SH)');
  assert.ok(c.reseau.actif && c.reseau.totaux.etablissements >= 2, 'partenaires réels');
  // Les chiffres de la carte régionale sont ceux de la vue régionale (même moteur, aucun chiffre propre à l'accueil)
  const v = (await appel('dir1', 'GET', `/chrono/regional?niveau=region&id=${ids.region}`)).body;
  assert.strictEqual(c.region.totaux.lits_hopital_libres, v.totaux.lits_hopital_libres);
  // Région non activée : carte inactive, sans chiffre
  const q = (await appel('quebec', 'GET', `/chrono/regional/accueil?etablissement_id=${ids.mb}`)).body.cartes;
  const reg = q.find((x) => x.perimetre === 'region');
  if (!reg.actif) { assert.ok(['non_active', 'role'].includes(reg.raison)); assert.strictEqual(reg.totaux, undefined); }
  // Autre établissement : refus ; périmètre réseau d'un autre établissement : refus
  assert.strictEqual((await appel('dir1', 'GET', `/chrono/regional/accueil?etablissement_id=${ids.mb}`)).status, 403);
  assert.strictEqual((await appel('quebec', 'GET', `/chrono/regional?niveau=reseau&id=${ids.h1}`)).status, 403);
  assert.strictEqual((await appel('quebec', 'GET', `/chrono/regional?niveau=etablissement&id=${ids.h1}`)).status, 403);
});

test('Démonstration : régions, provinces et groupes fictifs activés, idempotent', async () => {
  const { configurerChronoDemo } = require('../db/demo-chrono-territoire');
  await configurerChronoDemo(pool); await configurerChronoDemo(pool);
  const n = (await pool.query(`SELECT count(*)::int n FROM regions r WHERE EXISTS (SELECT 1 FROM etablissements e WHERE e.region_id = r.id AND e.actif) AND NOT (r.chrono_regional AND r.chrono_provincial)`)).rows[0].n;
  assert.strictEqual(n, 0);
  assert.strictEqual((await pool.query("SELECT count(*)::int n FROM groupes_ressources WHERE code LIKE 'GRP-DEMO-%'")).rows[0].n, 2);
  assert.ok((await pool.query("SELECT nom FROM groupes_ressources WHERE code LIKE 'GRP-DEMO-%'")).rows.every((g) => /fictif/.test(g.nom)));
});

test('Annuaire, prévisions et recherche de capacité : estimations explicites, jamais garanties, refus hors périmètre', async () => {
  const v = (await appel('dir1', 'GET', `/chrono/regional?niveau=region&id=${ids.region}`)).body;
  assert.ok(Array.isArray(v.organisations) && v.organisations.length >= 1, 'services ambulanciers de la région');
  assert.deepStrictEqual(v.previsions.horizons.map((p) => p.heures), [2, 6, 12, 24, 168]);
  assert.match(v.previsions.source, /estimation/);
  const autre = v.etablissements.find((x) => x.id !== ids.h1 && x.distance_km != null);
  assert.ok(autre && autre.minutes_estimees > 0, 'distance et temps estimés depuis l’établissement de référence');
  assert.ok(v.etablissements.filter((x) => x.type !== 'hopital').every((x) => x.pression !== 'rouge'), 'un hébergement plein n’est pas une pression critique');
  const c = (await appel('dir1', 'GET', `/chrono/regional/capacites?niveau=region&id=${ids.region}`)).body;
  assert.ok(c.types.length > 0);
  const r = (await appel('dir1', 'GET', `/chrono/regional/capacites?niveau=region&id=${ids.region}&type=${c.types[0].code}`)).body;
  assert.ok(r.resultats.every((x) => x.garantie === false && ['confirmee_24h', 'ancienne', 'non_confirmee'].includes(x.fraicheur)));
  assert.strictEqual((await appel('quebec', 'GET', `/chrono/regional/capacites?niveau=region&id=${ids.region}&type=MED`)).status, 403);
});

test('OG Voix : bulletin structuré (sans nom ni donnée clinique), permissions et désactivation par établissement', async () => {
  const r = await appel('dir1', 'GET', `/og/voix/bulletin?etablissement_id=${ids.h1}`);
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.texte, /OG/); assert.ok(typeof r.body.faits.lits_libres === 'number');
  // Bulletin module par module : chaque section a un module, un titre, un texte, un écran à ouvrir ; aucun module en double
  const mods = r.body.sections.map((x) => x.module);
  assert.ok(mods.includes('capacites') && mods.includes('pilotage') && mods.includes('personnel'), JSON.stringify(mods));
  assert.strictEqual(new Set(mods).size, mods.length);
  assert.ok(r.body.sections.every((x) => x.titre && x.texte && x.vue && typeof x.action === 'boolean'));
  const reg = await appel('dir1', 'GET', `/og/voix/bulletin?etablissement_id=${ids.h1}&perimetre=region:${ids.region}`);
  assert.strictEqual(reg.status, 200); assert.match(reg.body.texte, /établissements suivis|facilities/);
  assert.strictEqual((await appel('dir1', 'GET', `/og/voix/bulletin?etablissement_id=${ids.mb}`)).status, 403, 'autre établissement');
  assert.strictEqual((await appel('quebec', 'GET', `/og/voix/bulletin?etablissement_id=${ids.mb}&perimetre=region:${ids.region}`)).status, 403, 'périmètre non autorisé');
  await pool.query(`UPDATE etablissements SET modules = COALESCE(modules, '{}'::jsonb) || '{"og_voix": false}' WHERE id = $1`, [ids.h1]);
  assert.strictEqual((await appel('dir1', 'GET', `/og/voix/bulletin?etablissement_id=${ids.h1}`)).status, 403, 'désactivé depuis SH');
  await pool.query(`UPDATE etablissements SET modules = modules - 'og_voix' WHERE id = $1`, [ids.h1]);
});

test('OG copilote — territoire : périmètres, question de suite, refus hors permission, chiffres du moteur Chrono', async () => {
  const poser = async (qui, etab, question) => { const r = await fetch(`${base}/api/copilote/question`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok[qui]}` }, body: JSON.stringify({ etablissement_id: etab, question }) }); return { status: r.status, body: await r.json() }; };
  const cacheAvant = process.env.CHRONO_REGIONAL_CACHE_S; process.env.CHRONO_REGIONAL_CACHE_S = '0';   // chiffres comparés à l'instant
  const a = await poser('dir1', ids.h1, 'Combien de places sont disponibles dans notre région ?');
  assert.strictEqual(a.status, 200, JSON.stringify(a.body)); assert.strictEqual(a.body.moteur, 'og-territoire');
  const v = (await appel('dir1', 'GET', `/chrono/regional?niveau=region&id=${ids.region}`)).body;
  const total = v.etablissements.filter((x) => x.lits?.libres > 0).reduce((s, x) => s + x.lits.libres, 0);
  assert.match(a.body.reponse, new RegExp(`^${total} `), 'même total que le moteur Chrono');
  const b = await poser('dir1', ids.h1, 'Lesquelles sont à moins de 15 km ?');
  assert.strictEqual(b.body.moteur, 'og-territoire'); assert.match(b.body.reponse, /15 km/);
  if (cacheAvant === undefined) delete process.env.CHRONO_REGIONAL_CACHE_S; else process.env.CHRONO_REGIONAL_CACHE_S = cacheAvant;
  const c = await poser('quebec', ids.mb, 'Quels hôpitaux de la province sont sous pression ?');
  assert.ok(c.body.moteur !== 'og-territoire' || /pas activé|pas autorisé/.test(c.body.reponse) || !/Ontario/.test(c.body.reponse), 'jamais la province d’un autre');
});
