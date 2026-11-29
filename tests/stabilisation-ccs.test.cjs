'use strict';
/**
 * Cahier de correction et de stabilisation (29 nov. 2026) : dispatching centralisé au CCS, prévention des doubles affectations
 * (contrôles serveur, actions simultanées), réaffectation sans perte du transfert, refus de l'équipage rendu au CCS,
 * alerte sans CCS compétent, accès non autorisés ; fond de carte (cause du 403, configuration, repli).
 * Données fictives seulement.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { demarrerServeur } = require('./serveur-test.cjs');
const { creerPool } = require('../src/db');
const { creerApp } = require('../src/app');
const { viderBase } = require('../db/vider');
const { seed, MOT_DE_PASSE_DEMO } = require('../db/seed');
const { hacher } = require('../src/auth');

let pool; let serveur; let base; const tokens = {}; const ids = {};
async function appel(qui, methode, chemin, corps) {
  const r = await fetch(`${base}/api${chemin}`, { method: methode, headers: { 'Content-Type': 'application/json', ...(qui ? { Authorization: `Bearer ${tokens[qui]}` } : {}) }, body: corps ? JSON.stringify(corps) : undefined });
  return { statut: r.status, corps: await r.json().catch(() => null) };
}
async function connecter(q, email) { const r = await appel(null, 'POST', '/connexion', { email, mot_de_passe: MOT_DE_PASSE_DEMO }); assert.strictEqual(r.statut, 200, q); tokens[q] = r.corps.token; }
async function compte(email, role, orgId) {
  const u = (await pool.query('INSERT INTO utilisateurs (email, nom, mot_de_passe_hash, role) VALUES ($1, $1, $2, $3) RETURNING id', [email, hacher(MOT_DE_PASSE_DEMO), role])).rows[0].id;
  await pool.query('INSERT INTO utilisateur_organisations VALUES ($1, $2)', [u, orgId]);
  return u;
}
const dans = (min) => new Date(Date.now() + min * 60000).toISOString();
/** Transport immédiat (départ dans 30 min) de Mont-Bellevue vers le CHU Saint-Laurent, transmis directement. */
const demande = (b = {}) => appel('tremblay', 'POST', '/transports-planifies', { etablissement_id: ids.mb, organisation_id: ids.ambA, motif_transport: 'transfert_stable',
  destination_id: ids.sl, plage_debut: dans(30), plage_fin: dans(90), type_vehicule: 'ambulance', reference: 'P-01043', ...b });
const agir = (qui, id, corps) => appel(qui, 'POST', `/secours/transports/${id}/action`, corps);
const vue = async (qui, id) => (await appel(qui, 'GET', '/secours/transports')).corps.find((x) => x.id === id);

test.before(async () => {
  require('./routeur-fictif.cjs').activer();
  pool = creerPool(process.env.TEST_DATABASE_URL); await viderBase(pool); await seed(pool, { silencieux: true });
  serveur = await demarrerServeur(creerApp(pool)); base = `http://127.0.0.1:${serveur.address().port}`;
  const e = (await pool.query("SELECT id, config_id FROM etablissements WHERE code = 'MB'")).rows[0]; ids.mb = e.id; ids.cfg = e.config_id;
  ids.sl = (await pool.query("SELECT id FROM etablissements WHERE code = 'SL'")).rows[0].id;
  await pool.query(`UPDATE etablissements SET modules = COALESCE(modules, '{}'::jsonb) || '{"transport_planifie": true, "liaison_secours": true}' WHERE id IN ($1, $2)`, [ids.mb, ids.sl]);
  const org = async (code, profils) => (await pool.query('INSERT INTO organisations_secours (code, nom, type, profils, config_id) VALUES ($1, $1, $2, $3, $4) RETURNING id',
    [code, profils.includes('ccs') ? 'ccs' : 'ambulancier', profils, ids.cfg])).rows[0].id;
  ids.ambA = await org('AMB-A', ['ambulance']); ids.ambB = await org('AMB-B', ['ambulance']); ids.ccs = await org('CCS-A', ['ccs']);
  const unite = async (o, n) => (await pool.query('INSERT INTO unites_secours (organisation_id, numero) VALUES ($1, $2) RETURNING id', [o, n])).rows[0].id;
  ids.u1 = await unite(ids.ambA, 'SIM-01'); ids.u2 = await unite(ids.ambA, 'SIM-02'); ids.u3 = await unite(ids.ambB, 'SIM-03');
  await compte('para.a@demo.arrimo', 'paramedic', ids.ambA); await compte('para.b@demo.arrimo', 'paramedic', ids.ambB);
  await compte('ccs@demo.arrimo', 'repartiteur', ids.ccs);
  await connecter('para', 'para.a@demo.arrimo'); await connecter('paraB', 'para.b@demo.arrimo'); await connecter('ccs', 'ccs@demo.arrimo');
  await connecter('tremblay', 'tremblay@demo.arrimo');
  ids.lit = (await pool.query("SELECT id, patient_ref FROM lits WHERE etablissement_id = $1 AND etat = 'occupe' AND patient_ref IS NOT NULL ORDER BY id LIMIT 1", [ids.mb])).rows[0];
});
test.after(async () => { serveur?.close(); await pool?.end(); });

