'use strict';
/**
 * Cahier de stabilisation (29 nov. 2026) §6 préalertes automatiques et §8 dates/estimations. Données fictives seulement.
 */
const test = require('node:test');
const assert = require('node:assert');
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
const agir = (qui, id, corps) => appel(qui, 'POST', `/secours/transports/${id}/action`, corps);
/** Point à `km` kilomètres au nord d'un établissement. */
const pres = (e, km) => ({ latitude: e.latitude + km / 111.2, longitude: e.longitude });
const position = (p) => appel('para', 'POST', `/secours/unites/${ids.u1}/position`, p);
const pa = async (etab, demandeId) => (await pool.query('SELECT code, cible FROM prealertes_transport WHERE etablissement_id = $1 AND demande_id = $2 ORDER BY id', [etab, demandeId])).rows.map((r) => `${r.code}${r.cible ? `:${r.cible}` : ''}`);

test.before(async () => {
  require('./routeur-fictif.cjs').activer();
  pool = creerPool(process.env.TEST_DATABASE_URL); await viderBase(pool); await seed(pool, { silencieux: true });
  serveur = await demarrerServeur(creerApp(pool)); base = `http://127.0.0.1:${serveur.address().port}`;
  const e = (await pool.query("SELECT id, config_id, latitude, longitude FROM etablissements WHERE code = 'MB'")).rows[0]; ids.mb = e; ids.cfg = e.config_id;
  ids.sl = (await pool.query("SELECT id, latitude, longitude FROM etablissements WHERE code = 'SL'")).rows[0];
  await pool.query(`UPDATE etablissements SET modules = COALESCE(modules, '{}'::jsonb) || '{"transport_planifie": true, "liaison_secours": true}' WHERE id IN ($1, $2)`, [ids.mb.id, ids.sl.id]);
  const org = async (code, profils) => (await pool.query('INSERT INTO organisations_secours (code, nom, type, profils, config_id) VALUES ($1, $1, $2, $3, $4) RETURNING id',
    [code, profils.includes('ccs') ? 'ccs' : 'ambulancier', profils, ids.cfg])).rows[0].id;
  ids.amb = await org('AMB-PA', ['ambulance']); ids.ccs = await org('CCS-PA', ['ccs']);
  const unite = async (n) => (await pool.query('INSERT INTO unites_secours (organisation_id, numero) VALUES ($1, $2) RETURNING id', [ids.amb, n])).rows[0].id;
  ids.u1 = await unite('PA-01'); ids.u2 = await unite('PA-02');
  await compte('para.pa@demo.arrimo', 'paramedic', ids.amb); await compte('ccs.pa@demo.arrimo', 'repartiteur', ids.ccs);
  await connecter('para', 'para.pa@demo.arrimo'); await connecter('ccs', 'ccs.pa@demo.arrimo'); await connecter('tremblay', 'tremblay@demo.arrimo');
  // Personne de l'entretien de l'hôpital destinataire (préparation des chambres)
  const ent = (await pool.query("SELECT u.email FROM utilisateurs u JOIN utilisateur_etablissements ue ON ue.utilisateur_id = u.id WHERE u.role = 'entretien' AND ue.etablissement_id = $1 LIMIT 1", [ids.sl.id])).rows[0];
  if (ent) await connecter('entretienSL', ent.email);
  else {
    const u = (await pool.query("INSERT INTO utilisateurs (email, nom, mot_de_passe_hash, role) VALUES ('entretien.sl@demo.arrimo', 'Entretien SL', $1, 'entretien') RETURNING id", [hacher(MOT_DE_PASSE_DEMO)])).rows[0].id;
    await pool.query('INSERT INTO utilisateur_etablissements (utilisateur_id, etablissement_id) VALUES ($1, $2)', [u, ids.sl.id]);
    await connecter('entretienSL', 'entretien.sl@demo.arrimo');
  }
  const r = await appel('tremblay', 'POST', '/transports-planifies', { etablissement_id: ids.mb.id, organisation_id: ids.amb, motif_transport: 'transfert_stable',
    destination_id: ids.sl.id, plage_debut: dans(20), plage_fin: dans(80), type_vehicule: 'ambulance', reference: 'P-07001' });
  assert.strictEqual(r.statut, 200, JSON.stringify(r.corps)); ids.d = r.corps.id;
});
test.after(async () => { serveur?.close(); await pool?.end(); });

