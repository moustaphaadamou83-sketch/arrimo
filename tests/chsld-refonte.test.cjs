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

test('Agenda : demande du portail confirmée, autre horaire, arrivée et départ réels (durée), visite spontanée ; isolement', async () => {
  const k = (await pool.query(`INSERT INTO resident_contacts (resident_id, prenom, nom, relation, telephone, autorisations) VALUES ($1, 'Proche', 'Fictif', 'fille', '555-0100', '{rendez_vous}') RETURNING id`, [ids.r2])).rows[0].id;
  const demain = new Date(Date.now() + 86400000);
  const v = (await pool.query('INSERT INTO demandes_visite (etablissement_id, resident_id, contact_id, souhaitee_le, participants) VALUES ($1, $2, $3, $4, 2) RETURNING id', [ids.c, ids.r2, k, demain])).rows[0].id;
  let r = await appel('coord', 'GET', `/chsld/agenda?etablissement_id=${ids.c}`);
  assert.strictEqual(r.status, 200, JSON.stringify(r.body)); assert.strictEqual(r.body.compteurs.en_attente, 1);
  assert.strictEqual((await appel('autre', 'GET', `/chsld/agenda?etablissement_id=${ids.c}`)).status, 403);
  assert.strictEqual((await appel('ent', 'GET', `/chsld/agenda?etablissement_id=${ids.c}`)).status, 403);
  // Autre horaire dans le passé refusé ; puis proposé ; puis accepté par l'établissement (l'horaire retenu devient l'horaire prévu)
  assert.strictEqual((await appel('coord', 'POST', `/chsld/agenda/${v}/action`, { action: 'proposer', alternative_le: new Date(Date.now() - 3600000).toISOString() })).status, 400);
  const alt = new Date(Date.now() + 2 * 86400000).toISOString();
  assert.strictEqual((await appel('coord', 'POST', `/chsld/agenda/${v}/action`, { action: 'proposer', alternative_le: alt })).body.statut, 'alternative_proposee');
  r = await appel('coord', 'POST', `/chsld/agenda/${v}/action`, { action: 'accepter' });
  assert.strictEqual(r.body.statut, 'acceptee'); assert.strictEqual(new Date(r.body.souhaitee_le).toISOString(), alt);
  assert.strictEqual((await appel('coord', 'POST', `/chsld/agenda/${v}/action`, { action: 'depart' })).status, 409, 'départ impossible avant l’arrivée');
  assert.strictEqual((await appel('coord', 'POST', `/chsld/agenda/${v}/action`, { action: 'arrivee' })).body.statut, 'en_cours');
  r = await appel('coord', 'POST', `/chsld/agenda/${v}/action`, { action: 'depart' });
  assert.strictEqual(r.body.statut, 'terminee'); assert.ok(r.body.arrivee_le && r.body.depart_le);
  // Visite spontanée : arrivée enregistrée tout de suite, sans contact
  r = await appel('coord', 'POST', '/chsld/agenda/spontanee', { etablissement_id: ids.c, resident_id: ids.r2, visiteur_nom: 'Visiteur fictif', participants: 3 });
  assert.strictEqual(r.body.statut, 'en_cours'); assert.strictEqual(r.body.spontanee, true);
  assert.strictEqual((await appel('coord', 'POST', '/chsld/agenda/spontanee', { etablissement_id: ids.c, resident_id: ids.r2, visiteur_nom: '' })).status, 400);
  // Journal : aucun nom de visiteur
  const j = (await pool.query("SELECT string_agg(detail, ' ') d FROM journal WHERE etablissement_id = $1 AND action LIKE '%visit%'", [ids.c])).rows[0].d || '';
  assert.doesNotMatch(j, /Fictif|Visiteur fictif/);
});