test('§2 dispatching centralisé : la demande transmise va au CCS ; l’équipage ne reçoit que la mission affectée ; OG recommande', async () => {
  const r = await demande({ lit_id: ids.lit.id, reference: undefined });
  assert.strictEqual(r.statut, 200, JSON.stringify(r.corps)); ids.d1 = r.corps.id;
  // Aucune transmission redondante : la demande est aussitôt dans la file du CCS compétent ; aucune alerte « sans CCS »
  assert.deepStrictEqual((await vue('ccs', ids.d1)).actions, ['affecter_ccs']);
  assert.ok(!(await pool.query("SELECT 1 FROM demande_transport_evenements WHERE demande_id = $1 AND type = 'sans_ccs'", [ids.d1])).rowCount);
  // L'équipage ne la voit pas et ne peut pas l'accepter sans affectation
  assert.strictEqual(await vue('para', ids.d1), undefined);
  assert.strictEqual((await agir('para', ids.d1, { action: 'accepter', unite_id: ids.u1 })).corps.code, 'affectation_ccs_requise');
  // OG : recommandation seulement (unités éligibles d'abord), réservée au CCS
  const reco = (await appel('ccs', 'GET', `/secours/transports/${ids.d1}/recommandations`)).corps;
  assert.ok(reco.unites.every((u) => u.eligible) && reco.recommandee, JSON.stringify(reco));
  assert.match(reco.regle, /le CCS décide/);
  for (const qui of ['para', 'tremblay']) assert.strictEqual((await appel(qui, 'GET', `/secours/transports/${ids.d1}/recommandations`)).statut, 403, qui);
  // Accès non autorisés : ni l'ambulance ni l'hôpital n'affectent à la place du CCS
  assert.strictEqual((await agir('para', ids.d1, { action: 'affecter_ccs', unite_id: ids.u1 })).statut, 400);
  assert.strictEqual((await appel('tremblay', 'POST', `/transports/${ids.d1}/action`, { etablissement_id: ids.mb, action: 'affecter_ccs', unite_id: ids.u1 })).statut, 400);
});

test('§3 doubles affectations : véhicule avec préalerte active refusé côté serveur, exclu d’OG, message explicite', async () => {
  // SIM-01 a une préalerte active (cas PA-000004 / DT-000027 du test du 29 nov.)
  const pa = await appel('para', 'POST', '/secours/prealertes', { unite_id: ids.u1, destination_id: ids.mb, priorite: 'urgente', categorie: 'cardiaque', delai_min: 12 });
  assert.strictEqual(pa.statut, 200, JSON.stringify(pa.corps)); ids.pa = pa.corps;
  const reco = (await appel('ccs', 'GET', `/secours/transports/${ids.d1}/recommandations`)).corps;
  const sim01 = reco.unites.find((u) => u.unite_id === ids.u1);
  assert.deepStrictEqual([sim01.eligible, sim01.raisons], [false, [`engage:${pa.corps.numero}`]]);
  assert.notStrictEqual(reco.recommandee, ids.u1);
  const refus = await agir('ccs', ids.d1, { action: 'affecter_ccs', unite_id: ids.u1 });
  assert.deepStrictEqual([refus.statut, refus.corps.code], [409, 'vehicule_deja_engage']);
  assert.match(refus.corps.erreur, new RegExp(`SIM-01.*${pa.corps.numero}`));
  assert.strictEqual((await pool.query('SELECT unite_id FROM demandes_transport WHERE id = $1', [ids.d1])).rows[0].unite_id, null, 'rien n’est enregistré');
});