test('§6 affectation et acceptation : préalerte aux deux établissements, une seule fois, sans donnée clinique', async () => {
  assert.strictEqual((await agir('ccs', ids.d, { action: 'affecter_ccs', unite_id: ids.u1 })).statut, 200);
  assert.strictEqual((await agir('para', ids.d, { action: 'accepter' })).statut, 200);
  for (const e of [ids.mb.id, ids.sl.id]) assert.deepStrictEqual(await pa(e, ids.d), ['affectee', 'acceptee'], `établissement ${e}`);
  // Rejouer l'acceptation ne répète rien
  await agir('para', ids.d, { action: 'accepter' });
  assert.deepStrictEqual(await pa(ids.sl.id, ids.d), ['affectee', 'acceptee']);
});

test('§6 états reçue → consultée → prise en compte ; l’entretien les voit ; autre établissement refusé', async () => {
  const l = (await appel('entretienSL', 'GET', `/prealertes-transport?etablissement_id=${ids.sl.id}`));
  assert.strictEqual(l.statut, 200, JSON.stringify(l.corps));
  const p = l.corps.prealertes.find((x) => x.code === 'acceptee');
  assert.strictEqual(p.etat, 'recue'); assert.ok(p.recue_le);
  assert.ok(!('resident_ref' in p) && !JSON.stringify(l.corps).includes('P-07001'), 'aucune référence patient dans les préalertes');
  const c = await appel('entretienSL', 'POST', `/prealertes-transport/${p.id}/action`, { action: 'consulter' });
  assert.strictEqual(c.statut, 200);
  let x = (await appel('entretienSL', 'GET', `/prealertes-transport?etablissement_id=${ids.sl.id}`)).corps.prealertes.find((y) => y.id === p.id);
  assert.strictEqual(x.etat, 'consultee');
  assert.strictEqual((await appel('entretienSL', 'POST', `/prealertes-transport/${p.id}/action`, { action: 'prendre_en_compte' })).statut, 200);
  x = (await appel('entretienSL', 'GET', `/prealertes-transport?etablissement_id=${ids.sl.id}`)).corps.prealertes.find((y) => y.id === p.id);
  assert.strictEqual(x.etat, 'prise_en_compte'); assert.ok(x.prise_en_compte_par);
  assert.ok((await pool.query("SELECT 1 FROM demande_transport_evenements WHERE demande_id = $1 AND type = 'prealerte_prise_en_compte'", [ids.d])).rowCount, 'tracé dans l’historique');
  // Accès non autorisé : préalerte de SL prise en compte par un compte de MB
  const autre = (await pool.query('SELECT id FROM prealertes_transport WHERE etablissement_id = $1 LIMIT 1', [ids.sl.id])).rows[0].id;
  const pr = await appel('para', 'POST', `/prealertes-transport/${autre}/action`, { action: 'prendre_en_compte' });
  assert.ok([403, 404].includes(pr.statut), String(pr.statut));
});

test('§6 arrivée estimée : 10 min puis 5 min vers l’origine, sans répétition ; « estimation indisponible » avant toute position', async () => {
  assert.strictEqual((await agir('para', ids.d, { action: 'en_route' })).statut, 200);
  // Avant toute position : aucune estimation inventée
  let a = (await appel('tremblay', 'GET', `/prealertes-transport?etablissement_id=${ids.mb.id}`)).corps.approche.find((x) => x.id === ids.d);
  assert.deepStrictEqual([a.estimation_disponible, a.eta_min], [false, null]);
  assert.strictEqual((await position(pres(ids.mb, 25))).statut, 200);     // ≈ 30 min : aucun seuil
  assert.deepStrictEqual(await pa(ids.mb.id, ids.d), ['affectee', 'acceptee']);
  a = (await appel('tremblay', 'GET', `/prealertes-transport?etablissement_id=${ids.mb.id}`)).corps.approche.find((x) => x.id === ids.d);
  assert.ok(a.estimation_disponible && a.eta_min >= 25 && a.vers_nous, JSON.stringify(a));
  await position(pres(ids.mb, 7));    // ≈ 8 min
  await position(pres(ids.mb, 6.5));  // encore sous 10 min : pas de répétition
  await position(pres(ids.mb, 3));    // ≈ 4 min
  await position(pres(ids.mb, 2));
  for (const e of [ids.mb.id, ids.sl.id]) assert.deepStrictEqual(await pa(e, ids.d), ['affectee', 'acceptee', 'eta_10:origine', 'eta_5:origine'], `établissement ${e}`);
  const n = (await pool.query("SELECT message FROM notifications WHERE etablissement_id = $1 AND code = 'transport_pa_eta_5' ORDER BY id DESC LIMIT 1", [ids.mb.id])).rows[0];
  assert.match(n.message, /PA-01/);
});