test('Proches : rôles, autorisations, compte au portail, visites prévues ; isolement et entretien refusés', async () => {
  const r = await appel('coord', 'GET', `/chsld/proches?etablissement_id=${ids.c}`);
  assert.strictEqual(r.status, 200);
  const p = r.body.find((x) => x.nom === 'Fictif'); assert.ok(p); assert.strictEqual(p.portail, 'aucun'); assert.deepStrictEqual(p.autorisations, ['rendez_vous']);
  assert.strictEqual((await appel('autre', 'GET', `/chsld/proches?etablissement_id=${ids.c}`)).status, 403);
  assert.strictEqual((await appel('ent', 'GET', `/chsld/proches?etablissement_id=${ids.c}`)).status, 403);
});

test('Arrivée par QR : jeton propre à la visite, vérifié à temps constant ; un mauvais jeton est refusé', async () => {
  const k = (await pool.query(`SELECT id FROM resident_contacts WHERE nom = 'Fictif' LIMIT 1`)).rows[0].id;
  const v = (await pool.query(`INSERT INTO demandes_visite (etablissement_id, resident_id, contact_id, souhaitee_le, statut, qr_jeton) VALUES ($1, $2, $3, now() + interval '1 hour', 'acceptee', $4) RETURNING id`,
    [ids.c, ids.r2, k, 'a'.repeat(32)])).rows[0].id;
  assert.strictEqual((await appel('coord', 'POST', `/chsld/agenda/${v}/action`, { action: 'arrivee', jeton: 'b'.repeat(32) })).status, 403);
  assert.strictEqual((await appel('coord', 'POST', `/chsld/agenda/${v}/action`, { action: 'annuler', jeton: 'a'.repeat(32) })).status, 403, 'le jeton ne sert qu’à l’arrivée');
  const r = await appel('coord', 'POST', `/chsld/agenda/${v}/action`, { action: 'arrivee', jeton: 'a'.repeat(32) });
  assert.strictEqual(r.status, 200); assert.strictEqual(r.body.statut, 'en_cours');
  assert.strictEqual((await appel('autre', 'POST', `/chsld/agenda/${v}/action`, { action: 'depart' })).status, 403, 'un autre établissement ne peut pas agir');
});

test('Escalades réglées depuis SH : même grille que l’établissement, validée et journalisée', async () => {
  const S = require('../src/suivi-alertes');
  const g = { id: null, role: 'gestionnaire', gestionnaire: true, etabs: [ids.c] };
  const avant = await S.lireGrille(pool, g, { etablissement_id: ids.c });
  const type = Object.keys(avant.grille)[0];
  await assert.rejects(S.enregistrerGrille(pool, g, { etablissement_id: ids.c, type, niveaux: [{ role: 'inconnu', delai_min: 10 }] }));
  const apres = await S.enregistrerGrille(pool, g, { etablissement_id: ids.c, type, niveaux: [{ role: 'coordonnateur', delai_min: 15 }, { role: 'admin_etab', delai_min: 30 }] });
  assert.deepStrictEqual(apres.grille[type].niveaux.map((n) => [n.role, n.delai_min]), [['coordonnateur', 15], ['admin_etab', 30]]);
  assert.strictEqual(apres.grille[type].configuree, true);
});