test('§3 actions simultanées : deux affectations concurrentes du même véhicule → une seule réussit', async () => {
  const d2 = (await demande({ reference: 'P-01044' })).corps; ids.d2 = d2.id;
  const [a, b] = await Promise.all([agir('ccs', ids.d1, { action: 'affecter_ccs', unite_id: ids.u2 }), agir('ccs', ids.d2, { action: 'affecter_ccs', unite_id: ids.u2 })]);
  assert.deepStrictEqual([a.statut, b.statut].sort(), [200, 409], JSON.stringify([a.corps, b.corps]));
  assert.strictEqual([a, b].find((x) => x.statut === 409).corps.code, 'vehicule_deja_engage');
  // Remettre l'état attendu : d1 sur SIM-02, d2 sans véhicule
  if (b.statut === 200) { await agir('ccs', ids.d2, { action: 'desaffecter_ccs' }); assert.strictEqual((await agir('ccs', ids.d1, { action: 'affecter_ccs', unite_id: ids.u2 })).statut, 200); }
  assert.strictEqual((await pool.query('SELECT count(*)::int AS n FROM demandes_transport WHERE unite_id = $1 AND statut = $2', [ids.u2, 'demandee'])).rows[0].n, 1);
  // Préalerte automatique : destination et origine averties de l'affectation (référence seulement)
  const n = (await pool.query("SELECT message FROM notifications WHERE etablissement_id = $1 AND code = 'transport_affecte' ORDER BY id DESC LIMIT 1", [ids.sl])).rows[0];
  assert.match(n.message, /SIM-02/); assert.ok(!/diagnostic/i.test(n.message));
});

test('§2–3 exécution : seul le véhicule affecté accepte ; un véhicule engagé ne peut pas ouvrir une autre mission', async () => {
  assert.deepStrictEqual((await vue('para', ids.d1)).actions, ['accepter', 'refuser']);
  assert.strictEqual(await vue('para', ids.d2), undefined, 'mission non affectée : invisible');
  assert.strictEqual((await agir('para', ids.d1, { action: 'accepter', unite_id: ids.u1 })).corps.code, 'affectation_ccs_unite');
  const ok = await agir('para', ids.d1, { action: 'accepter' });
  assert.deepStrictEqual([ok.statut, ok.corps.statut, ok.corps.unite_id], [200, 'acceptee', ids.u2]);
  // SIM-02 engagé : nouvelle préalerte refusée, affectation d'une autre mission refusée
  const pa = await appel('para', 'POST', '/secours/prealertes', { unite_id: ids.u2, destination_id: ids.mb, priorite: 'urgente', categorie: 'cardiaque' });
  assert.deepStrictEqual([pa.statut, pa.corps.code], [409, 'vehicule_deja_engage']);
  assert.strictEqual((await agir('ccs', ids.d2, { action: 'affecter_ccs', unite_id: ids.u2 })).corps.code, 'vehicule_deja_engage');
  // Version périmée : refus immédiat et explicite (jamais d'attente)
  assert.strictEqual((await agir('para', ids.d1, { action: 'en_route', version: 1 })).corps.code, 'version_perimee');
  assert.strictEqual((await agir('para', ids.d1, { action: 'en_route' })).corps.statut, 'en_route');
});