test('§6 patient à bord : 10 min, retard si l’arrivée recule de 10 min ; arrivée', async () => {
  assert.strictEqual((await agir('para', ids.d, { action: 'pris_en_charge' })).statut, 200);
  await position(pres(ids.sl, 8));    // ≈ 10 min vers SL
  await position(pres(ids.sl, 20));   // l'arrivée recule (≈ 24 min) : retard
  await position(pres(ids.sl, 21));   // recul < 10 min supplémentaire : rien
  await position(pres(ids.sl, 2));    // ≈ 2 min
  const codes = await pa(ids.sl.id, ids.d);
  assert.deepStrictEqual(codes.slice(4), ['pris_en_charge:destination', 'eta_10:destination', 'retard:destination', 'eta_5:destination'], codes.join(','));
  assert.strictEqual((await agir('para', ids.d, { action: 'arrivee' })).statut, 200);
  assert.deepStrictEqual((await pa(ids.mb.id, ids.d)).slice(-1), ['arrivee:destination']);
});

test('§6 veille : trajet sans position récente → « estimation indisponible » une seule fois', async () => {
  const r = await appel('tremblay', 'POST', '/transports-planifies', { etablissement_id: ids.mb.id, organisation_id: ids.amb, motif_transport: 'transfert_stable',
    destination_id: ids.sl.id, plage_debut: dans(20), plage_fin: dans(80), type_vehicule: 'ambulance', reference: 'P-07002' });
  const d = r.corps.id;
  await agir('ccs', d, { action: 'affecter_ccs', unite_id: ids.u2 }); await agir('para', d, { action: 'accepter' }); await agir('para', d, { action: 'en_route' });
  await pool.query("UPDATE demandes_transport SET en_route_le = now() - interval '20 minutes', modifie_le = now() - interval '20 minutes' WHERE id = $1", [d]);
  const PT = require('../src/prealertes-transport');
  assert.ok(await PT.veiller(pool) >= 2); await PT.veiller(pool);
  assert.deepStrictEqual((await pa(ids.sl.id, d)).filter((x) => x.startsWith('eta_indisponible')), ['eta_indisponible:origine']);
});

test('§8 fuseau : sessions PostgreSQL et Node alignées sur le Québec ; « aujourd’hui » ne bascule pas à 19 h', async () => {
  const tz = (await pool.query('SHOW timezone')).rows[0].TimeZone;
  assert.strictEqual(tz, require('../src/db').FUSEAU);
  assert.strictEqual(process.env.TZ, require('../src/db').FUSEAU);
  const [j1, j2] = (await pool.query("SELECT current_date::text AS a, (now() AT TIME ZONE 'America/Toronto')::date::text AS b")).rows.map((r) => [r.a, r.b])[0];
  assert.strictEqual(j1, j2);
});

test('§8 transfert non accepté : aucune arrivée estimée inventée (plus de « 0 min »)', async () => {
  const type = (await pool.query('SELECT id FROM types_unite ORDER BY id LIMIT 1')).rows[0].id;
  await pool.query(`INSERT INTO transferts (numero, origine_id, destination_id, type_id, patient_ref, statut, date_demande)
    VALUES ('TR-T8', $1, $2, $3, 'P-07003', 'demande', now())`, [ids.mb.id, ids.sl.id, type]);
  const f = await appel('tremblay', 'GET', `/arrimo-flux?etablissement_id=${ids.mb.id}`);
  assert.strictEqual(f.statut, 200, JSON.stringify(f.corps));
  const l = f.corps.mouvements.find((x) => x.reference === 'TR-T8');
  assert.ok(l, 'transfert visible dans Arrimo Flux');
  assert.deepStrictEqual([l.prevue, l.eta], [null, null]);
});

