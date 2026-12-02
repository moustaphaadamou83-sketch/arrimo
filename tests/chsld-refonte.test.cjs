'use strict';
/** Refonte CHSLD / LTC (2 déc. 2026) : module unique Mouvements (lecture des moteurs existants, compteurs = liste, prochaine action,
 *  isolement), recherche des destinations (proximité, capacité déclarée ou confirmée, recommandation jamais vers une urgence saturée). */
const test = require('node:test');
const assert = require('node:assert');
const { demarrerServeur } = require('./serveur-test.cjs');
const { creerPool } = require('../src/db');
const { creerApp } = require('../src/app');
const { viderBase } = require('../db/vider');
const { seed, MOT_DE_PASSE_DEMO } = require('../db/seed');
const { hacher } = require('../src/auth');

let pool; let serveur; let base; const tok = {}; const ids = {}; const envAvant = process.env.ARRIMO_ENV;
async function appel(qui, m, c, b) {
  const r = await fetch(`${base}/api${c}`, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok[qui]}` }, body: b ? JSON.stringify(b) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
}
async function compte(cle, role, etab) {
  const u = (await pool.query('INSERT INTO utilisateurs (email, nom, mot_de_passe_hash, role) VALUES ($1, $2, $3, $4) RETURNING id', [`${cle}@demo.arrimo`, `Nom ${cle}`, hacher(MOT_DE_PASSE_DEMO), role])).rows[0].id;
  await pool.query('INSERT INTO utilisateur_etablissements VALUES ($1, $2)', [u, etab]);
  tok[cle] = (await (await fetch(`${base}/api/connexion`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${cle}@demo.arrimo`, mot_de_passe: MOT_DE_PASSE_DEMO }) })).json()).token;
  return u;
}
const resident = async (etab, ref, statut) => (await pool.query(`INSERT INTO residents (etablissement_id, reference, prenom, nom, date_naissance, statut)
  VALUES ($1, $2, 'Démo', $3, '1940-01-01', $4) RETURNING id`, [etab, ref, `Résident ${ref}`, statut])).rows[0].id;
const coordination = async (numero, type, res, ref, o, d, statut) => (await pool.query(`INSERT INTO coordinations (numero, type, resident_id, resident_ref, origine_id, destination_id, statut)
  VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, [numero, type, res, ref, o, d, statut])).rows[0].id;

test.before(async () => {
  process.env.ARRIMO_ENV = 'demo'; require('./routeur-fictif.cjs').activer();
  pool = creerPool(process.env.TEST_DATABASE_URL); await viderBase(pool); await seed(pool, { silencieux: true });
  serveur = await demarrerServeur(creerApp(pool)); base = `http://127.0.0.1:${serveur.address().port}`;
  const h = (await pool.query("SELECT id, config_id, latitude, longitude FROM etablissements WHERE code = 'MB'")).rows[0]; ids.h = h.id;
  await pool.query(`UPDATE etablissements SET modules = COALESCE(modules, '{}'::jsonb) || '{"liaison_chsld": true}' WHERE type_etablissement = 'hopital'`);
  const mk = async (code, nom, dlat) => (await pool.query(`INSERT INTO etablissements (code, nom, ville, latitude, longitude, config_id, module_actif, type_etablissement, modules)
    VALUES ($1, $2, 'Ville', $3, $4, $5, true, 'chsld', '{"residents": true, "hospitalisations": true, "reseau_chsld": true, "bourse_places": true}') RETURNING id`, [code, nom, h.latitude + dlat, h.longitude, h.config_id])).rows[0].id;
  ids.c = await mk('CH-R1', 'CHSLD refonte', 0.01); ids.c2 = await mk('CH-R2', 'CHSLD voisin', 0.05);
  ids.coord = await compte('coord', 'admin_etab', ids.c); ids.ent = await compte('ent', 'entretien', ids.c); ids.autre = await compte('autre', 'admin_etab', ids.c2);
  // Résidents : un hospitalisé (hospitalisation reçue, la plus récente), un présent dont l'ancienne hospitalisation est finie, un absent
  ids.r1 = await resident(ids.c, 'R-10001', 'hospitalise'); ids.r2 = await resident(ids.c, 'R-10002', 'present'); ids.r3 = await resident(ids.c, 'R-10003', 'absent');
  ids.r4 = await resident(ids.c, 'R-10004', 'present');
  ids.co1 = await coordination('CO-90001', 'hospitalisation', ids.r1, 'R-10001', ids.c, ids.h, 'recue');
  ids.co2 = await coordination('CO-90002', 'hospitalisation', ids.r2, 'R-10002', ids.c, ids.h, 'recue');      // terminée : le résident est revenu
  ids.co3 = await coordination('CO-90003', 'transfert_chsld', ids.r4, 'R-10004', ids.c, ids.c2, 'acceptee');   // à nous : confirmer le départ
  ids.dh = (await pool.query(`INSERT INTO demandes_hebergement (etablissement_id, numero, provenance, reference_externe, statut, hopital_id) VALUES ($1, 'DH-90001', 'hopital', 'P-55555', 'recue', $2) RETURNING id`, [ids.c, ids.h])).rows[0].id;
});
test.after(async () => { process.env.ARRIMO_ENV = envAvant; await new Promise((r) => serveur.close(r)); await pool.end(); });