test('§4 réaffectation (panne) : transfert, lit, Chronos et historique conservés ; ancien véhicule hors service ; établissements avisés', async () => {
  const avant = (await pool.query('SELECT * FROM demandes_transport WHERE id = $1', [ids.d1])).rows[0];
  const h0 = (await pool.query("SELECT etape, heure FROM horodatages WHERE objet = 'demande_transport' AND objet_id = $1 ORDER BY id", [ids.d1])).rows;
  assert.deepStrictEqual((await vue('ccs', ids.d1)).actions, ['reaffecter_ccs']);
  assert.strictEqual((await agir('ccs', ids.d1, { action: 'reaffecter_ccs', unite_id: ids.u2 })).corps.code, 'reaffectation_meme_unite');
  const r = await agir('ccs', ids.d1, { action: 'reaffecter_ccs', unite_id: ids.u3, motif: 'panne' });
  assert.strictEqual(r.statut, 200, JSON.stringify(r.corps));
  assert.deepStrictEqual([r.corps.statut, r.corps.unite_id, r.corps.organisation_id, r.corps.reaffectations], ['demandee', ids.u3, ids.ambB, 1]);
  // Rien n'est perdu : même demande, même lit, même référence, mêmes horodatages (Chronos), plage inchangée
  assert.deepStrictEqual([r.corps.id, r.corps.lit_id, r.corps.resident_ref, r.corps.numero], [avant.id, avant.lit_id, avant.resident_ref, avant.numero]);
  assert.strictEqual(new Date(r.corps.plage_debut).toISOString(), new Date(avant.plage_debut).toISOString());
  const h1 = (await pool.query("SELECT etape, heure FROM horodatages WHERE objet = 'demande_transport' AND objet_id = $1 ORDER BY id", [ids.d1])).rows;
  assert.deepStrictEqual(h1.slice(0, h0.length), h0, 'Chronos non réinitialisés');
  assert.strictEqual((await pool.query('SELECT etat FROM lits WHERE id = $1', [ids.lit.id])).rows[0].etat, 'occupe', 'le patient garde son lit');
  // Ancien véhicule : hors service (panne) ; nouvel équipage seul à voir la mission
  assert.strictEqual((await pool.query('SELECT etat FROM etats_vehicules WHERE unite_id = $1', [ids.u2])).rows[0].etat, 'hors_service');
  assert.strictEqual(await vue('para', ids.d1), undefined);
  assert.deepStrictEqual((await vue('paraB', ids.d1)).actions, ['accepter', 'refuser']);
  // Journalisé dans l'historique (Sillage / Flux lisent ces événements) et le journal des deux établissements ; avis envoyés
  const ev = (await pool.query("SELECT type, detail FROM demande_transport_evenements WHERE demande_id = $1 ORDER BY id", [ids.d1])).rows;
  assert.deepStrictEqual(ev.map((e) => e.type), ['demandee', 'affecter_ccs', 'accepter', 'en_route', 'reaffecter_ccs']);
  assert.deepStrictEqual([ev[4].detail.unite_avant, ev[4].detail.unite, ev[4].detail.motif], ['SIM-02', 'SIM-03', 'panne']);
  for (const e of [ids.mb, ids.sl]) {
    assert.ok((await pool.query("SELECT 1 FROM journal WHERE etablissement_id = $1 AND action = 'Transport réaffecté par le CCS'", [e])).rowCount, `journal ${e}`);
    assert.ok((await pool.query("SELECT 1 FROM notifications WHERE etablissement_id = $1 AND code = 'transport_reaffecte'", [e])).rowCount, `avis ${e}`);
  }
  const fil = await appel('tremblay', 'GET', `/sillage?objet=demande_transport&id=${ids.d1}`);
  assert.strictEqual(fil.statut, 200, JSON.stringify(fil.corps));
  assert.ok(JSON.stringify(fil.corps).includes('reaffecter_ccs'), 'Sillage montre la réaffectation');
});

