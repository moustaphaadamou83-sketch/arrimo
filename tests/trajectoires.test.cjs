'use strict';
/** Trajectoires interétablissements (5 déc. 2026) : chaque parcours de bout en bout, circuit MAH et direct, refus, annulation,
 *  absence de place, place déclinée, retards, hébergement temporaire, hôpital → milieu de vie, consentement, conventions,
 *  isolation, module coupé par SH, intégration du logiciel MAH (connecteur, idempotence), Vigilance, Chrono, journal, vue unifiée. */
const test = require('node:test');
const assert = require('node:assert');
const { demarrerServeur } = require('./serveur-test.cjs');
const { creerPool } = require('../src/db');
const { creerApp } = require('../src/app');
const { viderBase } = require('../db/vider');
const { seed, MOT_DE_PASSE_DEMO } = require('../db/seed');
const { hacher } = require('../src/auth');
const { hacherCle } = require('../src/connecteurs');

let pool; let serveur; let base; const tok = {}; const ids = {}; const envAvant = process.env.ARRIMO_ENV;
async function appel(qui, m, c, b, h = {}) {
  const r = await fetch(`${base}/api${c}`, { method: m, headers: { 'Content-Type': 'application/json', ...(qui ? { Authorization: `Bearer ${tok[qui]}` } : {}), ...h }, body: b ? JSON.stringify(b) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
}
async function compte(cle, role, etab, org = null) {
  const u = (await pool.query('INSERT INTO utilisateurs (email, nom, mot_de_passe_hash, role) VALUES ($1, $2, $3, $4) RETURNING id', [`${cle}@demo.arrimo`, `Nom ${cle}`, hacher(MOT_DE_PASSE_DEMO), role])).rows[0].id;
  if (etab) await pool.query('INSERT INTO utilisateur_etablissements VALUES ($1, $2)', [u, etab]);
  if (org) await pool.query('INSERT INTO utilisateur_organisations VALUES ($1, $2)', [u, org]);
  tok[cle] = (await (await fetch(`${base}/api/connexion`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${cle}@demo.arrimo`, mot_de_passe: MOT_DE_PASSE_DEMO }) })).json()).token;
  assert.ok(tok[cle], `connexion ${cle}`);
  return u;
}
const ok = (r, s = 200) => { assert.strictEqual(r.status, s, JSON.stringify(r.body)); return r.body; };
const code = (r, s, c) => { assert.strictEqual(r.status, s, JSON.stringify(r.body)); if (c) assert.strictEqual(r.body.code, c, JSON.stringify(r.body)); };
let nRes = 40000;
const resident = async (etab) => {
  const id = (await pool.query(`INSERT INTO residents (etablissement_id, reference, prenom, nom, date_naissance, statut) VALUES ($1, $2, 'Démo', 'Résident', '1940-01-01', 'present') RETURNING id`, [etab, `R-${nRes += 1}`])).rows[0].id;
  const lit = await litDe(etab, 'occupe', `R-${nRes}`);
  await pool.query('UPDATE residents SET lit_id = $2 WHERE id = $1', [id, lit]);
  return id;
};
let nLit = 0;
async function litDe(etab, etat = 'libre', ref = null) {
  const m = (await pool.query('SELECT chambre_id, unite_id, type_id FROM lits LIMIT 1')).rows[0];
  return (await pool.query(`INSERT INTO lits (chambre_id, unite_id, type_id, etablissement_id, code, etat, patient_ref) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, [m.chambre_id, m.unite_id, m.type_id, etab, `T-${nLit += 1}`, etat, ref])).rows[0].id;
}
const version = async (id) => (await pool.query('SELECT version FROM trajectoires WHERE id = $1', [id])).rows[0].version;
const agir = async (qui, id, corps) => appel(qui, 'POST', `/trajectoires/${id}/action`, { ...corps, version: await version(id) });
async function terminerTaches(etab) { await pool.query(`UPDATE taches_etab SET statut = 'faite', fait_le = now() WHERE etablissement_id = $1 AND statut IN ('a_faire', 'en_cours')`, [etab]); }

test.before(async () => {
  process.env.ARRIMO_ENV = 'demo'; require('./routeur-fictif.cjs').activer();
  pool = creerPool(process.env.TEST_DATABASE_URL); await viderBase(pool); await seed(pool, { silencieux: true });
  serveur = await demarrerServeur(creerApp(pool)); base = `http://127.0.0.1:${serveur.address().port}`;
  const h = (await pool.query("SELECT id, config_id, latitude, longitude FROM etablissements WHERE code = 'MB'")).rows[0]; ids.hop = h.id;
  await pool.query(`UPDATE etablissements SET modules = COALESCE(modules, '{}'::jsonb) || '{"trajectoires": true}' WHERE id = $1`, [h.id]);
  const cfgC = await require('../src/types-etablissement').configChsld(pool, h.config_id);
  const mk = async (c, nom, type, mods = { trajectoires: true }) => (await pool.query(`INSERT INTO etablissements (code, nom, ville, latitude, longitude, config_id, module_actif, type_etablissement, type_local_code, modules)
    VALUES ($1, $2, 'Ville', $3, $4, $5, true, 'chsld', $6, $7) RETURNING id`, [c, nom, h.latitude, h.longitude, cfgC, type, JSON.stringify({ residents: true, ...mods })])).rows[0].id;
  ids.rpa = await mk('RPA-T1', 'RPA des Lilas', 'rpa');
  ids.rpa2 = await mk('RPA-T2', 'RPA du Lac', 'rpa');
  ids.ri = await mk('RI-T3', 'RI des Saules', 'ri');
  ids.rtf = await mk('RTF-T4', 'RTF Famille Roy', 'rtf');
  ids.chsld = await mk('CH-T5', 'CHSLD public du Parc', 'chsld');
  ids.chsld2 = await mk('CH-T6', 'CHSLD conventionné des Cèdres', 'chsld');
  ids.sans = await mk('CH-T7', 'CHSLD sans trajectoires', 'chsld', {});
  ids.autre = await mk('RPA-T8', 'RPA étrangère', 'rpa');
  await pool.query(`INSERT INTO ressource_profils (etablissement_id, statut_ressource) VALUES ($1, 'public'), ($2, 'conventionne')`, [ids.chsld, ids.chsld2]);
  const cfg = h.config_id;
  ids.mah = (await pool.query(`INSERT INTO organisations_secours (code, nom, type, config_id, profils) VALUES ('MAH-T', 'MAH de test', 'mah', $1, '{mah}') RETURNING id`, [cfg])).rows[0].id;
  ids.mah2 = (await pool.query(`INSERT INTO organisations_secours (code, nom, type, config_id, profils) VALUES ('MAH-T2', 'Autre MAH', 'mah', $1, '{mah}') RETURNING id`, [cfg])).rows[0].id;
  ids.clsc = (await pool.query(`INSERT INTO organisations_secours (code, nom, type, config_id, profils) VALUES ('CLSC-T', 'CLSC', 'prestataire', $1, '{visites}') RETURNING id`, [cfg])).rows[0].id;
  await compte('rpa', 'coordonnateur', ids.rpa); await compte('rpa_inf', 'equipe_soins', ids.rpa); await compte('rpa_ent', 'entretien', ids.rpa);
  await compte('rpa2', 'coordonnateur', ids.rpa2); await compte('ri', 'coordonnateur', ids.ri); await compte('rtf', 'coordonnateur', ids.rtf);
  await compte('chsld', 'coordonnateur', ids.chsld); await compte('chsld2', 'coordonnateur', ids.chsld2); await compte('autre', 'coordonnateur', ids.autre);
  await compte('hop', 'coordonnateur', ids.hop);
  await compte('mah', 'intervenant', null, ids.mah); await compte('mah2', 'intervenant', null, ids.mah2); await compte('clsc', 'intervenant', null, ids.clsc);
  for (const e of [ids.chsld, ids.chsld2, ids.rpa, ids.rpa2, ids.ri]) { await litDe(e); await litDe(e); }
});
test.after(async () => { process.env.ARRIMO_ENV = envAvant; await new Promise((r) => serveur.close(r)); await pool.end(); });

const etapesMah = async (id, jusque, destId) => {
  for (const etape of ['evaluation_requise', 'evaluation_realisee', 'orientation_autorisee']) { ok(await agir('mah', id, { action: 'etape', etape })); if (etape === jusque) return; }
  if (jusque === 'orientation_autorisee') return;
  ok(await agir('mah', id, { action: 'etape', etape: 'place_confirmee', destination_id: destId }));
};

test('1. RPA → CHSLD public : circuit MAH imposé, consentement, ordre, RPA sans attribution, jusqu’à l’admission terminée', async () => {
  const r1 = await resident(ids.rpa);
  code(await appel('rpa', 'POST', '/trajectoires', { etablissement_id: ids.rpa, type: 'admission_permanente', resident_id: r1, destination_genre: 'chsld_public', mah_organisation_id: ids.mah }), 400, 'consentement_requis');
  code(await appel('rpa', 'POST', '/trajectoires', { etablissement_id: ids.rpa, type: 'admission_permanente', resident_id: r1, destination_genre: 'chsld_public', consentement: { par: 'usager' } }), 400, 'mah_requis');
  // Destination publique choisie directement : ignorée, le circuit reste MAH (aucune place attribuée par la RPA)
  const t = ok(await appel('rpa', 'POST', '/trajectoires', { etablissement_id: ids.rpa, type: 'admission_permanente', resident_id: r1, destination_id: ids.chsld, mah_organisation_id: ids.mah, consentement: { par: 'representant' }, cle: 'test-traj-0001' }));
  assert.strictEqual(t.circuit, 'mah'); assert.strictEqual(t.destination_id, null); assert.deepStrictEqual(t.prochaine, { etape: 'evaluation_requise', responsable: 'mah', facultative: false });
  assert.strictEqual(ok(await appel('rpa', 'POST', '/trajectoires', { etablissement_id: ids.rpa, type: 'admission_permanente', resident_id: r1, destination_genre: 'chsld_public', mah_organisation_id: ids.mah, consentement: { par: 'usager' }, cle: 'test-traj-0001' })).rejoue, true, 'idempotence');
  code(await appel('rpa', 'POST', '/trajectoires', { etablissement_id: ids.rpa, type: 'changement_milieu', resident_id: r1, destination_genre: 'chsld_public', mah_organisation_id: ids.mah, consentement: { par: 'usager' } }), 409, 'trajectoire_deja_ouverte');
  // La RPA ne peut ni évaluer ni attribuer une place en CHSLD public
  code(await agir('rpa', t.id, { action: 'etape', etape: 'evaluation_requise' }), 403, 'etape_reservee_mah');
  code(await agir('mah', t.id, { action: 'etape', etape: 'place_confirmee', destination_id: ids.chsld }), 409, 'etape_hors_ordre');
  await etapesMah(t.id, 'orientation_autorisee');
  code(await agir('rpa', t.id, { action: 'etape', etape: 'place_confirmee', destination_id: ids.chsld }), 403, 'etape_reservee_mah');
  code(await agir('chsld', t.id, { action: 'etape', etape: 'place_confirmee', destination_id: ids.chsld }), 404, 'trajectoire_introuvable');
  code(await agir('mah', t.id, { action: 'etape', etape: 'place_confirmee', destination_id: ids.chsld2 }), 409, 'destination_genre_different');
  code(await agir('mah', t.id, { action: 'etape', etape: 'place_confirmee', destination_id: ids.sans }), 409, 'destination_sans_trajectoires');
  ok(await agir('mah', t.id, { action: 'etape', etape: 'place_confirmee', destination_id: ids.chsld }));   // attente sautée : place libre
  // La destination voit la référence, jamais l'identité ; l'origine la voit (démo)
  const vd = ok(await appel('chsld', 'GET', `/trajectoires/${t.id}`)); assert.ok(!('identite' in vd) && !('resident_id' in vd)); assert.ok(vd.mes_roles.includes('destination'));
  const lit = (await pool.query(`SELECT id FROM lits WHERE etablissement_id = $1 AND etat = 'libre' LIMIT 1`, [ids.chsld])).rows[0].id;
  code(await agir('rpa', t.id, { action: 'etape', etape: 'preparation', lit_id: lit }), 403, 'etape_reservee_destination');
  ok(await agir('chsld', t.id, { action: 'etape', etape: 'preparation', lit_id: lit }));
  assert.strictEqual((await pool.query('SELECT etat FROM lits WHERE id = $1', [lit])).rows[0].etat, 'reserve');
  assert.ok((await pool.query(`SELECT 1 FROM taches_etab WHERE lit_id = $1 AND type = 'preparation_chambre' AND assigne_role = 'entretien'`, [lit])).rowCount, 'tâche entretien');
  const litOrigine = (await pool.query('SELECT lit_id FROM residents WHERE id = $1', [r1])).rows[0].lit_id;
  ok(await agir('rpa', t.id, { action: 'etape', etape: 'transport' }));
  assert.strictEqual((await pool.query('SELECT etat FROM lits WHERE id = $1', [litOrigine])).rows[0].etat, 'nettoyage');
  assert.strictEqual((await pool.query('SELECT statut, presence FROM residents WHERE id = $1', [r1])).rows[0].presence, 'en_transport');
  code(await agir('rpa', t.id, { action: 'annuler', motif: 'choix_usager' }), 409, 'annulation_apres_depart');
  code(await agir('chsld', t.id, { action: 'etape', etape: 'reception' }), 409, 'chambre_non_prete');
  await terminerTaches(ids.chsld);
  ok(await agir('chsld', t.id, { action: 'etape', etape: 'reception' }));
  ok(await agir('chsld', t.id, { action: 'etape', etape: 'admission_terminee' }));
  const f = (await pool.query('SELECT * FROM trajectoires WHERE id = $1', [t.id])).rows[0];
  assert.strictEqual(f.statut, 'terminee');
  assert.strictEqual((await pool.query('SELECT statut FROM residents WHERE id = $1', [r1])).rows[0].statut, 'transfere');
  const n = (await pool.query('SELECT statut, etablissement_id, lit_id FROM residents WHERE id = $1', [f.resident_destination_id])).rows[0];
  assert.deepStrictEqual([n.statut, n.etablissement_id, n.lit_id], ['present', ids.chsld, lit]);
  assert.ok((await pool.query('SELECT 1 FROM identites_liens WHERE resident_source_id = $1 AND resident_cible_id = $2', [r1, f.resident_destination_id])).rowCount, 'dossier relié, pas copié en double');
  // Événements métier (Chrono, Sillage) pour les deux établissements ; journal sans identité
  const ev = (await pool.query(`SELECT type, etablissement_id FROM evenements_metier WHERE objet = 'trajectoire' AND objet_id = $1`, [t.id])).rows;
  for (const ty of ['TrajectoryRequested', 'TrajectoryPlaceConfirmed', 'TrajectoryDeparted', 'TrajectoryReceived', 'TrajectoryCompleted']) assert.ok(ev.some((x) => x.type === ty), ty);
  assert.ok(ev.some((x) => x.etablissement_id === ids.chsld) && ev.some((x) => x.etablissement_id === ids.rpa));
  const j = (await pool.query(`SELECT detail FROM journal WHERE action LIKE 'Trajectoire%' AND detail LIKE $1`, [`${f.numero}%`])).rows;
  assert.ok(j.length >= 10 && j.every((x) => !/Démo|Résident/.test(x.detail)), 'journal : numéro seulement');
  const h = ok(await appel('rpa', 'GET', `/trajectoires/${t.id}`)).historique;
  assert.deepStrictEqual(h.map((x) => x.etape), ['demande', 'evaluation_requise', 'evaluation_realisee', 'orientation_autorisee', 'place_confirmee', 'preparation', 'transport', 'reception', 'admission_terminee']);
});

test('2. RPA → RPA (privé, direct) : convention exigée, aucune étape MAH, refus de la ressource', async () => {
  const r = await resident(ids.rpa);
  code(await appel('rpa', 'POST', '/trajectoires', { etablissement_id: ids.rpa, type: 'changement_milieu', resident_id: r, destination_id: ids.rpa2, consentement: { par: 'usager' } }), 403, 'convention_absente');
  await pool.query(`INSERT INTO conventions_partage (etablissement_id, partenaire_etablissement_id, services, statut, debut) VALUES ($1, $2, '{transferts}', 'active', current_date)`, [ids.rpa, ids.rpa2]);
  const t = ok(await appel('rpa', 'POST', '/trajectoires', { etablissement_id: ids.rpa, type: 'changement_milieu', resident_id: r, destination_id: ids.rpa2, consentement: { par: 'usager' } }));
  assert.strictEqual(t.circuit, 'direct'); assert.ok(!t.etapes_prevues.includes('evaluation_requise'));
  code(await agir('mah', t.id, { action: 'etape', etape: 'place_confirmee' }), 404, 'trajectoire_introuvable');
  code(await agir('rpa2', t.id, { action: 'etape', etape: 'evaluation_requise' }), 400, 'etape_hors_circuit');
  code(await agir('rpa2', t.id, { action: 'refuser' }), 400, 'motif_requis');
  ok(await agir('rpa2', t.id, { action: 'refuser', motif: 'capacite_insuffisante' }));
  assert.strictEqual((await pool.query('SELECT statut, motif FROM trajectoires WHERE id = $1', [t.id])).rows[0].statut, 'refusee');
  // Nouvelle demande : complète, sans MAH
  const t2 = ok(await appel('rpa', 'POST', '/trajectoires', { etablissement_id: ids.rpa, type: 'changement_milieu', resident_id: r, destination_id: ids.rpa2, consentement: { par: 'usager' } }));
  ok(await agir('rpa2', t2.id, { action: 'etape', etape: 'place_confirmee' }));
  const lit = (await pool.query(`SELECT id FROM lits WHERE etablissement_id = $1 AND etat = 'libre' LIMIT 1`, [ids.rpa2])).rows[0].id;
  ok(await agir('rpa2', t2.id, { action: 'etape', etape: 'preparation', lit_id: lit }));
  ok(await agir('rpa', t2.id, { action: 'etape', etape: 'transport' }));
  await terminerTaches(ids.rpa2);
  ok(await agir('rpa2', t2.id, { action: 'etape', etape: 'reception' }));
  assert.strictEqual(ok(await agir('rpa2', t2.id, { action: 'etape', etape: 'admission_terminee' })).statut, 'terminee');
});

test('3. RI → CHSLD conventionné : aucune place (attente + retard, Vigilance), place déclinée, puis attribution ; RTF refusée ; CHSLD → CHSLD annulé', async () => {
  const t = ok(await appel('ri', 'POST', '/trajectoires', { etablissement_id: ids.ri, type: 'admission_permanente', resident_id: await resident(ids.ri), destination_genre: 'chsld_conventionne', mah_organisation_id: ids.mah, consentement: { par: 'usager' } }));
  await etapesMah(t.id, 'orientation_autorisee');
  ok(await agir('mah', t.id, { action: 'etape', etape: 'attente_place' }));
  ok(await agir('mah', t.id, { action: 'retard', motif: 'aucune_place' }));
  const al = ok(await appel('ri', 'GET', `/trajectoires/${t.id}`)).alerte; assert.strictEqual(al.motif, 'aucune_place');
  const alertes = []; await require('../src/trajectoires').detecter(pool, ids.ri, (a) => alertes.push(a), (genre, id, ressource, depuis) => ({ genre, ressource_id: id, ressource, depuis }));
  assert.ok(alertes.some((a) => a.type === 'trajectoire_retard' && a.ressource_id === t.id), 'Vigilance');
  ok(await agir('mah', t.id, { action: 'etape', etape: 'place_confirmee', destination_id: ids.chsld2 }));
  code(await agir('ri', t.id, { action: 'decliner_place', motif: 'capacite_insuffisante' }), 409, 'declin_impossible');
  ok(await agir('chsld2', t.id, { action: 'decliner_place', motif: 'capacite_insuffisante' }));
  let x = (await pool.query('SELECT etape, destination_id, statut FROM trajectoires WHERE id = $1', [t.id])).rows[0];
  assert.deepStrictEqual([x.etape, x.destination_id, x.statut], ['attente_place', null, 'en_cours'], 'jamais perdue : retour en attente');
  code(await appel('chsld2', 'GET', `/trajectoires/${t.id}`), 404);
  ok(await agir('mah', t.id, { action: 'etape', etape: 'place_confirmee', destination_id: ids.chsld2 }));
  // RTF → CHSLD : non admissible
  const d = ok(await appel('rtf', 'POST', '/trajectoires', { etablissement_id: ids.rtf, type: 'admission_permanente', resident_id: await resident(ids.rtf), destination_genre: 'chsld_public', mah_organisation_id: ids.mah, consentement: { par: 'usager' } }));
  await etapesMah(d.id, 'evaluation_realisee');
  code(await agir('rtf', d.id, { action: 'refuser', motif: 'non_admissible' }), 403, 'refus_non_autorise');
  ok(await agir('mah', d.id, { action: 'refuser', motif: 'non_admissible' }));
  code(await agir('mah', d.id, { action: 'etape', etape: 'orientation_autorisee' }), 409, 'trajectoire_close');
  // CHSLD → CHSLD : annulé par l'origine
  const g = ok(await appel('chsld', 'POST', '/trajectoires', { etablissement_id: ids.chsld, type: 'changement_milieu', resident_id: await resident(ids.chsld), destination_genre: 'chsld_conventionne', mah_organisation_id: ids.mah, consentement: { par: 'usager' } }));
  ok(await agir('chsld', g.id, { action: 'annuler', motif: 'consentement_retire' }));
  assert.strictEqual((await pool.query('SELECT statut FROM trajectoires WHERE id = $1', [g.id])).rows[0].statut, 'annulee');
  // RPA → RI (MAH) : orientation vers une RI
  const ri = ok(await appel('rpa', 'POST', '/trajectoires', { etablissement_id: ids.rpa, type: 'changement_milieu', resident_id: await resident(ids.rpa), destination_genre: 'ri', mah_organisation_id: ids.mah, consentement: { par: 'usager' } }));
  await etapesMah(ri.id, 'place_confirmee', ids.ri);
  assert.strictEqual((await pool.query('SELECT destination_id FROM trajectoires WHERE id = $1', [ri.id])).rows[0].destination_id, ids.ri);
});

test('4. Hébergement temporaire : place d’origine conservée ; hôpital → RPA (direct) et → CHSLD (MAH) ; vue unifiée', async () => {
  const r = await resident(ids.rpa); const litO = (await pool.query('SELECT lit_id FROM residents WHERE id = $1', [r])).rows[0].lit_id;
  code(await appel('rpa', 'POST', '/trajectoires', { etablissement_id: ids.rpa, type: 'hebergement_temporaire', resident_id: r, destination_genre: 'chsld_public', mah_organisation_id: ids.mah, consentement: { par: 'usager' } }), 400, 'fin_prevue_requise');
  const t = ok(await appel('rpa', 'POST', '/trajectoires', { etablissement_id: ids.rpa, type: 'hebergement_temporaire', fin_prevue_le: '2027-01-15', resident_id: r, destination_genre: 'chsld_public', mah_organisation_id: ids.mah, consentement: { par: 'usager' } }));
  await etapesMah(t.id, 'place_confirmee', ids.chsld);
  const lit = (await pool.query(`SELECT id FROM lits WHERE etablissement_id = $1 AND etat = 'libre' LIMIT 1`, [ids.chsld])).rows[0].id;
  ok(await agir('chsld', t.id, { action: 'etape', etape: 'preparation', lit_id: lit }));
  ok(await agir('rpa', t.id, { action: 'etape', etape: 'transport' }));
  const o = (await pool.query('SELECT r.statut, l.etat FROM residents r JOIN lits l ON l.id = r.lit_id WHERE r.id = $1', [r])).rows[0];
  assert.deepStrictEqual([o.statut, o.etat], ['absent', 'occupe'], 'place d’origine conservée');
  await terminerTaches(ids.chsld);
  ok(await agir('chsld', t.id, { action: 'etape', etape: 'reception' }));
  assert.notStrictEqual((await pool.query('SELECT statut FROM residents WHERE id = $1', [r])).rows[0].statut, 'transfere');
  assert.strictEqual((await pool.query('SELECT lit_id FROM residents WHERE id = $1', [r])).rows[0].lit_id, litO);
  // Hôpital → RPA (direct) : lit d'hôpital libéré au départ ; identité fictive saisie (démo)
  await pool.query(`INSERT INTO conventions_partage (etablissement_id, partenaire_etablissement_id, services, statut, debut) VALUES ($1, $2, '{transferts}', 'active', current_date)`, [ids.hop, ids.rpa2]);
  const lh = (await pool.query(`SELECT id, patient_ref FROM lits WHERE etablissement_id = $1 AND etat = 'occupe' AND patient_ref IS NOT NULL LIMIT 2`, [ids.hop])).rows;
  assert.ok(lh.length === 2, 'lits occupés à l’hôpital');
  const hTraj = ok(await appel('hop', 'POST', '/trajectoires', { etablissement_id: ids.hop, type: 'admission_permanente', lit_id: lh[0].id, destination_id: ids.rpa2, consentement: { par: 'representant' }, identite: { prenom: 'Rolande', nom: 'Fictive', date_naissance: '1938-04-12' } }));
  assert.strictEqual(hTraj.origine_genre, 'hopital'); assert.strictEqual(hTraj.reference, lh[0].patient_ref);
  ok(await agir('rpa2', hTraj.id, { action: 'etape', etape: 'place_confirmee' }));
  const l2 = (await pool.query(`SELECT id FROM lits WHERE etablissement_id = $1 AND etat = 'libre' LIMIT 1`, [ids.rpa2])).rows[0].id;
  ok(await agir('rpa2', hTraj.id, { action: 'etape', etape: 'preparation', lit_id: l2 }));
  ok(await agir('hop', hTraj.id, { action: 'etape', etape: 'transport' }));
  assert.strictEqual((await pool.query('SELECT etat FROM lits WHERE id = $1', [lh[0].id])).rows[0].etat, 'nettoyage');
  await terminerTaches(ids.rpa2);
  ok(await agir('rpa2', hTraj.id, { action: 'etape', etape: 'reception' }));
  const nr = (await pool.query('SELECT r.prenom, r.statut FROM trajectoires t JOIN residents r ON r.id = t.resident_destination_id WHERE t.id = $1', [hTraj.id])).rows[0];
  assert.deepStrictEqual([nr.prenom, nr.statut], ['Rolande', 'present']);
  // Hôpital → CHSLD public : MAH
  const hm = ok(await appel('hop', 'POST', '/trajectoires', { etablissement_id: ids.hop, type: 'admission_permanente', lit_id: lh[1].id, destination_genre: 'chsld_public', mah_organisation_id: ids.mah, consentement: { par: 'usager' } }));
  assert.strictEqual(hm.circuit, 'mah');
  code(await agir('hop', hm.id, { action: 'etape', etape: 'evaluation_requise' }), 403, 'etape_reservee_mah');
  // Vue unifiée : types de parcours
  const v = ok(await appel('rpa', 'GET', `/trajectoires/vue?etablissement_id=${ids.rpa}`));
  assert.ok(v.types.length === 7 && v.par_type.changement_milieu >= 1);
  const vh = ok(await appel('hop', 'GET', `/trajectoires/vue?etablissement_id=${ids.hop}`)); assert.ok(vh.par_type.admission_permanente >= 1);
});

test('5. Sécurité : isolation, rôles, module coupé par SH, MAH étranger, intervenant non MAH, écran intervenant', async () => {
  const t = ok(await appel('rpa', 'POST', '/trajectoires', { etablissement_id: ids.rpa, type: 'changement_milieu', resident_id: await resident(ids.rpa), destination_genre: 'ri', mah_organisation_id: ids.mah, consentement: { par: 'usager' } }));
  code(await appel('autre', 'GET', `/trajectoires/${t.id}`), 404);                 // établissement étranger : existence non révélée
  code(await appel('mah2', 'GET', `/trajectoires/${t.id}`), 404);                  // autre MAH
  code(await agir('mah2', t.id, { action: 'etape', etape: 'evaluation_requise' }), 404);
  code(await appel('clsc', 'GET', '/trajectoires/mah'), 403, 'profil_mah_requis');
  code(await appel('clsc', 'GET', `/trajectoires/${t.id}`), 404);
  code(await appel('mah', 'GET', '/continuite/residents?etablissement_id=' + ids.rpa), 403);  // l'intervenant MAH reste cantonné
  assert.ok(ok(await appel('mah', 'GET', '/trajectoires/mah')).trajectoires.some((x) => x.id === t.id));
  ok(await appel('rpa_inf', 'GET', `/trajectoires/${t.id}`));                       // équipe de soins : lecture
  code(await agir('rpa_inf', t.id, { action: 'annuler', motif: 'autre' }), 404);    // … sans action
  code(await appel('rpa_ent', 'GET', `/trajectoires?etablissement_id=${ids.rpa}`), 403);
  code(await appel('rpa', 'GET', `/trajectoires?etablissement_id=${ids.autre}`), 403);
  // Module coupé depuis SH : refus pour cet établissement
  await pool.query(`UPDATE etablissements SET modules = modules || '{"trajectoires": false}' WHERE id = $1`, [ids.autre]);
  code(await appel('autre', 'GET', `/trajectoires?etablissement_id=${ids.autre}`), 403, 'module_desactive');
  code(await appel('autre', 'POST', '/trajectoires', { etablissement_id: ids.autre, type: 'changement_milieu', resident_id: await resident(ids.autre), destination_genre: 'ri', mah_organisation_id: ids.mah, consentement: { par: 'usager' } }), 403, 'module_desactive');
  // Champ interne refusé, valeurs hors liste
  code(await agir('mah', t.id, { action: 'etape', etape: 'inexistante' }), 400, 'etape_inconnue');
  code(await agir('mah', t.id, { action: 'supprimer' }), 400, 'action_inconnue');
  code(await appel('mah', 'POST', `/trajectoires/${t.id}/action`, { action: 'etape', etape: 'evaluation_requise', version: 999 }), 409, 'version_perimee');
});

test('6. Intégration du logiciel MAH : connecteur de portée « mah », idempotence, refus hors portée, journal des échanges', async () => {
  const t = ok(await appel('rpa', 'POST', '/trajectoires', { etablissement_id: ids.rpa, type: 'admission_permanente', resident_id: await resident(ids.rpa), destination_genre: 'chsld_public', mah_organisation_id: ids.mah, consentement: { par: 'usager' } }));
  const cn = (await pool.query(`INSERT INTO connecteurs (nom, cle_hash, organisation_id, portees) VALUES ('Logiciel MAH simulé', $1, $2, '{mah}') RETURNING id`, [hacherCle('cle-mah-test-1234567890'), ids.mah])).rows[0].id;
  await pool.query(`INSERT INTO connecteurs (nom, cle_hash, organisation_id, portees) VALUES ('Autre MAH', $1, $2, '{mah}')`, [hacherCle('cle-mah2-test-1234567890'), ids.mah2]);
  await pool.query(`INSERT INTO connecteurs (nom, cle_hash, etablissement_id, portees) VALUES ('ADT', $1, $2, '{adt}')`, [hacherCle('cle-adt-test-1234567890'), ids.hop]);
  const env = (cle, b) => fetch(`${base}/api/connecteurs/mah/trajectoires`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-connecteur-key': cle }, body: JSON.stringify(b) }).then(async (r) => ({ status: r.status, body: await r.json() }));
  code(await env('mauvaise-cle', { numero: t.numero, etape: 'evaluation_requise', reference_externe: 'm-1' }), 401);
  code(await env('cle-adt-test-1234567890', { numero: t.numero, etape: 'evaluation_requise', reference_externe: 'm-1' }), 403, 'portee_mah_requise');
  code(await env('cle-mah2-test-1234567890', { numero: t.numero, etape: 'evaluation_requise', reference_externe: 'm-1' }), 404, 'trajectoire_introuvable');
  code(await env('cle-mah-test-1234567890', { numero: t.numero, etape: 'evaluation_requise' }), 400, 'reference_externe_requise');
  assert.strictEqual(ok(await env('cle-mah-test-1234567890', { numero: t.numero, etape: 'evaluation_requise', reference_externe: 'm-1' })).etape, 'evaluation_requise');
  assert.strictEqual(ok(await env('cle-mah-test-1234567890', { numero: t.numero, etape: 'evaluation_requise', reference_externe: 'm-1' })).doublon, true, 'message rejoué sans effet');
  code(await env('cle-mah-test-1234567890', { numero: t.numero, etape: 'preparation', reference_externe: 'm-2' }), 409, 'etape_hors_ordre');
  ok(await env('cle-mah-test-1234567890', { numero: t.numero, etape: 'evaluation_realisee', reference_externe: 'm-3' }));
  ok(await env('cle-mah-test-1234567890', { numero: t.numero, etape: 'orientation_autorisee', reference_externe: 'm-4' }));
  ok(await env('cle-mah-test-1234567890', { numero: t.numero, etape: 'place_confirmee', destination_id: ids.chsld, reference_externe: 'm-5' }));
  const h = ok(await appel('rpa', 'GET', `/trajectoires/${t.id}`)).historique;
  assert.ok(h.filter((x) => x.acteur === 'connecteur' && x.source === 'connect').length === 4);
  const msgs = (await pool.query('SELECT statut FROM messages_connecteur WHERE connecteur_id = $1', [cn])).rows.map((x) => x.statut);
  assert.ok(msgs.includes('applique') && msgs.includes('ignore') && msgs.includes('rejete'), 'journal des échanges');
});

test('7. Audit : connexion limitée par adresse IP (essai d’un mot de passe sur plusieurs comptes), appels internes non limités', async () => {
  const essai = (email, ip) => fetch(`${base}/api/connexion`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(ip ? { 'X-Forwarded-For': ip } : {}) }, body: JSON.stringify({ email, mot_de_passe: 'mauvais-mot-de-passe-1' }) }).then((r) => r.status);
  const statuts = [];
  for (let i = 0; i < 31; i += 1) statuts.push(await essai(`inconnu${i}@exemple.invalid`, '203.0.113.7'));
  assert.ok(statuts.slice(0, 30).every((s) => s === 401), 'chaque compte n’a qu’un échec : la limite par courriel ne joue pas');
  assert.strictEqual(statuts[30], 429, 'la 31e tentative depuis la même adresse est bloquée');
  assert.strictEqual(await essai('autre@exemple.invalid', '203.0.113.8'), 401, 'une autre adresse n’est pas bloquée');
  assert.strictEqual(await essai('interne@exemple.invalid', null), 401, 'appel interne (boucle locale) non limité par adresse');
  const ok2 = await fetch(`${base}/api/connexion`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.9' }, body: JSON.stringify({ email: 'rpa@demo.arrimo', mot_de_passe: MOT_DE_PASSE_DEMO }) });
  assert.strictEqual(ok2.status, 200);
});

test('8. Audit : console des intégrations SH — connecteurs, erreurs, doublons, journal technique ; aucun secret ni charge utile', async () => {
  const { consoleIntegrations } = require('../src/connexions');
  const r = await consoleIntegrations(pool);
  const mah = r.connexions.find((c) => c.nom === 'Logiciel MAH simulé');
  assert.ok(mah && mah.portees.includes('mah') && mah.messages_7j >= 1, JSON.stringify(mah));
  assert.ok(r.journal.some((j) => j.evenement === 'mah_trajectoire'));
  assert.ok(r.connexions.some((c) => c.etat === 'jamais_utilise'), 'connecteur ADT jamais utilisé signalé');
  const s = JSON.stringify(r);
  assert.ok(!/cle_hash|"secret"|cle-mah-test|"charge"/.test(s), `aucune clé, aucun secret, aucune charge utile : ${(s.match(/.{40}(cle_hash|"secret"|cle-mah-test|"charge").{40}/) || [])[0]}`);
  assert.ok(r.versions.fhir && r.versions.connect);
});