test('§8 nettoyage : une ligne de journal antérieure à l’état courant ne gonfle pas la durée (29 935 min)', async () => {
  const l = (await pool.query("SELECT id FROM lits WHERE etablissement_id = $1 AND etat = 'libre' AND actif LIMIT 1", [ids.sl.id])).rows[0];
  await pool.query("INSERT INTO journal (etablissement_id, lit_id, action, ancien_etat, nouvel_etat, date) VALUES ($1, $2, 'Libéré', 'occupe', 'nettoyage', now() - interval '20 days')", [ids.sl.id, l.id]);
  await pool.query("UPDATE lits SET etat = 'nettoyage', etat_depuis = now() - interval '12 minutes', nettoyage_debut = NULL WHERE id = $1", [l.id]);
  const r = await appel('entretienSL', 'GET', `/entretien/cycle?etablissement_id=${ids.sl.id}`);
  assert.strictEqual(r.statut, 200, JSON.stringify(r.corps));
  const x = r.corps.en_cours.find((y) => y.genre === 'lit' && y.id === l.id);
  assert.ok(x && x.attente_min >= 11 && x.attente_min <= 13 && x.total_min <= 13, JSON.stringify(x));
});

test('§7 saisie unique : patient transféré Hôpital A → B, orientation CHSLD sans ressaisie ni doublon de fiche', async () => {
  const avant = process.env.ARRIMO_PATIENTS_FICTIFS; process.env.ARRIMO_PATIENTS_FICTIFS = '1';
  try {
    await connecter('bouchard', 'bouchard@demo.arrimo');
    const TE = require('../src/types-etablissement');
    const cfgH = (await pool.query('SELECT config_id FROM etablissements WHERE id = $1', [ids.sl.id])).rows[0].config_id;
    const cfg = await TE.configChsld(pool, cfgH);
    const ty = (await pool.query('SELECT id FROM types_unite WHERE config_id = $1 ORDER BY ordre LIMIT 1', [cfg])).rows[0].id;
    const ch = (await pool.query(`INSERT INTO etablissements (code, nom, ville, latitude, longitude, config_id, profil_config_id, type_etablissement, actif, module_actif)
      VALUES ('S7-CH', 'CHSLD fictif §7', 'Montréal', 45.51, -73.58, $1, $2, 'chsld', true, true) RETURNING id`, [cfg, cfgH])).rows[0].id;
    const un = (await pool.query('INSERT INTO unites (etablissement_id, type_id, nom) VALUES ($1, $2, $3) RETURNING id', [ch, ty, 'Hébergement'])).rows[0].id;
    const chb = (await pool.query("INSERT INTO chambres (unite_id, numero) VALUES ($1, '1') RETURNING id", [un])).rows[0].id;
    await pool.query("INSERT INTO lits (chambre_id, unite_id, type_id, etablissement_id, code, etat) VALUES ($1, $2, $3, $4, 'S7-1', 'libre')", [chb, un, ty, ch]);
    await pool.query("INSERT INTO ressource_profils (etablissement_id, circuit, statut_ressource) VALUES ($1, 'mecanisme_acces', 'public')", [ch]);
    // Fiche créée à l'hôpital A (MB) ; transfert reçu à l'hôpital B (SL), lit occupé par la même référence
    await pool.query("INSERT INTO patients (etablissement_id, reference, prenom, nom, date_naissance) VALUES ($1, 'P-77001', 'Fictif', 'Transféré', '1940-02-03')", [ids.mb.id]);
    const type = (await pool.query('SELECT id FROM types_unite ORDER BY id LIMIT 1')).rows[0].id;
    await pool.query(`INSERT INTO transferts (numero, origine_id, destination_id, type_id, patient_ref, statut, date_demande, date_reception)
      VALUES ('TR-S7', $1, $2, $3, 'P-77001', 'recu', now() - interval '3 days', now() - interval '3 days')`, [ids.mb.id, ids.sl.id, type]);
    const l = (await pool.query("SELECT id FROM lits WHERE etablissement_id = $1 AND etat = 'occupe' AND nsa_depuis IS NULL ORDER BY id LIMIT 1", [ids.sl.id])).rows[0];
    await pool.query("UPDATE lits SET patient_ref = 'P-77001' WHERE id = $1", [l.id]);
    assert.strictEqual((await appel('bouchard', 'POST', `/lits/${l.id}/nsa`, { orientation: 'chsld' })).statut, 200);
    const idt = await appel('bouchard', 'GET', `/nsa/lits/${l.id}/identite`);
    assert.deepStrictEqual([idt.statut, idt.corps.connue, idt.corps.source, idt.corps.nom], [200, true, 'transfert', 'Transféré'], JSON.stringify(idt.corps));
    const docs = (await appel('bouchard', 'GET', `/nsa/chsld?etablissement_id=${ids.sl.id}`)).corps.find((x) => x.id === ch).documents;
    const r = await appel('bouchard', 'POST', `/nsa/lits/${l.id}/orienter-chsld`, { chsld_id: ch, documents: docs });   // aucun champ d'identité
    assert.strictEqual(r.statut, 200, JSON.stringify(r.corps));
    const dh = (await pool.query('SELECT prenom, nom, date_naissance::text AS dn FROM demandes_hebergement WHERE id = $1', [r.corps.id])).rows[0];
    assert.deepStrictEqual(dh, { prenom: 'Fictif', nom: 'Transféré', dn: '1940-02-03' });
    assert.strictEqual((await pool.query("SELECT count(*)::int AS n FROM patients WHERE reference = 'P-77001'")).rows[0].n, 1, 'aucun doublon');
    // Le transporteur ne voit jamais cette identité
    assert.strictEqual((await appel('para', 'GET', '/secours/transports')).corps.some((x) => JSON.stringify(x).includes('Transféré')), false);
  } finally { if (avant === undefined) delete process.env.ARRIMO_PATIENTS_FICTIFS; else process.env.ARRIMO_PATIENTS_FICTIFS = avant; }
});