test('§4 refus de l’équipage : la mission revient au CCS (jamais perdue) ; réattribuée', async () => {
  const r = await agir('paraB', ids.d1, { action: 'refuser', motif: 'autre' });
  assert.deepStrictEqual([r.statut, r.corps.statut, r.corps.unite_id], [200, 'demandee', null]);
  assert.ok((await pool.query("SELECT 1 FROM notifications WHERE etablissement_id = $1 AND code = 'transport_refuse_equipage'", [ids.mb])).rowCount);
  assert.deepStrictEqual((await vue('ccs', ids.d1)).actions, ['affecter_ccs']);
  // SIM-01 se libère (préalerte close) → réattribution
  await pool.query("UPDATE prealertes SET statut = 'cloturee' WHERE id = $1", [ids.pa.id]);
  assert.strictEqual((await agir('ccs', ids.d1, { action: 'affecter_ccs', unite_id: ids.u1 })).statut, 200);
  assert.strictEqual((await agir('para', ids.d1, { action: 'accepter' })).corps.statut, 'acceptee');
});

test('§2 aucun CCS compétent : alerte de coordination à l’origine ; parcours direct conservé', async () => {
  await pool.query('UPDATE organisations_secours SET actif = false WHERE id = $1', [ids.ccs]);
  try {
    const d = (await demande({ reference: 'P-01045', plage_debut: dans(600), plage_fin: dans(660) })).corps;
    assert.ok((await pool.query("SELECT 1 FROM demande_transport_evenements WHERE demande_id = $1 AND type = 'sans_ccs'", [d.id])).rowCount);
    assert.ok((await pool.query("SELECT 1 FROM notifications WHERE etablissement_id = $1 AND code = 'transport_sans_ccs' AND message LIKE $2", [ids.mb, `%${d.numero}%`])).rowCount);
    assert.deepStrictEqual((await vue('para', d.id)).actions, ['accepter', 'refuser'], 'sans CCS : l’entreprise reçoit la demande directement');
  } finally { await pool.query('UPDATE organisations_secours SET actif = true WHERE id = $1', [ids.ccs]); }
});

test('carte : cause du 403 (Referer), fournisseur configurable, CSP alignée, repli et géolocalisation dans l’interface', async () => {
  const carte = require('../src/carte');
  assert.strictEqual(carte.config({}).tuiles, carte.DEFAUT_TUILES);
  assert.deepStrictEqual(carte.config({}).centre, [45.5019, -73.5674], 'Montréal par défaut');
  assert.strictEqual(carte.config({ ARRIMO_CARTE_TUILES: 'http://x/{z}/{x}/{y}.png' }).tuiles, carte.DEFAUT_TUILES, 'HTTP refusé');
  assert.strictEqual(carte.config({ ARRIMO_CARTE_TUILES: 'https://{s}.tuiles.exemple/{z}/{x}/{y}.png' }).origine, 'https://*.tuiles.exemple');
  assert.deepStrictEqual(carte.config({ ARRIMO_CARTE_CENTRE: '46.81,-71.21' }).centre, [46.81, -71.21]);
  assert.deepStrictEqual(carte.config({ ARRIMO_CARTE_CENTRE: '999,0' }).centre, [45.5019, -73.5674]);
  const page = await fetch(`${base}/`);
  assert.match(page.headers.get('content-security-policy'), /img-src 'self' data: https:\/\/tile\.openstreetmap\.org;/);
  assert.strictEqual(page.headers.get('referrer-policy'), 'no-referrer', 'politique globale inchangée');
  assert.match(page.headers.get('permissions-policy'), /geolocation=\(self\)/);
  const cfg = await fetch(`${base}/carte-config.js`);
  assert.strictEqual(cfg.status, 200); assert.match(await cfg.text(), /window\.ARRIMO_CARTE=\{"tuiles":"https:\/\/tile\.openstreetmap\.org/);
  for (const p of ['index.html', 'secours.html']) assert.match(fs.readFileSync(path.join(__dirname, '..', 'public', p), 'utf8'), /carte-config\.js"><\/script>\n<script src="carte-arrimo\.js/);
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'carte-arrimo.js'), 'utf8');
  assert.match(js, /referrerPolicy: 'strict-origin-when-cross-origin'/, 'chaque tuile envoie l’origine (politique OSM)');
  assert.match(js, /tileerror/); assert.match(js, /Carte temporairement indisponible/); assert.match(js, /geolocation\.getCurrentPosition/);
  // Plus aucune tuile codée en dur hors du module commun
  for (const p of ['app.js', 'secours.js']) assert.ok(!fs.readFileSync(path.join(__dirname, '..', 'public', p), 'utf8').includes('tile.openstreetmap.org'), p);
});