test('Places : synthèse interne et réseau, liste d’attente dans l’ordre officiel, départ prévisionnel jamais compté comme libre', async () => {
  // Une place libre du CHSLD et deux demandes en attente (la plus ancienne d'abord)
  const modele = (await pool.query("SELECT chambre_id, unite_id, type_id FROM lits WHERE etablissement_id = $1 LIMIT 1", [ids.h])).rows[0];
  ids.lit = (await pool.query("INSERT INTO lits (chambre_id, unite_id, type_id, etablissement_id, code, etat) VALUES ($1, $2, $3, $4, 'REF-101', 'libre') RETURNING id", [modele.chambre_id, modele.unite_id, modele.type_id, ids.c])).rows[0].id;
  await pool.query("INSERT INTO demandes_hebergement (etablissement_id, numero, provenance, statut, cree_le) VALUES ($1, 'DH-90002', 'domicile', 'en_verification', now() - interval '10 days')", [ids.c]);
  let r = await appel('coord', 'GET', `/chsld/places-synthese?etablissement_id=${ids.c}`);
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.strictEqual(r.body.demandes[0].numero, 'DH-90002', 'ordre officiel : la plus ancienne demande d’abord');
  assert.ok(r.body.demandes.every((d, i) => d.rang === i + 1));
  assert.ok(r.body.internes.libres >= 1); assert.ok(r.body.demandes[0].places_compatibles >= 1);
  const libresAvant = r.body.internes.libres;
  // Départ prévisionnel : validé, jamais une place libre
  assert.strictEqual((await appel('coord', 'PUT', `/chsld/residents/${ids.r4}/depart-prevu`, { le: '2026-12-20', confirmation: 'peut-etre' })).status, 400);
  assert.strictEqual((await appel('ent', 'PUT', `/chsld/residents/${ids.r4}/depart-prevu`, { le: '2026-12-20', confirmation: 'probable' })).status, 403);
  assert.strictEqual((await appel('coord', 'PUT', `/chsld/residents/${ids.r4}/depart-prevu`, { le: '2026-12-20', confirmation: 'probable', destination: 'Domicile', conditions: 'Aménagement du logement' })).status, 200);
  r = await appel('coord', 'GET', `/chsld/places-synthese?etablissement_id=${ids.c}`);
  assert.strictEqual(r.body.internes.libres, libresAvant); assert.strictEqual(r.body.internes.susceptibles, 1);
  const mv = await appel('coord', 'GET', `/chsld/mouvements?etablissement_id=${ids.c}`);
  assert.ok(mv.body.dossiers.some((x) => x.cle === `depart_prevu:${ids.r4}` && x.statut === 'prevu'));
  assert.strictEqual((await appel('coord', 'PUT', `/chsld/residents/${ids.r4}/depart-prevu`, null)).body.depart_prevu, null);
  assert.strictEqual((await appel('autre', 'GET', `/chsld/places-synthese?etablissement_id=${ids.c}`)).status, 403);
});

test('Place libérée : le responsable est prévenu une seule fois s’il existe des demandes compatibles', async () => {
  const { transaction: tx } = require('../src/db'); const { changerEtat } = require('../src/regles');
  await tx(pool, (c) => changerEtat(c, pool, null, ids.lit, 'reserve', {}));
  await tx(pool, (c) => changerEtat(c, pool, null, ids.lit, 'libre', {}));
  const P = require('../src/places-chsld');
  assert.strictEqual(await P.notifierPlacesLiberees(pool), 1);
  assert.strictEqual(await P.notifierPlacesLiberees(pool), 0, 'une seule notification par libération');
  const n = (await pool.query("SELECT message FROM notifications WHERE etablissement_id = $1 AND code = 'place_liberee' ORDER BY id DESC LIMIT 1", [ids.c])).rows[0];
  assert.match(n.message, /REF-101/); assert.match(n.message, /règles officielles/);
});

test('Périmètre par unité : le personnel soignant affecté à une unité ne voit que ses résidents', async () => {
  const soin = await compte('soin', 'equipe_soins', ids.c);
  const avant = (await appel('soin', 'GET', `/chsld/residents?etablissement_id=${ids.c}`)).body.length;
  await pool.query("INSERT INTO utilisateur_postes (utilisateur_id, etablissement_id, unite) VALUES ($1, $2, 'Unité inexistante')", [soin, ids.c]);
  const apres = (await appel('soin', 'GET', `/chsld/residents?etablissement_id=${ids.c}`)).body;
  assert.ok(apres.length <= avant); assert.ok(apres.every((x) => !x.lit), 'seulement les résidents sans lit hors de son unité');
  assert.strictEqual((await appel('coord', 'GET', `/chsld/residents?etablissement_id=${ids.c}`)).body.length >= avant, true, 'la coordination voit tout');
});