test('Mouvements : une liste, des types, la prochaine action ; compteurs calculés sur la même liste', async () => {
  const r = await appel('coord', 'GET', `/chsld/mouvements?etablissement_id=${ids.c}`);
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  const d = r.body; const par = (n) => d.dossiers.find((x) => x.numero === n);
  assert.strictEqual(par('CO-90001').type, 'chsld_hopital'); assert.strictEqual(par('CO-90001').etat, 'en_cours'); assert.match(par('CO-90001').prochaine_action, /place conservée/);
  assert.strictEqual(par('CO-90002')?.etat ?? 'termine', 'termine', 'une hospitalisation dont le résident est revenu n’est plus en cours');
  assert.strictEqual(par('CO-90003').etat, 'a_traiter'); assert.strictEqual(par('CO-90003').a_moi, true); assert.strictEqual(par('CO-90003').sens, 'depart');
  assert.strictEqual(par('DH-90001').type, 'admission_nsa'); assert.strictEqual(par('DH-90001').etat, 'a_traiter'); assert.strictEqual(par('DH-90001').sens, 'arrivee');
  assert.ok(d.dossiers.some((x) => x.type === 'sortie_temporaire' && x.personne.resident_id === ids.r3));
  // Compteurs = liste (aucun écart)
  const ouverts = d.dossiers.filter((x) => x.etat !== 'termine');
  assert.strictEqual(d.compteurs.a_traiter, d.dossiers.filter((x) => x.etat === 'a_traiter').length);
  assert.strictEqual(d.compteurs.arrivees, ouverts.filter((x) => x.sens === 'arrivee').length);
  assert.strictEqual(d.compteurs.departs, ouverts.filter((x) => x.sens === 'depart').length);
  assert.strictEqual(d.compteurs.tous, d.dossiers.length);
  // Hospitalisés en cours = résidents réellement hospitalisés
  assert.strictEqual(ouverts.filter((x) => x.type === 'chsld_hopital' && x.etat === 'en_cours').length, 1);
  // Le CHSLD destinataire voit le même dossier inter-CHSLD, avec SA prochaine action
  const vu = (await appel('autre', 'GET', `/chsld/mouvements?etablissement_id=${ids.c2}`)).body.dossiers.find((x) => x.numero === 'CO-90003');
  assert.strictEqual(vu.sens, 'arrivee'); assert.strictEqual(vu.a_moi, false); assert.strictEqual(vu.personne.nom, null, 'l’autre établissement ne voit que la référence');
});

test('Mouvements et destinations : isolement des établissements et rôle entretien refusé', async () => {
  assert.strictEqual((await appel('autre', 'GET', `/chsld/mouvements?etablissement_id=${ids.c}`)).status, 403);
  assert.strictEqual((await appel('ent', 'GET', `/chsld/mouvements?etablissement_id=${ids.c}`)).status, 403);
  assert.strictEqual((await appel('ent', 'GET', `/chsld/destinations?etablissement_id=${ids.c}`)).status, 403);
});

test('Destinations : la plus proche d’abord, capacité déclarée distincte de confirmée, jamais une urgence saturée recommandée', async () => {
  let r = await appel('coord', 'GET', `/chsld/destinations?etablissement_id=${ids.c}&type=hopital`);
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  const km = r.body.destinations.map((x) => x.distance_km); assert.deepStrictEqual(km, [...km].sort((a, b) => a - b));
  assert.match(r.body.avertissement, /jamais une garantie/);
  for (const x of r.body.destinations) assert.ok(['confirmee', 'declaree', 'aucune'].includes(x.capacite));
  const reco = r.body.recommandation.id;
  await pool.query("UPDATE etablissements SET urgence_statut_declare = 'saturation' WHERE id = $1", [reco]);
  r = await appel('coord', 'GET', `/chsld/destinations?etablissement_id=${ids.c}&type=hopital`);
  assert.notStrictEqual(r.body.recommandation?.id, reco, 'une urgence saturée n’est jamais recommandée');
  await pool.query('UPDATE etablissements SET urgence_statut_declare = NULL WHERE id = $1', [reco]);
  r = await appel('coord', 'GET', `/chsld/destinations?etablissement_id=${ids.c}&type=chsld`);
  assert.ok(r.body.destinations.every((x) => x.id !== ids.c));
});