test('§8 horaires : la transmission conserve l’heure souhaitée (15 h) au lieu du début de plage (14 h 30)', async () => {
  const b = (await demande({ reference: 'P-01046', brouillon: true, plage_debut: dans(600), plage_fin: dans(660) })).corps;
  assert.strictEqual(b.statut, 'a_valider');
  const souhaitee = new Date(new Date(b.plage_debut).getTime() + 30 * 60000);   // départ au milieu de la plage, comme un départ NSA
  await pool.query('UPDATE demandes_transport SET heure_souhaitee = $2 WHERE id = $1', [b.id, souhaitee]);
  const t = await appel('tremblay', 'POST', `/transports/${b.id}/action`, { etablissement_id: ids.mb, action: 'transmettre' });
  assert.strictEqual(t.statut, 200, JSON.stringify(t.corps));
  assert.strictEqual(new Date(t.corps.heure_souhaitee).toISOString(), souhaitee.toISOString());
  assert.strictEqual(new Date((await vue('ccs', b.id)).heure_souhaitee).toISOString(), souhaitee.toISOString(), 'même heure côté CCS');
});

test('alertes aux deux établissements : chaque étape du transport avise l’origine ET la destination', async () => {
  // d1 : Mont-Bellevue → CHU Saint-Laurent, passé par l'affectation, le refus de l'équipage, la réaffectation et l'acceptation
  for (const code of ['transport_transmis', 'transport_affecte', 'transport_reaffecte', 'transport_refuse_equipage', 'transport_accepter', 'transport_en_route']) {
    for (const e of [ids.mb, ids.sl]) assert.ok((await pool.query('SELECT 1 FROM notifications WHERE etablissement_id = $1 AND code = $2', [e, code])).rowCount, `${code} → ${e}`);
  }
  // Un même avis n'est jamais doublé pour un établissement
  const d = (await pool.query('SELECT numero FROM demandes_transport WHERE id = $1', [ids.d1])).rows[0];
  const dbl = (await pool.query(`SELECT etablissement_id, code, count(*)::int n FROM notifications WHERE code = 'transport_accepter' AND message LIKE $1
    GROUP BY 1, 2 HAVING count(*) > 2`, [`%${d.numero}%`])).rowCount;
  assert.strictEqual(dbl, 0);
  assert.strictEqual((await vue('ccs', ids.d1)).sens, 'interhospitalier');
});

test('entre hôpitaux : « Transport organisé » d’un transfert crée UNE mission au CCS ; sens et avis aux deux hôpitaux', async () => {
  const type = (await pool.query('SELECT id FROM types_unite WHERE config_id = $1 ORDER BY id LIMIT 1', [ids.cfg])).rows[0].id;
  const t = (await pool.query(`INSERT INTO transferts (numero, patient_ref, origine_id, destination_id, type_id, statut, urgent, date_validation)
    VALUES ('TR-STAB-1', 'P-01050', $1, $2, $3, 'validee', true, now()) RETURNING id`, [ids.mb, ids.sl, type])).rows[0].id;
  const r = await appel('tremblay', 'POST', `/transferts/${t}/transport`, {});
  assert.strictEqual(r.statut, 200, JSON.stringify(r.corps));
  const d = (await pool.query('SELECT * FROM demandes_transport WHERE transfert_id = $1', [t])).rows;
  assert.strictEqual(d.length, 1); assert.deepStrictEqual([d[0].statut, d[0].unite_id, d[0].resident_ref], ['demandee', null, 'P-01050']);
  const v = await vue('ccs', d[0].id);
  assert.deepStrictEqual([v.sens, v.urgent, v.actions], ['interhospitalier', true, ['affecter_ccs']]);
  assert.strictEqual(await vue('para', d[0].id), undefined, 'l’équipage attend l’affectation du CCS');
  for (const e of [ids.mb, ids.sl]) assert.ok((await pool.query("SELECT 1 FROM notifications WHERE etablissement_id = $1 AND code = 'transport_transmis' AND message LIKE $2", [e, `%${d[0].numero}%`])).rowCount, `avis ${e}`);
  const tr = require('../src/transports'); const tt = (await pool.query('SELECT * FROM transferts WHERE id = $1', [t])).rows[0];
  assert.strictEqual((await tr.creerDepuisTransfert(pool, tt, { id: null })).statut, 'existant', 'jamais de doublon');
});