test('Enchaînement « à la suite » : trop tôt refusé, une seule mission en attente, départ seulement après la fin de la précédente', async () => {
  const u3 = (await pool.query("INSERT INTO unites_secours (organisation_id, numero) VALUES ($1, 'PA-03') RETURNING id", [ids.amb])).rows[0].id;
  const creer = async (debut, fin, ref) => {
    const r = await appel('tremblay', 'POST', '/transports-planifies', { etablissement_id: ids.mb.id, organisation_id: ids.amb, motif_transport: 'transfert_stable',
      destination_id: ids.sl.id, plage_debut: dans(debut), plage_fin: dans(fin), type_vehicule: 'ambulance', reference: ref });
    assert.strictEqual(r.statut, 200, JSON.stringify(r.corps)); return r.corps;
  };
  const d1 = await creer(10, 80, 'P-08001');
  assert.strictEqual((await agir('ccs', d1.id, { action: 'affecter_ccs', unite_id: u3 })).statut, 200);
  assert.strictEqual((await agir('para', d1.id, { action: 'accepter' })).statut, 200);
  assert.strictEqual((await agir('para', d1.id, { action: 'en_route' })).statut, 200);
  const d2 = await creer(40, 100, 'P-08002');
  assert.strictEqual((await agir('ccs', d2.id, { action: 'affecter_ccs', unite_id: u3, a_la_suite: true })).corps.code, 'enchainement_trop_tot');
  const d3 = await creer(100, 160, 'P-08003');
  // Sans « à la suite » : la règle anti-double-affectation est intacte
  assert.strictEqual((await agir('ccs', d3.id, { action: 'affecter_ccs', unite_id: u3 })).corps.code, 'vehicule_deja_engage');
  const reco = (await appel('ccs', 'GET', `/secours/transports/${d3.id}/recommandations`)).corps.unites.find((x) => x.unite_id === u3);
  assert.deepStrictEqual([reco.eligible, reco.a_la_suite_de], [false, d1.numero]);
  const ok = await agir('ccs', d3.id, { action: 'affecter_ccs', unite_id: u3, a_la_suite: true });
  assert.strictEqual(ok.statut, 200, JSON.stringify(ok.corps));
  assert.strictEqual((await pool.query('SELECT suite_de FROM demandes_transport WHERE id = $1', [d3.id])).rows[0].suite_de, d1.id);
  const d4 = await creer(200, 260, 'P-08004');
  assert.strictEqual((await agir('ccs', d4.id, { action: 'affecter_ccs', unite_id: u3, a_la_suite: true })).corps.code, 'enchainement_impossible');
  // L'équipage voit et accepte la prochaine mission ; elle ne gêne pas la mission en cours ; départ refusé tant que d1 n'est pas terminée
  assert.strictEqual((await appel('para', 'GET', '/secours/transports')).corps.find((x) => x.id === d3.id).suite_de_numero, d1.numero);
  assert.strictEqual((await agir('para', d3.id, { action: 'accepter' })).statut, 200);
  const dep = await agir('para', d3.id, { action: 'en_route' });
  assert.deepStrictEqual([dep.statut, dep.corps.code], [409, 'mission_precedente_en_cours']);
  for (const a of ['pris_en_charge', 'arrivee', 'remis', 'terminer']) assert.strictEqual((await agir('para', d1.id, { action: a })).statut, 200, a);
  assert.strictEqual((await agir('para', d3.id, { action: 'en_route' })).statut, 200);
});