test('entre CHSLD (et CHSLD → hôpital) : la coordination passe par le transporteur et le CCS ; sens distingués', async () => {
  const TE = require('../src/types-etablissement');
  const cfgCh = await TE.configChsld(pool, ids.cfg);
  const chsld = async (code) => (await pool.query(`INSERT INTO etablissements (code, nom, ville, latitude, longitude, config_id, partage, module_actif, type_etablissement, modules)
    VALUES ($1, $1, 'Sherbrooke', 45.41, -71.90, $2, 'complet', true, 'chsld', '{"transport_ambulancier": true}') RETURNING id`, [code, cfgCh])).rows[0].id;
  const c1 = await chsld('CH-ERA'); const c2 = await chsld('CH-PIN');
  const u = (await pool.query("INSERT INTO utilisateurs (email, nom, mot_de_passe_hash, role) VALUES ('coord.era@demo.arrimo', 'Coord ERA', $1, 'coordonnateur') RETURNING id", [hacher(MOT_DE_PASSE_DEMO)])).rows[0].id;
  await pool.query('INSERT INTO utilisateur_etablissements VALUES ($1, $2)', [u, c1]); await connecter('era', 'coord.era@demo.arrimo');
  const res = async (ref) => (await pool.query(`INSERT INTO residents (etablissement_id, reference, prenom, nom, date_naissance, statut) VALUES ($1, $2, 'Prénom', 'Fictif', '1940-01-01', 'present') RETURNING id`, [c1, ref])).rows[0].id;
  const coord = async (num, type, ref, dest) => (await pool.query(`INSERT INTO coordinations (numero, type, resident_id, resident_ref, origine_id, destination_id, statut)
    VALUES ($1, $2, $3, $4, $5, $6, 'acceptee') RETURNING id`, [num, type, await res(ref), ref, c1, dest])).rows[0].id;
  const inter = await appel('era', 'POST', `/coordinations/${await coord('CO-STAB-1', 'transfert_chsld', 'R-01001', c2)}/transport`, { organisation_id: ids.ambA });
  assert.strictEqual(inter.statut, 200, JSON.stringify(inter.corps));
  const versHop = await appel('era', 'POST', `/coordinations/${await coord('CO-STAB-2', 'hospitalisation', 'R-01002', ids.mb)}/transport`, { organisation_id: ids.ambA });
  assert.strictEqual(versHop.statut, 200, JSON.stringify(versHop.corps));
  const a = await vue('ccs', inter.corps.id); const b = await vue('ccs', versHop.corps.id);
  assert.deepStrictEqual([a.sens, a.actions], ['interhebergement', ['affecter_ccs']]);
  assert.deepStrictEqual([b.sens, b.actions], ['hebergement_hopital', ['affecter_ccs']]);
  for (const e of [c1, c2]) assert.ok((await pool.query("SELECT 1 FROM notifications WHERE etablissement_id = $1 AND code = 'transport_demande' AND message LIKE $2", [e, `%${inter.corps.numero}%`])).rowCount, `avis ${e}`);
  // Hôpital → CHSLD (départ NSA) : sens distinct
  assert.strictEqual(require('../src/transports').sens({ destination_id: c1, origine_type: 'hopital', destination_type: 'chsld' }), 'hopital_hebergement');
});
