'use strict';
/**
 * Arrimo Préhospitalier, phase 1 : préalertes (module hospitalier Liaison Secours).
 * Base PostgreSQL de test (TEST_DATABASE_URL), données fictives seulement : aucune identité, aucun motif libre.
 */
const test = require('node:test');
const assert = require('node:assert');
const { demarrerServeur } = require('./serveur-test.cjs');
const { creerPool } = require('../src/db');
const { creerApp } = require('../src/app');
const { viderBase } = require('../db/vider');
const { seed, MOT_DE_PASSE_DEMO } = require('../db/seed');
const { hacher } = require('../src/auth');
const routage = require('../src/routage');
// Routeur fictif (aucun appel réseau) : distances à vol d'oiseau
function routeurFictif(url) {
  const km = (a, b) => Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) * 111000);
  const mat = String(url).match(/\/table\/v1\/[^/]+\/([^?]+)/);
  const route = String(url).match(/\/route\/v1\/[^/]+\/([^?]+)/);
  if (route) {
    const p = route[1].split(';').map((x) => x.split(',').map(Number)); const m = km(p[0], p[1]);
    return { ok: true, json: async () => ({ code: 'Ok', data_version: 'fixture', routes: [{ distance: m, duration: Math.max(60, m / 1000 * 60), geometry: { type: 'LineString', coordinates: p } }] }) };
  }
  if (!mat) return { ok: false, json: async () => ({}) };
  const p = mat[1].split(';').map((x) => x.split(',').map(Number));
  return { ok: true, json: async () => ({ code: 'Ok', data_version: 'fixture', distances: [p.slice(1).map((x) => km(p[0], x))], durations: [p.slice(1).map((x) => Math.max(60, km(p[0], x) / 1000 * 60))] }) };
}

let pool; let serveur; let base;
const tokens = {};
const ids = {};

async function appel(qui, methode, chemin, corps, entetes = {}) {
  const r = await fetch(`${base}/api${chemin}`, {
    method: methode,
    headers: { 'Content-Type': 'application/json', ...(qui ? { Authorization: `Bearer ${tokens[qui]}` } : {}), ...entetes },
    body: corps ? JSON.stringify(corps) : undefined,
  });
  return { statut: r.status, corps: await r.json().catch(() => null) };
}
const etab = async (code) => (await pool.query('SELECT id FROM etablissements WHERE code = $1', [code])).rows[0].id;
async function compte(email, nom, role, orgId) {
  const u = (await pool.query('INSERT INTO utilisateurs (email, nom, mot_de_passe_hash, role) VALUES ($1, $2, $3, $4) RETURNING id', [email, nom, hacher(MOT_DE_PASSE_DEMO), role])).rows[0].id;
  if (orgId) await pool.query('INSERT INTO utilisateur_organisations VALUES ($1, $2)', [u, orgId]);
  return u;
}
async function connecter(q, email) {
  const r = await appel(null, 'POST', '/connexion', { email, mot_de_passe: MOT_DE_PASSE_DEMO });
  assert.strictEqual(r.statut, 200, `connexion ${q}`);
  tokens[q] = r.corps.token;
}
const action = (qui, pa, corps) => appel(qui, 'POST', `/secours/prealertes/${pa.id}/action`, corps);

test.before(async () => {
  process.env.ARRIMO_ROUTEUR_URL = 'http://routeur-fictif.test';
  routage.definirFetchTest(async (url) => routeurFictif(url));
  pool = creerPool(process.env.TEST_DATABASE_URL);
  await viderBase(pool);
  await seed(pool, { silencieux: true });
  serveur = await demarrerServeur(creerApp(pool));
  base = `http://127.0.0.1:${serveur.address().port}`;
  const cfg = (await pool.query('SELECT config_id FROM etablissements WHERE code = $1', ['MB'])).rows[0].config_id;
  ids.mb = await etab('MB'); ids.sl = await etab('SL'); ids.lm = await etab('LM');
  // Liaison Secours activée à Mont-Bellevue et au CHU Saint-Laurent seulement
  await pool.query(`UPDATE etablissements SET modules = COALESCE(modules, '{}'::jsonb) || '{"liaison_secours": true, "transport_ambulancier": true}' WHERE code IN ('MB', 'SL')`);
  const PROFILS = { ambulancier: ['ambulance'], ccs: ['ccs'], urgences_sante: ['ccs', 'ambulance'] };
  const org = async (code, nom, type) => (await pool.query('INSERT INTO organisations_secours (code, nom, type, profils, config_id) VALUES ($1, $2, $3, $4, $5) RETURNING id', [code, nom, type, PROFILS[type], cfg])).rows[0].id;
  ids.cfg = cfg;
  ids.ambA = await org('AMB-A', 'Ambulances fictives A', 'ambulancier');
  ids.ambB = await org('AMB-B', 'Ambulances fictives B', 'ambulancier');
  ids.ccs = await org('CCS-EST', 'CCS fictif de l’Estrie', 'ccs');
  const unite = async (orgId, numero, plaque) => (await pool.query('INSERT INTO unites_secours (organisation_id, numero, plaque) VALUES ($1, $2, $3) RETURNING id', [orgId, numero, plaque])).rows[0].id;
  ids.u1 = await unite(ids.ambA, '12-34', 'FICT 001'); ids.u2 = await unite(ids.ambA, '12-35', 'FICT 002'); ids.u3 = await unite(ids.ambB, '20-01', 'FICT 003');
  ids.para = await compte('para.a@demo.arrimo', 'Paramédic A1', 'paramedic', ids.ambA);
  ids.para2 = await compte('para2.a@demo.arrimo', 'Paramédic A2', 'paramedic', ids.ambA);
  await compte('para.b@demo.arrimo', 'Paramédic B1', 'paramedic', ids.ambB);
  await compte('ccs@demo.arrimo', 'Répartition fictive', 'repartiteur', ids.ccs);
  await connecter('para', 'para.a@demo.arrimo'); await connecter('paraB', 'para.b@demo.arrimo'); await connecter('ccs', 'ccs@demo.arrimo');
  await connecter('tremblay', 'tremblay@demo.arrimo'); await connecter('bouchard', 'bouchard@demo.arrimo'); await connecter('gagnon', 'gagnon@demo.arrimo');
});
test.after(async () => { serveur?.close(); await pool?.end(); routage.definirFetchTest(null); });

test('préalerte : création, confirmation technique, consultation, prise en compte, préparation, bon véhicule, remise, historique immuable', async () => {
  // Un paramédic n'accède à aucun écran hospitalier
  for (const chemin of ['/lits?etablissement_id=' + ids.mb, '/reseau?depuis=' + ids.mb, '/patients/recherche?q=a', '/chsld/residents?etablissement_id=' + ids.mb]) {
    const r = await appel('para', 'GET', chemin);
    assert.strictEqual(r.statut, 403, chemin); assert.strictEqual(r.corps.code, 'role_secours');
  }
  const moi = await appel('para', 'GET', '/moi');
  assert.deepStrictEqual(moi.corps.organisations.map((o) => o.code), ['AMB-A']); assert.deepStrictEqual(moi.corps.etablissements, []);
  // Hôpital sans Liaison Secours : la préalerte ne peut pas lui être transmise
  const refus = await appel('para', 'POST', '/secours/prealertes', { unite_id: ids.u1, destination_id: ids.lm, priorite: 'urgente', categorie: 'cardiaque', delai_min: 12 });
  assert.strictEqual(refus.statut, 409); assert.strictEqual(refus.corps.code, 'liaison_secours_inactive');
  // Aucun texte libre : catégorie et priorité en listes fermées
  assert.strictEqual((await appel('para', 'POST', '/secours/prealertes', { unite_id: ids.u1, destination_id: ids.mb, priorite: 'urgente', categorie: 'douleur thoracique' })).corps.code, 'prealerte_invalide');
  // Unité d'une autre organisation : refusée
  assert.strictEqual((await appel('para', 'POST', '/secours/prealertes', { unite_id: ids.u3, destination_id: ids.mb, priorite: 'urgente', categorie: 'cardiaque' })).statut, 404);

  const c = await appel('para', 'POST', '/secours/prealertes', { unite_id: ids.u1, destination_id: ids.mb, priorite: 'urgente', categorie: 'cardiaque', delai_min: 12, equipage: [ids.para, ids.para2], cle: 'poste-0001-abc' });
  assert.strictEqual(c.statut, 200, JSON.stringify(c.corps));
  const pa = c.corps;
  assert.match(pa.numero, /^PA-\d{6}$/); assert.strictEqual(pa.statut, 'envoyee'); assert.ok(pa.heure_prevue);
  // Notification à l'hôpital, jamais d'identité
  const notif = (await pool.query(`SELECT message FROM notifications WHERE etablissement_id = $1 AND code = 'secours_prealerte' ORDER BY id DESC LIMIT 1`, [ids.mb])).rows[0];
  assert.match(notif.message, new RegExp(`${pa.numero}.*12-34`));
  // Une seule préalerte ouverte par unité
  const doublon = await appel('para', 'POST', '/secours/prealertes', { unite_id: ids.u1, destination_id: ids.sl, priorite: 'urgente', categorie: 'cardiaque' });
  assert.strictEqual(doublon.statut, 409); assert.strictEqual(doublon.corps.code, 'prealerte_deja_ouverte');

  // Côté ambulance : rien n'est encore reçu par l'hôpital
  assert.strictEqual((await appel('para', 'GET', '/secours/prealertes')).corps.prealertes[0].recue_le, null);
  // L'écran de l'hôpital la reçoit : confirmation technique (pas une prise en compte humaine)
  const l = await appel('tremblay', 'GET', `/secours/prealertes?etablissement_id=${ids.mb}`);
  assert.strictEqual(l.statut, 200, JSON.stringify(l.corps));
  const vue = l.corps.prealertes.find((x) => x.id === pa.id);
  assert.strictEqual(vue.statut, 'recue'); assert.ok(vue.recue_le); assert.strictEqual(vue.prise_en_compte_le, null);
  assert.deepStrictEqual([vue.organisation, vue.unite, vue.plaque, vue.priorite, vue.categorie], ['Ambulances fictives A', '12-34', 'FICT 001', 'urgente', 'cardiaque']);
  assert.deepStrictEqual(vue.equipage_noms, ['Paramédic A1', 'Paramédic A2']);
  // Position en direct : la dernière position de l'unité apparaît sur la préalerte ouverte
  assert.strictEqual((await appel('para', 'POST', `/secours/unites/${ids.u1}/position`, { latitude: 45.41, longitude: -71.95, precision_m: 15 })).statut, 200);
  assert.strictEqual((await appel('para', 'POST', `/secours/unites/${ids.u3}/position`, { latitude: 45.41, longitude: -71.95 })).statut, 404);
  const pos = (await appel('tremblay', 'GET', `/secours/prealertes?etablissement_id=${ids.mb}`)).corps.prealertes.find((x) => x.id === pa.id).position;
  assert.deepStrictEqual([pos.latitude, pos.longitude, pos.precision_m], [45.41, -71.95, 15]);
  // Fiche ouverte : « consultée » ; la prise en compte reste une action explicite
  const f = await appel('tremblay', 'GET', `/secours/prealertes/${pa.id}?etablissement_id=${ids.mb}`);
  assert.strictEqual(f.corps.statut, 'consultee'); assert.ok(f.corps.actions.includes('prendre_en_compte'));
  let v = f.corps.version;
  let r = await action('tremblay', pa, { etablissement_id: ids.mb, action: 'prendre_en_compte', version: v });
  assert.strictEqual(r.statut, 200, JSON.stringify(r.corps)); assert.strictEqual(r.corps.statut, 'prise_en_compte');
  // Version périmée : refusée (deux personnes ne peuvent pas avancer la même étape en même temps)
  assert.strictEqual((await action('tremblay', pa, { etablissement_id: ids.mb, action: 'preparation', version: v })).corps.code, 'version_perimee');
  v = r.corps.version;
  r = await action('tremblay', pa, { etablissement_id: ids.mb, action: 'preparation', version: v }); assert.strictEqual(r.corps.statut, 'preparation');
  // L'ambulance voit l'accusé et met à jour son heure d'arrivée et la priorité
  const amb = (await appel('para', 'GET', '/secours/prealertes')).corps.prealertes.find((x) => x.id === pa.id);
  assert.ok(amb.prise_en_compte_le); assert.ok(amb.recue_le);
  r = await action('para', pa, { action: 'mettre_a_jour', delai_min: 5, priorite: 'immediate', version: amb.version });
  assert.strictEqual(r.statut, 200, JSON.stringify(r.corps)); assert.strictEqual(r.corps.priorite, 'immediate');
  r = await action('para', pa, { action: 'signaler_arrivee' }); assert.ok(r.corps.arrivee_signalee_le);
  assert.strictEqual(r.corps.statut, 'preparation', 'l’arrivée signalée ne change pas le statut : l’hôpital confirme le véhicule');
  // Un autre véhicule se présente : enregistré, la préalerte reste ouverte
  r = await action('tremblay', pa, { etablissement_id: ids.mb, action: 'confirmer_vehicule', unite_numero: '20-01' });
  assert.strictEqual(r.statut, 200); assert.strictEqual(r.corps.correspond, false); assert.strictEqual(r.corps.unite_attendue, '12-34');
  assert.strictEqual((await pool.query('SELECT statut FROM prealertes WHERE id = $1', [pa.id])).rows[0].statut, 'preparation');
  // La remise exige l'arrivée confirmée du bon véhicule
  assert.strictEqual((await action('tremblay', pa, { etablissement_id: ids.mb, action: 'confirmer_remise' })).corps.code, 'prealerte_statut_incompatible');
  r = await action('tremblay', pa, { etablissement_id: ids.mb, action: 'confirmer_vehicule', unite_numero: '12-34' });
  assert.strictEqual(r.corps.correspond, true); assert.strictEqual(r.corps.statut, 'arrivee');
  r = await action('tremblay', pa, { etablissement_id: ids.mb, action: 'confirmer_remise' });
  assert.strictEqual(r.corps.statut, 'cloturee'); assert.ok(r.corps.remise_le);
  assert.strictEqual((await action('para', pa, { action: 'annuler' })).corps.code, 'prealerte_close');
  // Historique complet, horodaté et immuable ; aucune identité dans le journal de l'hôpital
  const h = await appel('tremblay', 'GET', `/secours/prealertes/${pa.id}?etablissement_id=${ids.mb}`);
  assert.deepStrictEqual(h.corps.evenements.map((e) => e.type), ['envoyee', 'service_propose', 'recue', 'consultee', 'prendre_en_compte', 'preparation', 'mettre_a_jour', 'signaler_arrivee',
    'vehicule_different', 'confirmer_vehicule', 'confirmer_remise']);
  await assert.rejects(pool.query('UPDATE prealerte_evenements SET type = $1', ['x']));
  await assert.rejects(pool.query('DELETE FROM prealerte_evenements'));
  // L'unité est de nouveau libre pour une nouvelle préalerte
  assert.strictEqual((await appel('para', 'POST', '/secours/prealertes', { unite_id: ids.u1, destination_id: ids.sl, priorite: 'non_urgente', categorie: 'autre' })).statut, 200);
});

test('préalerte : renvoi après coupure sans doublon, changement de destination conservé, isolation entre organisations et hôpitaux', async () => {
  const corps = { unite_id: ids.u2, destination_id: ids.mb, priorite: 'immediate', categorie: 'traumatologie', delai_min: 20, cle: 'poste-0002-reseau' };
  const [a, b] = await Promise.all([appel('para', 'POST', '/secours/prealertes', corps), appel('para', 'POST', '/secours/prealertes', corps)]);
  assert.deepStrictEqual([a.statut, b.statut], [200, 200]);
  assert.strictEqual(a.corps.id, b.corps.id, 'même préalerte après un renvoi');
  assert.strictEqual((await pool.query("SELECT count(*)::int AS n FROM prealertes WHERE cle_idempotence = 'poste-0002-reseau'")).rows[0].n, 1);
  const pa = a.corps;
  // Isolation : une autre entreprise, un autre hôpital et un rôle hospitalier sans accès ne voient rien
  assert.ok(!(await appel('paraB', 'GET', '/secours/prealertes')).corps.prealertes.some((x) => x.id === pa.id));
  assert.strictEqual((await appel('paraB', 'GET', `/secours/prealertes/${pa.id}`)).statut, 404);
  assert.strictEqual((await action('paraB', pa, { action: 'annuler' })).statut, 404);
  assert.ok(!(await appel('bouchard', 'GET', `/secours/prealertes?etablissement_id=${ids.sl}`)).corps.prealertes.some((x) => x.id === pa.id));
  assert.strictEqual((await appel('bouchard', 'GET', `/secours/prealertes/${pa.id}?etablissement_id=${ids.sl}`)).statut, 404);
  assert.strictEqual((await appel('bouchard', 'GET', `/secours/prealertes?etablissement_id=${ids.mb}`)).corps.code, 'etab_interdit');
  assert.strictEqual((await appel('gagnon', 'GET', `/secours/prealertes?etablissement_id=${ids.lm}`)).corps.code, 'module_desactive');
  // Le CCS de la région consulte, sans agir
  const ccs = await appel('ccs', 'GET', '/secours/prealertes');
  assert.ok(ccs.corps.prealertes.some((x) => x.id === pa.id && x.actions.length === 0));
  assert.strictEqual((await action('ccs', pa, { action: 'annuler' })).statut, 403);
  assert.strictEqual((await appel('ccs', 'GET', `/lits?etablissement_id=${ids.mb}`)).corps.code, 'role_secours');
  // Changement de destination décidé par les professionnels : l'ancienne est conservée et l'ancien hôpital informé
  const r = await action('para', pa, { action: 'changer_destination', destination_id: ids.sl });
  assert.strictEqual(r.statut, 200, JSON.stringify(r.corps));
  assert.strictEqual(r.corps.remplace, pa.numero); assert.strictEqual(r.corps.destination_id, ids.sl);
  const ancienne = (await pool.query('SELECT statut FROM prealertes WHERE id = $1', [pa.id])).rows[0];
  assert.strictEqual(ancienne.statut, 'remplacee');
  assert.ok((await pool.query(`SELECT 1 FROM notifications WHERE etablissement_id = $1 AND code = 'secours_destination_modifiee'`, [ids.mb])).rowCount);
  const mb = (await appel('tremblay', 'GET', `/secours/prealertes?etablissement_id=${ids.mb}`)).corps.prealertes.find((x) => x.id === pa.id);
  assert.strictEqual(mb.statut, 'remplacee'); assert.deepStrictEqual(mb.actions, []); assert.strictEqual(mb.position, null);
  assert.ok((await appel('bouchard', 'GET', `/secours/prealertes?etablissement_id=${ids.sl}`)).corps.prealertes.some((x) => x.id === r.corps.id));
  // Positions : conservées 24 h au plus
  await pool.query(`INSERT INTO positions_unites (unite_id, latitude, longitude, enregistree_le) VALUES ($1, 45, -72, now() - interval '25 hours')`, [ids.u2]);
  assert.ok((await require('../src/prealertes').purgerPositions(pool)) >= 1);
  assert.strictEqual((await pool.query(`SELECT count(*)::int AS n FROM positions_unites WHERE enregistree_le < now() - interval '24 hours'`)).rows[0].n, 0);
});

test('OG : ambulances annoncées et préalertes à prendre en compte, d’après les étapes enregistrées ; aucune décision de destination', async () => {
  // Le test précédent laisse une préalerte ouverte de l'unité 12-35 vers le CHU Saint-Laurent (après changement de destination)
  const num = (await pool.query("SELECT numero FROM prealertes WHERE unite_id = $1 AND destination_id = $2 AND statut NOT IN ('cloturee', 'annulee', 'remplacee')", [ids.u2, ids.sl])).rows[0].numero;
  const og = async (question) => (await appel('bouchard', 'POST', '/assistant', { etablissement_id: ids.sl, question })).corps;
  let r = await og('Quelles ambulances sont en approche ?');
  assert.deepStrictEqual(r.intentions, ['liaison_secours']);
  assert.match(r.reponse, new RegExp(`${num} · 12-35 \\(Ambulances fictives A\\)`));
  r = await og(`Où en est la préalerte ${num} ?`);
  assert.match(r.reponse, new RegExp(num));
  r = await og('Quelles préalertes sont en attente de prise en compte ?');
  assert.match(r.reponse, /à prendre en compte/);
  r = await og('Quel hôpital choisir pour envoyer cette ambulance ?');
  assert.match(r.reponse, /Je ne décide ni de la destination/);
  // Hôpital sans Liaison Secours : la question est laissée aux autres réponses d'OG, sans préalerte
  r = await appel('gagnon', 'POST', '/assistant', { etablissement_id: ids.lm, question: 'Quelles ambulances sont en approche ?' });
  assert.strictEqual(r.statut, 200); assert.ok(!(r.corps.intentions || []).includes('liaison_secours'));
});

test('écran Secours : page dédiée, géolocalisation permise là seulement, urgences de la région, OG ambulance et CCS sans décision', async () => {
  const page = await fetch(`${base}/secours`);
  assert.strictEqual(page.status, 200); assert.match(await page.text(), /secours\.js/);
  assert.match(page.headers.get('permissions-policy'), /geolocation=\(self\)/);
  // Carte opérationnelle (29 nov. 2026) : l'accueil peut demander la position pour centrer la carte ; ailleurs, toujours refusée
  assert.match((await fetch(`${base}/`)).headers.get('permissions-policy'), /geolocation=\(self\)/);
  assert.match((await fetch(`${base}/direction`)).headers.get('permissions-policy'), /geolocation=\(\)/);
  // Urgences de la région : seulement les hôpitaux qui reçoivent les préalertes, triés par distance à vol d'oiseau
  const d = await appel('para', 'GET', '/secours/destinations?latitude=45.40&longitude=-71.89');
  assert.strictEqual(d.statut, 200, JSON.stringify(d.corps));
  assert.deepStrictEqual(d.corps.map((h) => h.id), [ids.mb, ids.sl]);
  assert.strictEqual(d.corps[0].distance_km, 0);
  assert.ok(d.corps.every((h) => !('modules' in h) && !('config_id' in h)));
  assert.strictEqual((await appel('tremblay', 'GET', '/secours/destinations')).corps.code, 'organisation_interdite');
  // OG de l'ambulance : préalertes de son organisation seulement, réception, informations manquantes, urgences
  const og = async (qui, question) => (await appel(qui, 'POST', '/secours/og', { question })).corps;
  let r = await og('para', 'Préalertes en cours');
  assert.match(r.reponse, /12-35/); assert.deepStrictEqual(r.intentions, ['suivi']);
  r = await og('para', 'L’hôpital a-t-il confirmé la réception ?');
  assert.deepStrictEqual(r.intentions, ['reception']);
  r = await og('para', 'Que manque-t-il à ma préalerte ?');
  assert.match(r.reponse, /position de l’unité/);
  await pool.query("INSERT INTO civieres (etablissement_id, code) VALUES ($1, 'PA-T1'), ($1, 'PA-T2')", [ids.mb]);
  r = await og('para', 'État des urgences de la région');
  assert.match(r.reponse, /Hôpital Mont-Bellevue — urgence fluide, 2 civières libres/); assert.match(r.reponse, /CHU Saint-Laurent — aucune donnée d’urgence/); assert.match(r.reponse, /pas un choix de destination/);
  r = await og('para', 'Où l’amener, quel hôpital choisir ?');
  assert.deepStrictEqual(r.intentions, ['refus_decision']);
  // Une autre entreprise ne voit pas ces préalertes, même par OG
  r = await og('paraB', 'Préalertes en cours');
  assert.doesNotMatch(r.reponse, /12-35/);
  // CCS : lecture régionale par OG
  r = await og('ccs', 'Quelles ambulances sont en route ?');
  assert.match(r.reponse, /12-35/);
  // Le personnel hospitalier passe par OG de l'hôpital, pas par celui des secours
  assert.strictEqual((await appel('tremblay', 'POST', '/secours/og', { question: 'ambulances' })).statut, 403);
});

test('préparation : OG propose le service selon les règles de l’hôpital, l’équipe confirme, modifie ou refuse ; synthèse, états, notification prioritaire', async () => {
  // Règles de l'hôpital (administration) : catégories → services ; un service par défaut
  const sv = async (code, nom, attributs) => (await pool.query('INSERT INTO services (etablissement_id, code, nom, attributs) VALUES ($1, $2, $3, $4) RETURNING id', [ids.mb, code, nom, JSON.stringify(attributs)])).rows[0].id;
  const cardio = await sv('CARD', 'Cardiologie', { categories_secours: ['cardiaque'] });
  const urg = await sv('URGG', 'Urgence générale', { secours_defaut: true });
  const neuro = await sv('NEURO', 'Neurologie / AVC', { categories_secours: ['neurologique'] });
  await pool.query("UPDATE prealertes SET statut = 'annulee' WHERE unite_id = $1 AND statut NOT IN ('cloturee', 'annulee', 'remplacee')", [ids.u1]);
  const c = await appel('para', 'POST', '/secours/prealertes', { unite_id: ids.u1, destination_id: ids.mb, priorite: 'immediate', categorie: 'cardiaque', delai_min: 8 });
  assert.strictEqual(c.statut, 200, JSON.stringify(c.corps));
  assert.deepStrictEqual([c.corps.service_propose_id, c.corps.service_statut, c.corps.service_justification.regle], [cardio, 'a_confirmer', 'correspondance_etablissement']);
  // Priorité immédiate : notification adaptée
  assert.ok((await pool.query("SELECT 1 FROM notifications WHERE etablissement_id = $1 AND code = 'secours_prealerte_prioritaire' AND message LIKE $2", [ids.mb, `%${c.corps.numero}%`])).rowCount);
  let f = (await appel('tremblay', 'GET', `/secours/prealertes/${c.corps.id}?etablissement_id=${ids.mb}`)).corps;
  assert.strictEqual(f.service_propose, 'Cardiologie'); assert.strictEqual(f.etat_preparation, 'a_prendre_en_compte');
  assert.ok(f.actions.includes('confirmer_service') && f.actions.includes('modifier_service') && f.actions.includes('refuser_service'));
  // Synthèse d'OG : capacité de l'urgence (civières des tests précédents), priorité immédiate non prise en compte ; aucune donnée clinique
  // (la position de l'unité a été partagée il y a moins de 10 min dans le premier test)
  assert.deepStrictEqual(f.synthese.map((x) => x.code).sort(), ['capacite_urgence', 'immediate_non_prise_en_compte']);
  assert.deepStrictEqual(f.synthese.find((x) => x.code === 'capacite_urgence'), { code: 'capacite_urgence', niveau: 'vert', civieres_libres: 1 });  // priorité immédiate : une des 2 civières est réservée aussitôt (parcours final)
  // L'ambulance ne voit ni la synthèse hospitalière ni d'information interne de l'hôpital
  const amb = (await appel('para', 'GET', `/secours/prealertes/${c.corps.id}`)).corps;
  assert.strictEqual(amb.synthese, undefined);
  let r = await appel('tremblay', 'POST', `/secours/prealertes/${c.corps.id}/action`, { etablissement_id: ids.mb, action: 'prendre_en_compte' });
  assert.strictEqual(r.corps.statut, 'prise_en_compte');
  f = (await appel('tremblay', 'GET', `/secours/prealertes/${c.corps.id}?etablissement_id=${ids.mb}`)).corps;
  assert.strictEqual(f.etat_preparation, 'service_a_confirmer');
  r = await appel('tremblay', 'POST', `/secours/prealertes/${c.corps.id}/action`, { etablissement_id: ids.mb, action: 'confirmer_service' });
  assert.deepStrictEqual([r.corps.service_statut, r.corps.service_confirme_id], ['confirme', cardio]);
  assert.strictEqual((await appel('tremblay', 'POST', `/secours/prealertes/${c.corps.id}/action`, { etablissement_id: ids.mb, action: 'refuser_service' })).corps.code, 'prealerte_statut_incompatible');
  // L'équipe indique un autre service ; un service d'un autre hôpital est refusé
  const autre = (await pool.query("INSERT INTO services (etablissement_id, code, nom) VALUES ($1, 'X1', 'Service d’un autre hôpital') RETURNING id", [ids.sl])).rows[0].id;
  assert.strictEqual((await appel('tremblay', 'POST', `/secours/prealertes/${c.corps.id}/action`, { etablissement_id: ids.mb, action: 'modifier_service', service_id: autre })).corps.code, 'service_introuvable');
  r = await appel('tremblay', 'POST', `/secours/prealertes/${c.corps.id}/action`, { etablissement_id: ids.mb, action: 'modifier_service', service_id: neuro });
  assert.deepStrictEqual([r.corps.service_statut, r.corps.service_confirme_id], ['modifie', neuro]);
  f = (await appel('tremblay', 'GET', `/secours/prealertes/${c.corps.id}?etablissement_id=${ids.mb}`)).corps;
  assert.strictEqual(f.etat_preparation, 'preparation_a_effectuer'); assert.strictEqual(f.service_confirme, 'Neurologie / AVC');
  assert.ok(f.evenements.some((e) => e.type === 'service_propose' && e.par === null && e.detail.og === true), 'la proposition est attribuée à OG, pas à une personne');
  // OG de l'hôpital : service potentiellement concerné, d'après la proposition et la décision de l'équipe
  const ogh = (await appel('tremblay', 'POST', '/assistant', { etablissement_id: ids.mb, question: 'Quel service est potentiellement concerné ?' })).corps;
  assert.deepStrictEqual(ogh.intentions, ['liaison_secours']); assert.match(ogh.reponse, /service retenu par l’équipe : Neurologie \/ AVC/); assert.match(ogh.reponse, /je ne pose aucun diagnostic/);
  // Catégorie sans règle : service par défaut de l'établissement
  await appel('para', 'POST', `/secours/prealertes/${c.corps.id}/action`, { action: 'annuler' });
  const d = await appel('para', 'POST', '/secours/prealertes', { unite_id: ids.u1, destination_id: ids.mb, priorite: 'urgente', categorie: 'obstetrique' });
  assert.deepStrictEqual([d.corps.service_propose_id, d.corps.service_justification.regle], [urg, 'service_par_defaut']);
  // Hôpital sans aucune règle : pas de proposition, l'équipe indique le service
  await appel('para', 'POST', `/secours/prealertes/${d.corps.id}/action`, { action: 'annuler' });
  const e = await appel('para', 'POST', '/secours/prealertes', { unite_id: ids.u1, destination_id: ids.sl, priorite: 'urgente', categorie: 'cardiaque' });
  assert.deepStrictEqual([e.corps.service_propose_id, e.corps.service_statut], [null, 'sans_proposition']);
  const fs = (await appel('bouchard', 'GET', `/secours/prealertes/${e.corps.id}?etablissement_id=${ids.sl}`)).corps;
  assert.ok(fs.synthese.some((x) => x.code === 'service_sans_regle'));
  // Services actifs de l'hôpital : pour l'hôpital seulement
  assert.deepStrictEqual((await appel('tremblay', 'GET', `/secours/services?etablissement_id=${ids.mb}`)).corps.map((x) => x.nom), ['Cardiologie', 'Neurologie / AVC', 'Urgence générale']);
  assert.strictEqual((await appel('para', 'GET', `/secours/services?etablissement_id=${ids.mb}`)).statut, 403);
});

test('disponibilités : statut déclaré de l’urgence avec heure et auteur, donnée périmée signalée par OG (scénario G), droits', async () => {
  // Seuls les responsables de l'hôpital déclarent ; jamais une ambulance
  assert.strictEqual((await appel('para', 'POST', '/secours/urgence', { etablissement_id: ids.mb, statut: 'saturation' })).statut, 403);
  assert.strictEqual((await appel('tremblay', 'POST', '/secours/urgence', { etablissement_id: ids.mb, statut: 'ferme' })).corps.code, 'statut_urgence_invalide');
  assert.strictEqual((await appel('tremblay', 'POST', '/secours/urgence', { etablissement_id: ids.sl, statut: 'saturation' })).corps.code, 'etab_interdit');
  let r = await appel('tremblay', 'POST', '/secours/urgence', { etablissement_id: ids.mb, statut: 'capacite_limitee' });
  assert.strictEqual(r.statut, 200, JSON.stringify(r.corps));
  const s = (await appel('tremblay', 'GET', `/secours/urgence?etablissement_id=${ids.mb}`)).corps;
  assert.deepStrictEqual([s.declaration.statut, s.declaration.perime, s.par, s.seuil_min], ['capacite_limitee', false, 'A. Tremblay', 15]);
  assert.ok((await pool.query("SELECT 1 FROM journal WHERE etablissement_id = $1 AND action = 'Statut de l’urgence déclaré'", [ids.mb])).rowCount);
  // Vu par l'ambulance avec sa source et son âge
  let h = (await appel('para', 'GET', '/secours/destinations')).corps.find((x) => x.id === ids.mb);
  assert.deepStrictEqual([h.statut_declare.statut, h.statut_declare.perime, h.statut_declare.source], ['capacite_limitee', false, 'declaration_etablissement']);
  // Déclaration ancienne : jamais présentée comme actuelle ; OG le dit, côté ambulance et côté hôpital
  await pool.query("UPDATE etablissements SET urgence_statut_le = now() - interval '40 minutes' WHERE id = $1", [ids.mb]);
  h = (await appel('para', 'GET', '/secours/destinations')).corps.find((x) => x.id === ids.mb);
  assert.strictEqual(h.statut_declare.perime, true);
  const og = (await appel('para', 'POST', '/secours/og', { question: 'État des urgences de la région' })).corps.reponse;
  assert.match(og, /Hôpital Mont-Bellevue ; statut déclaré : capacité limitée \(il y a 40 min, donnée ancienne\)/);
  const c = await appel('paraB', 'POST', '/secours/prealertes', { unite_id: ids.u3, destination_id: ids.mb, priorite: 'non_urgente', categorie: 'autre', delai_min: 25 });
  assert.strictEqual(c.statut, 200, JSON.stringify(c.corps));
  const f = (await appel('tremblay', 'GET', `/secours/prealertes/${c.corps.id}?etablissement_id=${ids.mb}`)).corps;
  assert.ok(f.synthese.some((x) => x.code === 'declaration_perimee' && x.minutes === 40));
  // Une confirmation renouvelle l'heure
  await appel('tremblay', 'POST', '/secours/urgence', { etablissement_id: ids.mb, statut: 'capacite_limitee' });
  assert.strictEqual((await appel('para', 'GET', '/secours/destinations')).corps.find((x) => x.id === ids.mb).statut_declare.perime, false);
});

test('Liaison Établissements : demande de transport d’un CHSLD vers une ambulance, parcours distinct, référence seulement, étapes, isolation', async () => {
  // CHSLD fictif (profil dérivé « -CHSLD »), un résident fictif et une hospitalisation transmise vers Mont-Bellevue
  const TE = require('../src/types-etablissement');
  const cfgMb = (await pool.query('SELECT config_id FROM etablissements WHERE id = $1', [ids.mb])).rows[0].config_id;
  const cfgCh = await TE.configChsld(pool, cfgMb);
  const ch = (await pool.query(`INSERT INTO etablissements (code, nom, ville, adresse, latitude, longitude, config_id, partage, module_actif, type_etablissement)
    VALUES ('CH-T1', 'CHSLD fictif des Pins', 'Sherbrooke', '12, rue des Pins', 45.41, -71.90, $1, 'complet', true, 'chsld') RETURNING id`, [cfgCh])).rows[0].id;
  // Module « Liaison Établissements » : refusé tant qu'il n'est pas activé pour le CHSLD
  const r00 = (await pool.query(`INSERT INTO residents (etablissement_id, reference, prenom, nom, date_naissance, statut) VALUES ($1, 'R-90000', 'Prénom', 'Fictif-Zéro', '1940-01-01', 'present') RETURNING id`, [ch])).rows[0].id;
  const co0 = (await pool.query(`INSERT INTO coordinations (numero, type, resident_id, resident_ref, origine_id, destination_id, statut) VALUES ('CO-90000', 'hospitalisation', $1, 'R-90000', $2, $3, 'envoyee') RETURNING id`, [r00, ch, ids.mb])).rows[0].id;
  const coordoTmp = await compte('coord0.ch@demo.arrimo', 'Coordination CHSLD (essai module)', 'coordonnateur', null);
  await pool.query('INSERT INTO utilisateur_etablissements VALUES ($1, $2)', [coordoTmp, ch]); await connecter('ch0', 'coord0.ch@demo.arrimo');
  assert.strictEqual((await appel('ch0', 'POST', `/coordinations/${co0}/transport`, { organisation_id: ids.ambA })).corps.code, 'module_desactive');
  await pool.query(`UPDATE etablissements SET modules = '{"transport_ambulancier": true}' WHERE id = $1`, [ch]);
  const coordo = await compte('coord.ch@demo.arrimo', 'Coordination CHSLD fictif', 'coordonnateur', null);
  await pool.query('INSERT INTO utilisateur_etablissements VALUES ($1, $2)', [coordo, ch]);
  await connecter('ch', 'coord.ch@demo.arrimo');
  const r0 = (await pool.query(`INSERT INTO residents (etablissement_id, reference, prenom, nom, date_naissance, statut) VALUES ($1, 'R-90001', 'Prénom', 'Fictif', '1940-01-01', 'present') RETURNING id`, [ch])).rows[0].id;
  const co = (await pool.query(`INSERT INTO coordinations (numero, type, resident_id, resident_ref, origine_id, destination_id, statut, infos_operationnelles)
    VALUES ('CO-90001', 'hospitalisation', $1, 'R-90001', $2, $3, 'envoyee', '{"accessibilite": ["fauteuil"], "accompagnateur": true, "langue": "fr"}') RETURNING id`, [r0, ch, ids.mb])).rows[0].id;
  // Entreprises de la région du CHSLD (profil d'origine) ; un hôpital n'en demande pas pour une coordination qui n'est pas la sienne
  const orgs = (await appel('ch', 'GET', `/transports/organisations?etablissement_id=${ch}`)).corps;
  assert.deepStrictEqual(orgs.map((o) => o.nom), ['Ambulances fictives A', 'Ambulances fictives B']);
  assert.strictEqual((await appel('tremblay', 'POST', `/coordinations/${co}/transport`, { organisation_id: ids.ambA })).statut, 403);
  assert.strictEqual((await appel('ch', 'POST', `/coordinations/${co}/transport`, { organisation_id: ids.ccs })).corps.code, 'organisation_introuvable');
  const corps = { organisation_id: ids.ambA, heure_souhaitee: new Date(Date.now() + 3600000).toISOString(), cle: 'chsld-poste-0001' };
  const [a, b] = await Promise.all([appel('ch', 'POST', `/coordinations/${co}/transport`, corps), appel('ch', 'POST', `/coordinations/${co}/transport`, corps)]);
  assert.strictEqual(a.statut, 200, JSON.stringify(a.corps)); assert.strictEqual(a.corps.id, b.corps.id, 'renvoi sans doublon');
  const dt = a.corps;
  assert.match(dt.numero, /^DT-\d{6}$/); assert.deepStrictEqual(dt.infos, { accessibilite: ['fauteuil'], accompagnateur: true, langue: 'fr' });
  assert.strictEqual((await appel('ch', 'POST', `/coordinations/${co}/transport`, { organisation_id: ids.ambB })).corps.code, 'transport_deja_demande');
  assert.ok((await pool.query("SELECT 1 FROM notifications WHERE etablissement_id = $1 AND code = 'transport_demande'", [ids.mb])).rowCount, 'l’hôpital est averti');
  // Cahier de stabilisation (29 nov. 2026) : un CCS compétent couvre la région ; l'équipage ne reçoit rien avant son affectation
  assert.ok(!(await appel('para', 'GET', '/secours/transports')).corps.some((x) => x.id === dt.id), 'aucune mission avant l’affectation du CCS');
  assert.strictEqual((await appel('para', 'POST', `/secours/transports/${dt.id}/action`, { action: 'accepter', unite_id: ids.u2 })).corps.code, 'affectation_ccs_requise');
  assert.deepStrictEqual((await appel('ccs', 'GET', '/secours/transports')).corps.find((x) => x.id === dt.id).actions, ['affecter_ccs']);
  // Non-régression (test du 29 nov. 2026, DT-000027 / PA-000004) : un véhicule avec une préalerte ouverte n'est ni proposé ni affectable
  const ouvertesU2 = (await pool.query(`SELECT numero FROM prealertes WHERE unite_id = $1 AND statut NOT IN ('cloturee', 'annulee', 'remplacee')`, [ids.u2])).rows;
  assert.ok(ouvertesU2.length, 'le scénario part d’une préalerte ouverte');
  let reco = (await appel('ccs', 'GET', `/secours/transports/${dt.id}/recommandations`)).corps;
  assert.deepStrictEqual(reco.unites.find((x) => x.unite_id === ids.u2).eligible, false);
  const refus = await appel('ccs', 'POST', `/secours/transports/${dt.id}/action`, { action: 'affecter_ccs', unite_id: ids.u2 });
  assert.deepStrictEqual([refus.statut, refus.corps.code], [409, 'vehicule_deja_engage']);
  assert.match(refus.corps.erreur, /12-35/);
  await pool.query("UPDATE prealertes SET statut = 'cloturee' WHERE unite_id = $1 AND statut NOT IN ('cloturee', 'annulee', 'remplacee')", [ids.u2]);
  reco = (await appel('ccs', 'GET', `/secours/transports/${dt.id}/recommandations`)).corps;
  assert.ok(reco.unites.some((x) => x.unite_id === ids.u2 && x.eligible), JSON.stringify(reco.unites));
  assert.strictEqual((await appel('para', 'GET', `/secours/transports/${dt.id}/recommandations`)).statut, 403, 'OG du CCS seulement');
  assert.strictEqual((await appel('ccs', 'POST', `/secours/transports/${dt.id}/action`, { action: 'affecter_ccs', unite_id: ids.u2 })).statut, 200);
  assert.ok((await pool.query("SELECT 1 FROM notifications WHERE etablissement_id = $1 AND code = 'transport_affecte'", [ids.mb])).rowCount, 'préalerte de la destination');
  // L'ambulance A voit la demande : référence, lieux, informations de transport ; jamais le nom du résident
  const vue = (await appel('para', 'GET', '/secours/transports')).corps.find((x) => x.id === dt.id);
  assert.deepStrictEqual([vue.resident_ref, vue.origine, vue.origine_adresse, vue.destination], ['R-90001', 'CHSLD fictif des Pins', '12, rue des Pins', 'Hôpital Mont-Bellevue']);
  assert.ok(!JSON.stringify(vue).includes('Fictif') && !JSON.stringify(vue).includes('1940'), 'aucune identité');
  assert.deepStrictEqual(vue.actions, ['accepter', 'refuser']);
  // Une autre entreprise ne la voit pas ; un CCS de la région la voit sans agir
  assert.ok(!(await appel('paraB', 'GET', '/secours/transports')).corps.some((x) => x.id === dt.id));
  assert.strictEqual((await appel('paraB', 'POST', `/secours/transports/${dt.id}/action`, { action: 'accepter', unite_id: ids.u3 })).statut, 404);
  const ccs = (await appel('ccs', 'GET', '/secours/transports')).corps.find((x) => x.id === dt.id);
  assert.deepStrictEqual(ccs.actions, ['reaffecter_ccs', 'desaffecter_ccs']);
  // Étapes de l'ambulance, dans l'ordre ; seule l'unité affectée par le CCS accepte
  assert.strictEqual((await appel('para', 'POST', `/secours/transports/${dt.id}/action`, { action: 'accepter', unite_id: ids.u3 })).corps.code, 'affectation_ccs_unite');
  assert.strictEqual((await appel('para', 'POST', `/secours/transports/${dt.id}/action`, { action: 'pris_en_charge' })).corps.code, 'transport_statut_incompatible');
  let r = await appel('para', 'POST', `/secours/transports/${dt.id}/action`, { action: 'accepter', unite_id: ids.u2 });
  assert.deepStrictEqual([r.statut, r.corps.statut], [200, 'acceptee']);
  r = await appel('para', 'POST', `/secours/transports/${dt.id}/action`, { action: 'en_route' }); assert.strictEqual(r.corps.statut, 'en_route');
  // Même statut partout : le CCS voit l'unité en route, avec sa mission
  let vu = (await appel('ccs', 'GET', '/secours/vehicules')).corps.find((x) => x.id === ids.u2); assert.deepStrictEqual([vu.etat, vu.mission.numero, vu.mission.statut], ['en_route', dt.numero, 'en_route']);
  // OG de l'ambulance : demandes des établissements, d'après les étapes
  const ogt = (await appel('para', 'POST', '/secours/og', { question: 'Demandes des établissements' })).corps;
  assert.deepStrictEqual(ogt.intentions, ['transports']); assert.match(ogt.reponse, new RegExp(`${dt.numero} · R-90001 : CHSLD fictif des Pins → Hôpital Mont-Bellevue · en route \\(12-35\\)`));
  // Le CHSLD suit son transport (notification) ; le transport ne confirme pas le départ de la coordination
  assert.ok((await pool.query("SELECT 1 FROM notifications WHERE etablissement_id = $1 AND code = 'transport_en_route'", [ch])).rowCount);
  r = await appel('para', 'POST', `/secours/transports/${dt.id}/action`, { action: 'pris_en_charge' }); assert.strictEqual(r.corps.statut, 'pris_en_charge');
  vu = (await appel('ccs', 'GET', '/secours/vehicules')).corps.find((x) => x.id === ids.u2); assert.deepStrictEqual([vu.etat, vu.destination, vu.mission.statut], ['transport_hopital', 'Hôpital Mont-Bellevue', 'pris_en_charge']);
  assert.strictEqual((await pool.query('SELECT statut FROM coordinations WHERE id = $1', [co])).rows[0].statut, 'envoyee', 'le départ reste confirmé par le CHSLD');
  assert.strictEqual((await appel('ch', 'POST', `/transports/${dt.id}/action`, { etablissement_id: ch, action: 'annuler' })).corps.code, 'transport_statut_incompatible');
  r = await appel('para', 'POST', `/secours/transports/${dt.id}/action`, { action: 'arrivee' }); assert.strictEqual(r.corps.statut, 'arrivee');
  // Arrivée : préalerte encore ouverte pour cette unité → elle attend la remise de l'hôpital ; sinon elle redevient disponible d'elle-même
  vu = (await appel('ccs', 'GET', '/secours/vehicules')).corps.find((x) => x.id === ids.u2);
  const ouverte = (await pool.query(`SELECT 1 FROM prealertes WHERE unite_id = $1 AND statut NOT IN ('cloturee', 'annulee', 'remplacee')`, [ids.u2])).rowCount;
  if (ouverte) assert.deepStrictEqual([vu.etat, vu.mission.type], ['transport_hopital', 'prealerte']);
  else assert.deepStrictEqual([vu.etat, vu.destination, vu.mission], ['disponible', null, null]);
  // OG du CHSLD : où en est le transport du résident, d'après les étapes
  const ogc = (await appel('ch', 'POST', '/assistant', { etablissement_id: ch, question: 'Où en est le transport de R-90001 ?' })).corps;
  assert.deepStrictEqual(ogc.intentions, ['transports']); assert.match(ogc.reponse, new RegExp(`${dt.numero} · R-90001 → Hôpital Mont-Bellevue · Ambulances fictives A : arrivé à destination \\(unité 12-35\\)`));
  // Historique complet et immuable, visible par l'établissement d'origine et par l'hôpital
  const f = (await appel('ch', 'GET', `/transports/${dt.id}?etablissement_id=${ch}`)).corps;
  assert.deepStrictEqual(f.evenements.map((e) => e.type), ['demandee', 'affecter_ccs', 'accepter', 'en_route', 'pris_en_charge', 'arrivee']);
  assert.strictEqual((await appel('tremblay', 'GET', `/transports/${dt.id}?etablissement_id=${ids.mb}`)).statut, 200);
  assert.strictEqual((await appel('bouchard', 'GET', `/transports/${dt.id}?etablissement_id=${ids.sl}`)).statut, 404);
  await assert.rejects(pool.query('DELETE FROM demande_transport_evenements'));
  // Annulation par l'établissement d'origine avant la prise en charge
  const co2 = (await pool.query(`INSERT INTO coordinations (numero, type, resident_id, resident_ref, origine_id, destination_id, statut)
    VALUES ('CO-90002', 'retour', $1, 'R-90001', $2, $3, 'acceptee') RETURNING id`, [r0, ids.mb, ch])).rows[0].id;
  const d2 = (await appel('tremblay', 'POST', `/coordinations/${co2}/transport`, { organisation_id: ids.ambB })).corps;
  assert.strictEqual(d2.origine_id, ids.mb, 'retour : demandé par l’hôpital');
  r = await appel('tremblay', 'POST', `/transports/${d2.id}/action`, { etablissement_id: ids.mb, action: 'annuler' }); assert.strictEqual(r.corps.statut, 'annulee');
  assert.strictEqual((await appel('paraB', 'POST', `/secours/transports/${d2.id}/action`, { action: 'accepter', unite_id: ids.u3 })).corps.code, 'transport_clos');
});

test('Arrimo Connect : requêtes signées des systèmes partenaires (répartition, ambulancier), mêmes règles que l’écran, idempotence, isolation', async () => {
  const cx = require('../src/connect');
  // Comme en production (clé exigée au démarrage) : le secret de signature est chiffré au repos
  const cleAvant = process.env.ARRIMO_MFA_ENCRYPTION_KEY; process.env.ARRIMO_MFA_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64');
  test.after(() => { if (cleAvant === undefined) delete process.env.ARRIMO_MFA_ENCRYPTION_KEY; else process.env.ARRIMO_MFA_ENCRYPTION_KEY = cleAvant; });
  const sysA = await cx.creerConnecteurSecours(pool, ids.ambA, 'Système ambulancier fictif A');
  const sysCcs = await cx.creerConnecteurSecours(pool, ids.ccs, 'Répartition fictive (CCS)');
  const sysB = await cx.creerConnecteurSecours(pool, ids.ambB, 'Système ambulancier fictif B');
  assert.match(sysA.cle, /^acx_[0-9a-f]{36}$/);
  assert.ok(!(await pool.query('SELECT 1 FROM connecteurs_secours WHERE cle_hash = $1 OR secret = $2', [sysA.cle, sysA.secret])).rowCount, 'ni la clé ni le secret ne sont stockés en clair');
  assert.match((await pool.query('SELECT secret FROM connecteurs_secours WHERE id = $1', [sysA.id])).rows[0].secret, /^enc:v1:/);
  const connect = async (sys, methode, chemin, corps, { horodatage = Date.now(), signature = null } = {}) => {
    const brut = corps ? JSON.stringify(corps) : '';
    const sig = signature || cx.signer(sys.secret, horodatage, methode, `/api${chemin}`, brut);
    const r = await fetch(`${base}/api${chemin}`, { method: methode, headers: { 'Content-Type': 'application/json', 'X-Arrimo-Cle': sys.cle, 'X-Arrimo-Horodatage': String(horodatage), 'X-Arrimo-Signature': sig }, body: corps ? brut : undefined });
    return { statut: r.status, corps: await r.json().catch(() => null) };
  };
  let r = await connect(sysA, 'GET', '/connect/v1/statut');
  assert.strictEqual(r.statut, 200, JSON.stringify(r.corps)); assert.deepStrictEqual([r.corps.version, r.corps.type], ['v1', 'ambulancier']);
  assert.strictEqual((await connect(sysA, 'GET', '/connect/v1/statut', null, { signature: 'f'.repeat(64) })).corps.code, 'connect_signature_invalide');
  assert.strictEqual((await connect(sysA, 'GET', '/connect/v1/statut', null, { horodatage: Date.now() - 10 * 60000 })).corps.code, 'connect_horodatage_expire');
  assert.strictEqual((await connect({ ...sysA, cle: 'acx_inconnue' }, 'GET', '/connect/v1/statut')).statut, 401);
  // Corps modifié après signature : refusé
  const corps = { unite_numero: '12-35', destination_id: ids.mb, priorite: 'urgente', categorie: 'traumatologie', delai_min: 18, cle_envoi: 'cad-mission-77001', mission_externe: 'M-77001' };
  const sig = cx.signer(sysA.secret, Date.now(), 'POST', '/api/connect/v1/prealertes', JSON.stringify(corps));
  assert.strictEqual((await connect(sysA, 'POST', '/connect/v1/prealertes', { ...corps, priorite: 'immediate' }, { signature: sig })).statut, 401);
  // Préalerte transmise par le système ambulancier : mêmes règles que l'écran, idempotente
  await pool.query("UPDATE prealertes SET statut = 'annulee' WHERE unite_id = $1 AND statut NOT IN ('cloturee', 'annulee', 'remplacee')", [ids.u2]);
  const [a, b] = await Promise.all([connect(sysA, 'POST', '/connect/v1/prealertes', corps), connect(sysA, 'POST', '/connect/v1/prealertes', corps)]);
  assert.strictEqual(a.statut, 200, JSON.stringify(a.corps)); assert.strictEqual(a.corps.id, b.corps.id);
  assert.deepStrictEqual([a.corps.mission_externe, a.corps.cree_par], ['M-77001', null]);
  assert.strictEqual((await connect(sysA, 'POST', '/connect/v1/prealertes', { ...corps, cle_envoi: 'cad-mission-77002', categorie: 'douleur' })).corps.code, 'prealerte_invalide');
  assert.strictEqual((await connect(sysA, 'POST', '/connect/v1/prealertes', { ...corps, cle_envoi: 'cad-mission-77003', unite_numero: '20-01' })).corps.code, 'unite_introuvable');
  // L'hôpital la voit comme toute préalerte ; l'historique nomme le système
  const f = (await appel('tremblay', 'GET', `/secours/prealertes/${a.corps.id}?etablissement_id=${ids.mb}`)).corps;
  assert.strictEqual(f.evenements[0].detail.systeme, 'Système ambulancier fictif A');
  r = await connect(sysA, 'POST', `/connect/v1/prealertes/${a.corps.numero}/evenements`, { action: 'signaler_arrivee' });
  assert.ok(r.corps.arrivee_signalee_le);
  assert.strictEqual((await connect(sysA, 'POST', `/connect/v1/prealertes/${a.corps.numero}/evenements`, { action: 'confirmer_vehicule', unite_numero: '12-35' })).corps.code, 'action_inconnue');
  assert.strictEqual((await connect(sysA, 'POST', '/connect/v1/unites/12-35/position', { latitude: 45.4, longitude: -71.9 })).statut, 200);
  // Isolation : l'autre entreprise ne voit ni n'agit ; le CCS lit sans agir
  assert.strictEqual((await connect(sysB, 'GET', `/connect/v1/prealertes/${a.corps.numero}`)).statut, 404);
  assert.strictEqual((await connect(sysB, 'POST', `/connect/v1/prealertes/${a.corps.numero}/evenements`, { action: 'annuler' })).statut, 404);
  const lu = (await connect(sysCcs, 'GET', '/connect/v1/prealertes')).corps;
  assert.ok(lu.some((p) => p.numero === a.corps.numero && !('actions' in p)));
  assert.strictEqual((await connect(sysCcs, 'POST', '/connect/v1/prealertes', corps)).statut, 403);
  const urg = (await connect(sysCcs, 'GET', '/connect/v1/urgences')).corps;
  assert.deepStrictEqual(urg.map((h) => h.id).sort(), [ids.mb, ids.sl].sort());
  // Clé désactivée : refus
  await pool.query('UPDATE connecteurs_secours SET actif = false WHERE id = $1', [sysB.id]);
  assert.strictEqual((await connect(sysB, 'GET', '/connect/v1/statut')).statut, 401);
});

test('administration du préhospitalier : gestionnaire réseau seulement, organisation, unité, compte à mot de passe temporaire, système relié, journal', async () => {
  const avant = process.env.ARRIMO_2FA_ADMIN; process.env.ARRIMO_2FA_ADMIN = '0';   // double authentification couverte par les tests d'administration
  test.after(() => { if (avant === undefined) delete process.env.ARRIMO_2FA_ADMIN; else process.env.ARRIMO_2FA_ADMIN = avant; });
  await connecter('reseau', 'reseau@demo.arrimo');
  // Un coordonnateur d'hôpital ou un paramédic n'administrent pas les organisations de secours
  assert.strictEqual((await appel('tremblay', 'GET', '/admin/secours')).corps.code, 'reserve_admin');
  assert.strictEqual((await appel('para', 'GET', '/admin/secours')).corps.code, 'role_secours');
  const cfg = (await pool.query('SELECT config_id FROM etablissements WHERE id = $1', [ids.mb])).rows[0].config_id;
  let r = await appel('reseau', 'POST', '/admin/secours/organisations', { code: 'amb-est', nom: 'Ambulances de l’Est (fictif)', type: 'ambulancier', config_id: cfg });
  assert.strictEqual(r.statut, 200, JSON.stringify(r.corps)); assert.strictEqual(r.corps.code, 'AMB-EST');
  const org = r.corps.id;
  assert.strictEqual((await appel('reseau', 'POST', '/admin/secours/organisations', { code: 'AMB-EST', nom: 'Doublon', type: 'ambulancier', config_id: cfg })).corps.code, 'organisation_existe');
  assert.strictEqual((await appel('reseau', 'POST', '/admin/secours/organisations', { code: 'X1', nom: 'Type inconnu', type: 'pompiers', config_id: cfg })).corps.code, 'organisation_invalide');
  r = await appel('reseau', 'POST', `/admin/secours/organisations/${org}/unites`, { numero: '88-01', plaque: 'FICT 881' });
  assert.strictEqual(r.statut, 200);
  assert.strictEqual((await appel('reseau', 'POST', `/admin/secours/organisations/${org}/unites`, { numero: '88-01' })).corps.code, 'unite_existe');
  // Compte : seulement les rôles du type d'organisation ; mot de passe temporaire
  assert.strictEqual((await appel('reseau', 'POST', `/admin/secours/organisations/${org}/comptes`, { nom: 'X', email: 'x.est@demo.arrimo', role: 'repartiteur' })).corps.code, 'role_inconnu');
  assert.strictEqual((await appel('reseau', 'POST', `/admin/secours/organisations/${org}/comptes`, { nom: 'X', email: 'x.est@demo.arrimo', role: 'coordonnateur' })).corps.code, 'role_inconnu');
  r = await appel('reseau', 'POST', `/admin/secours/organisations/${org}/comptes`, { nom: 'Paramédic Est', email: 'para.est@demo.arrimo', role: 'paramedic' });
  assert.strictEqual(r.statut, 200, JSON.stringify(r.corps)); assert.ok(r.corps.mot_de_passe_temporaire);
  const cx = await fetch(`${base}/api/connexion`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'para.est@demo.arrimo', mot_de_passe: r.corps.mot_de_passe_temporaire }) });
  const jeton = (await cx.json()).token;
  const essai = await fetch(`${base}/api/secours/prealertes`, { headers: { Authorization: `Bearer ${jeton}` } });
  assert.strictEqual((await essai.json()).code, 'mdp_temporaire_dabord', 'le mot de passe temporaire doit être changé d’abord');
  // Système relié : clé et secret générés sur le serveur, jamais affichés ; remis une fois au contact technique
  const mails = []; const cm = require('../src/courriel'); cm.definirTransport(async (m) => { mails.push(m); });
  r = await appel('reseau', 'POST', `/admin/secours/organisations/${org}/systemes`, { nom: 'Répartition Est (fictif)', courriel_technique: 'it@ambulances.exemple' });
  cm.definirTransport(null);
  assert.strictEqual(r.statut, 200, JSON.stringify(r.corps)); assert.ok(!('cle' in r.corps) && !('secret' in r.corps));
  const remis = (await appel(null, 'POST', '/remise', { jeton: mails[0].texte.match(/\/remise#([A-Za-z0-9_-]+)/)[1] })).corps;
  assert.match(remis.cle, /^acx_/); assert.ok(remis.secret);
  const vue = (await appel('reseau', 'GET', '/admin/secours')).corps.organisations.find((o) => o.id === org);
  assert.deepStrictEqual([vue.unites.map((x) => x.numero), vue.comptes.map((x) => x.email), vue.systemes.map((x) => x.nom)], [['88-01'], ['para.est@demo.arrimo'], ['Répartition Est (fictif)']]);
  assert.ok(!JSON.stringify(vue).includes(remis.secret) && !JSON.stringify(vue).includes(remis.cle));
  assert.strictEqual((await appel('reseau', 'PUT', `/admin/secours/systemes/${r.corps.id}`, {})).corps.actif, false);
  assert.strictEqual((await pool.query("SELECT count(*)::int n FROM remises_secrets WHERE contenu IS NOT NULL AND genre = 'connect'")).rows[0].n, 0);
  // Journal d'administration immuable
  const j = (await pool.query("SELECT action FROM journal_admin WHERE action LIKE '%secours%' OR action LIKE '%Arrimo Connect%' ORDER BY id")).rows.map((x) => x.action);
  assert.deepStrictEqual(j, ['Organisation de secours créée', 'Unité de secours créée', 'Compte de secours créé', 'Système relié (Arrimo Connect)', 'Système révoqué (Arrimo Connect)']);
  // Supervision : préalerte non reçue par l'écran de l'hôpital depuis plus de 2 min, transport sans réponse
  await pool.query("UPDATE prealertes SET recue_le = NULL, statut = 'envoyee', cree_le = now() - interval '7 minutes' WHERE id = (SELECT id FROM prealertes WHERE statut NOT IN ('cloturee', 'annulee', 'remplacee') ORDER BY id LIMIT 1)");
  const sup = (await appel('reseau', 'GET', '/admin/secours/supervision')).corps;
  assert.ok(sup.non_recues.length >= 1 && sup.non_recues[0].minutes >= 7);
  assert.ok(sup.systemes_silencieux.some((x) => x.nom === 'Système ambulancier fictif A') === false, 'un système utilisé aujourd’hui n’est pas silencieux');
  assert.strictEqual((await appel('tremblay', 'GET', '/admin/secours/supervision')).corps.code, 'reserve_admin');
  // Organisation désactivée : ses comptes n'ont plus accès
  await appel('reseau', 'PUT', `/admin/secours/organisations/${ids.ambB}`, { actif: false });
  assert.strictEqual((await appel('paraB', 'GET', '/secours/prealertes')).corps.code, 'organisation_interdite');
  await appel('reseau', 'PUT', `/admin/secours/organisations/${ids.ambB}`, { actif: true });
});

test('scénario D : correspondance de dossier par un système hospitalier simulé, démonstration seulement ; identité réservée à l’hôpital', async () => {
  await pool.query("UPDATE prealertes SET statut = 'annulee' WHERE unite_id = $1 AND statut NOT IN ('cloturee', 'annulee', 'remplacee')", [ids.u1]);
  const pa = (await appel('para', 'POST', '/secours/prealertes', { unite_id: ids.u1, destination_id: ids.mb, priorite: 'urgente', categorie: 'medicale', delai_min: 10 })).corps;
  const ident = { etablissement_id: ids.mb, prenom: 'Gaston', nom: 'Fictif', date_naissance: '1951-03-04' };
  // Hors démonstration (ici : développement ; en recette et en production de même) : refusé
  assert.strictEqual((await appel('tremblay', 'POST', `/secours/prealertes/${pa.id}/correspondance`, ident)).corps.code, 'correspondance_reserve_demo');
  const envAvant = process.env.ARRIMO_ENV;
  for (const e of ['recette', 'production']) {
    process.env.ARRIMO_ENV = e;
    assert.strictEqual((await appel('tremblay', 'POST', `/secours/prealertes/${pa.id}/correspondance`, ident)).corps.code, 'correspondance_reserve_demo', e);
  }
  process.env.ARRIMO_ENV = 'demo';
  try {
    // Aucune fiche : la préalerte continue (scénario E)
    let r = await appel('tremblay', 'POST', `/secours/prealertes/${pa.id}/correspondance`, ident);
    assert.strictEqual(r.statut, 200, JSON.stringify(r.corps)); assert.deepStrictEqual([r.corps.correspondance.statut, r.corps.correspondance.simulation], ['aucune', true]);
    // Fiches fictives de l'hôpital : une exacte, une seulement proche (même nom et date)
    const fiche = async (prenom, nom, ref) => (await pool.query(`INSERT INTO patients (etablissement_id, reference, prenom, nom, date_naissance) VALUES ($1, $2, $3, $4, '1951-03-04') RETURNING id`, [ids.mb, ref, prenom, nom])).rows[0].id;
    const g = await fiche('Gaston', 'Fictif', 'P-91001');
    r = await appel('tremblay', 'POST', `/secours/prealertes/${pa.id}/correspondance`, ident);
    assert.strictEqual(r.corps.correspondance.statut, 'confirmee'); assert.deepStrictEqual(r.corps.correspondance.fiches.map((f) => f.id), [g]);
    // Une seconde fiche du même nom, même date : incertaine, une personne choisit
    const g2 = await fiche('Gaëtan', 'Fictif', 'P-91002');
    r = await appel('tremblay', 'POST', `/secours/prealertes/${pa.id}/correspondance`, { ...ident, prenom: 'Gaetan' });
    assert.strictEqual(r.corps.correspondance.statut, 'incertaine'); assert.deepStrictEqual(r.corps.correspondance.fiches.map((f) => f.id).sort(), [g, g2].sort());
    assert.strictEqual((await appel('tremblay', 'POST', `/secours/prealertes/${pa.id}/correspondance/confirmer`, { etablissement_id: ids.mb, patient_id: 999999 })).corps.code, 'prealerte_statut_incompatible');
    r = await appel('tremblay', 'POST', `/secours/prealertes/${pa.id}/correspondance/confirmer`, { etablissement_id: ids.mb, patient_id: g2 });
    assert.deepStrictEqual([r.corps.correspondance.statut, r.corps.correspondance.fiches[0].reference], ['confirmee', 'P-91002']);
    // L'hôpital voit la fiche ; un autre hôpital, l'ambulance et le CCS ne voient rien de la correspondance
    const fh = (await appel('tremblay', 'GET', `/secours/prealertes/${pa.id}?etablissement_id=${ids.mb}`)).corps;
    assert.strictEqual(fh.correspondance.fiches[0].nom, 'Fictif');
    assert.strictEqual((await appel('bouchard', 'POST', `/secours/prealertes/${pa.id}/correspondance`, { ...ident, etablissement_id: ids.sl })).statut, 404);
    for (const qui of ['para', 'ccs']) {
      const brut = JSON.stringify((await appel(qui, 'GET', '/secours/prealertes')).corps);
      assert.deepStrictEqual(['Fictif', '"correspondance"', 'P-9100', '1951-03-04'].filter((x) => brut.includes(x)), [], qui);
      assert.doesNotMatch(brut, /"correspondance_(statut|patient_id|candidats|le|par)"/, qui);
    }
    assert.strictEqual((await appel('para', 'POST', `/secours/prealertes/${pa.id}/correspondance`, ident)).statut, 403);
    // Journal, notifications et historique : statut seulement, jamais l'identité
    const j = JSON.stringify((await pool.query("SELECT action, detail FROM journal WHERE action LIKE 'Correspondance%'")).rows);
    assert.ok(j.includes('confirmee') && !j.includes('Fictif') && !j.includes('Gaston') && !j.includes('1951'));
    assert.ok(!(await pool.query("SELECT 1 FROM notifications WHERE message LIKE '%Fictif%'")).rowCount);
    assert.ok(!JSON.stringify(fh.evenements).includes('Fictif'));
  } finally { if (envAvant === undefined) delete process.env.ARRIMO_ENV; else process.env.ARRIMO_ENV = envAvant; }
});

test('profils : un seul modèle d’organisation ; Urgences-santé = CCS et Ambulance sur la même organisation ; un profil retiré coupe les droits', async () => {
  const us = (await pool.query("INSERT INTO organisations_secours (code, nom, type, profils, config_id) VALUES ('US-FICT', 'Urgences-santé fictive', 'urgences_sante', ARRAY['ccs','ambulance'], $1) RETURNING id", [ids.cfg])).rows[0].id;
  const unite = (await pool.query("INSERT INTO unites_secours (organisation_id, numero, plaque) VALUES ($1, '70-01', 'FICT 701') RETURNING id", [us])).rows[0].id;
  await compte('para.us@demo.arrimo', 'Paramédic US', 'paramedic', us); await compte('rep.us@demo.arrimo', 'Répartition US', 'repartiteur', us);
  await connecter('paraUS', 'para.us@demo.arrimo'); await connecter('repUS', 'rep.us@demo.arrimo');
  // Profil Ambulance : préalerte de ses unités ; profil CCS : vue régionale (dont les autres entreprises), sans agir sur elles
  const pa = await appel('paraUS', 'POST', '/secours/prealertes', { unite_id: unite, destination_id: ids.mb, priorite: 'urgente', categorie: 'medicale', delai_min: 9 });
  assert.strictEqual(pa.statut, 200, JSON.stringify(pa.corps));
  const region = (await appel('repUS', 'GET', '/secours/prealertes')).corps.prealertes;
  assert.ok(region.some((p) => p.id === pa.corps.id) && region.some((p) => p.organisation === 'Ambulances fictives A'), 'vue régionale');
  assert.ok(region.every((p) => p.actions.length === 0));
  // Même écran, même API : le système relié d'Urgences-santé lit la région et agit pour ses propres unités seulement
  const cx = require('../src/connect'); const sys = await cx.creerConnecteurSecours(pool, us, 'Système fictif US');
  const signe = async (methode, chemin, corps) => {
    const h = Date.now(); const brut = corps ? JSON.stringify(corps) : '';
    const r = await fetch(`${base}/api${chemin}`, { method: methode, headers: { 'Content-Type': 'application/json', 'X-Arrimo-Cle': sys.cle, 'X-Arrimo-Horodatage': String(h), 'X-Arrimo-Signature': cx.signer(sys.secret, h, methode, `/api${chemin}`, brut) }, body: corps ? brut : undefined });
    return { statut: r.status, corps: await r.json().catch(() => null) };
  };
  assert.deepStrictEqual((await signe('GET', '/connect/v1/statut')).corps.profils, ['ccs', 'ambulance']);
  const lus = (await signe('GET', '/connect/v1/prealertes')).corps;
  assert.ok(lus.some((p) => p.organisation === 'Ambulances fictives A'));
  const autre = lus.find((p) => p.organisation === 'Ambulances fictives A' && !['cloturee', 'annulee', 'remplacee'].includes(p.statut));
  if (autre) assert.strictEqual((await signe('POST', `/connect/v1/prealertes/${autre.numero}/evenements`, { action: 'annuler' })).statut, 403, 'visible par le profil CCS, jamais modifiable : unités d’une autre entreprise');
  assert.strictEqual((await signe('POST', `/connect/v1/prealertes/${pa.corps.numero}/evenements`, { action: 'mettre_a_jour', delai_min: 4 })).statut, 200);
  // Profil Ambulance retiré : le paramédic perd l'accès ; le répartiteur garde la vue régionale
  await pool.query("UPDATE organisations_secours SET profils = ARRAY['ccs'] WHERE id = $1", [us]);
  assert.strictEqual((await appel('paraUS', 'GET', '/secours/prealertes')).corps.code, 'organisation_interdite');
  assert.strictEqual((await appel('repUS', 'GET', '/secours/prealertes')).statut, 200);
  assert.strictEqual((await signe('POST', `/connect/v1/prealertes/${pa.corps.numero}/evenements`, { action: 'annuler' })).statut, 403);
  // Aucun profil : plus rien
  await pool.query("UPDATE organisations_secours SET profils = '{}' WHERE id = $1", [us]);
  assert.strictEqual((await appel('repUS', 'GET', '/secours/prealertes')).corps.code, 'organisation_interdite');
  assert.strictEqual((await signe('GET', '/connect/v1/statut')).statut, 403);
});

test('parcours démo : malaise au CHSLD → transport → préalerte qui le prolonge → l’hôpital voit le résident et l’établissement d’origine', async () => {
  const ch = (await pool.query("SELECT id FROM etablissements WHERE code = 'CH-T1'")).rows[0].id;
  const r0 = (await pool.query(`INSERT INTO residents (etablissement_id, reference, prenom, nom, date_naissance, statut) VALUES ($1, 'R-90002', 'Prénom', 'Fictif-Deux', '1942-02-02', 'present') RETURNING id`, [ch])).rows[0].id;
  const co = (await pool.query(`INSERT INTO coordinations (numero, type, resident_id, resident_ref, origine_id, destination_id, statut)
    VALUES ('CO-90003', 'hospitalisation', $1, 'R-90002', $2, $3, 'envoyee') RETURNING id`, [r0, ch, ids.mb])).rows[0].id;
  const dt = (await appel('ch', 'POST', `/coordinations/${co}/transport`, { organisation_id: ids.ambA })).corps;
  await pool.query("UPDATE prealertes SET statut = 'annulee' WHERE unite_id = $1 AND statut NOT IN ('cloturee', 'annulee', 'remplacee')", [ids.u1]);
  const corps = { unite_id: ids.u1, destination_id: ids.mb, priorite: 'urgente', categorie: 'respiratoire', delai_min: 12, demande_transport_id: dt.id };
  // Avant la prise en charge : refusé (le transport n'a pas encore le résident)
  assert.strictEqual((await appel('para', 'POST', '/secours/prealertes', corps)).corps.code, 'transport_statut_incompatible');
  assert.strictEqual((await appel('ccs', 'POST', `/secours/transports/${dt.id}/action`, { action: 'affecter_ccs', unite_id: ids.u1 })).statut, 200);
  for (const a of [{ action: 'accepter', unite_id: ids.u1 }, { action: 'en_route' }, { action: 'pris_en_charge' }]) assert.strictEqual((await appel('para', 'POST', `/secours/transports/${dt.id}/action`, a)).statut, 200);
  assert.strictEqual((await appel('para', 'POST', '/secours/prealertes', { ...corps, unite_id: ids.u2 })).corps.code,
    'transport_statut_incompatible', 'un autre véhicule de la même entreprise ne peut pas prolonger cette mission');
  const pa = await appel('para', 'POST', '/secours/prealertes', corps);
  assert.strictEqual(pa.statut, 200, JSON.stringify(pa.corps)); assert.strictEqual(pa.corps.demande_transport_id, dt.id);
  const vue = (await appel('tremblay', 'GET', `/secours/prealertes/${pa.corps.id}?etablissement_id=${ids.mb}`)).corps;
  assert.deepStrictEqual(vue.transport, { numero: dt.numero, resident_ref: 'R-90002', origine: 'CHSLD fictif des Pins' });
  // L'ambulance d'une autre entreprise ne peut pas s'en servir
  assert.strictEqual((await appel('paraB', 'POST', '/secours/prealertes', { ...corps, unite_id: ids.u3 })).corps.code, 'transport_statut_incompatible');
});

test('état des véhicules : un geste de l’équipage, automatique à la préalerte et à l’arrivée confirmée ; CCS en lecture, sans attribution', async () => {
  ids.u4 = (await pool.query("INSERT INTO unites_secours (organisation_id, numero, plaque) VALUES ($1, '12-40', 'FICT 040') RETURNING id", [ids.ambA])).rows[0].id;
  // L'équipage change l'état en un geste ; valeurs fermées ; seulement pour une unité de son organisation
  let r = await appel('para', 'POST', `/secours/unites/${ids.u4}/etat`, { etat: 'en_route' });
  assert.strictEqual(r.statut, 200, JSON.stringify(r.corps)); assert.deepStrictEqual([r.corps.etat, r.corps.destination_id, r.corps.source], ['en_route', null, 'equipage']);
  const fiche = await appel('ccs', 'GET', `/secours/vehicules/${ids.u4}`);
  assert.strictEqual(fiche.statut, 200);
  assert.strictEqual(fiche.corps.vehicule.id, ids.u4);
  assert.strictEqual(fiche.corps.etats[0].etat, 'en_route');
  assert.strictEqual((await appel('paraB', 'GET', `/secours/vehicules/${ids.u4}`)).statut, 404);
  assert.strictEqual((await appel('para', 'POST', `/secours/unites/${ids.u4}/etat`, { etat: 'perdu' })).corps.code, 'etat_vehicule_invalide');
  assert.strictEqual((await appel('paraB', 'POST', `/secours/unites/${ids.u4}/etat`, { etat: 'hors_service' })).statut, 404);
  assert.strictEqual((await appel('ccs', 'POST', `/secours/unites/${ids.u4}/etat`, { etat: 'disponible' })).statut, 403, 'le CCS n’agit pas');
  assert.strictEqual((await appel('tremblay', 'GET', '/secours/vehicules')).statut, 403);
  r = await appel('para', 'POST', `/secours/unites/${ids.u4}/etat`, { etat: 'sur_place' }); assert.strictEqual(r.corps.etat, 'sur_place');
  // Le CCS voit les véhicules de sa région (toutes entreprises), unité, plaque, état, heure ; aucune donnée de patient
  const ccs = (await appel('ccs', 'GET', '/secours/vehicules')).corps;
  const v4 = ccs.find((v) => v.id === ids.u4);
  assert.deepStrictEqual([v4.numero, v4.plaque, v4.organisation, v4.etat], ['12-40', 'FICT 040', 'Ambulances fictives A', 'sur_place']); assert.ok(v4.modifie_le);
  assert.ok(ccs.some((v) => v.numero === '20-01'), 'autre entreprise de la région');
  assert.deepStrictEqual(Object.keys(v4).sort(), ['destination', 'destination_id', 'etat', 'id', 'mission', 'modifie_le', 'numero', 'organisation', 'plaque', 'position', 'source', 'type_vehicule', 'version']);
  // Une entreprise ne voit que ses véhicules
  assert.ok(!(await appel('paraB', 'GET', '/secours/vehicules')).corps.some((v) => v.id === ids.u4));
  // Préalerte envoyée : « Transport vers l'hôpital » ; arrivée confirmée par l'hôpital : « À l'hôpital »
  const pa = (await appel('para', 'POST', '/secours/prealertes', { unite_id: ids.u4, destination_id: ids.mb, priorite: 'urgente', categorie: 'cardiaque', delai_min: 9 })).corps;
  let v = (await appel('ccs', 'GET', '/secours/vehicules')).corps.find((x) => x.id === ids.u4);
  assert.deepStrictEqual([v.etat, v.destination, v.source], ['transport_hopital', 'Hôpital Mont-Bellevue', 'prealerte']);
  r = await action('tremblay', pa, { etablissement_id: ids.mb, action: 'confirmer_vehicule', unite_numero: '12-40' });
  assert.strictEqual(r.corps.correspond, true);
  v = (await appel('ccs', 'GET', '/secours/vehicules')).corps.find((x) => x.id === ids.u4);
  assert.deepStrictEqual([v.etat, v.destination, v.source], ['a_l_hopital', 'Hôpital Mont-Bellevue', 'arrivee_confirmee']);
  assert.strictEqual((await action('tremblay', pa, { etablissement_id: ids.mb, action: 'confirmer_remise' })).statut, 200);
  // Patient reçu par l'urgence : l'ambulance redevient disponible d'elle-même, sans destination, partout
  v = (await appel('ccs', 'GET', '/secours/vehicules')).corps.find((x) => x.id === ids.u4);
  assert.deepStrictEqual([v.etat, v.destination, v.source, v.mission], ['disponible', null, 'remise', null]);
  // Historique immuable
  const h = (await pool.query('SELECT etat, source FROM etat_vehicule_evenements WHERE unite_id = $1 ORDER BY id', [ids.u4])).rows;
  assert.deepStrictEqual(h.map((x) => x.etat), ['en_route', 'sur_place', 'transport_hopital', 'a_l_hopital', 'disponible']);
  await assert.rejects(pool.query('DELETE FROM etat_vehicule_evenements'));
  // Retour en service : la destination n'est pas gardée
  r = await appel('para', 'POST', `/secours/unites/${ids.u4}/etat`, { etat: 'disponible' }); assert.deepStrictEqual([r.corps.etat, r.corps.destination_id], ['disponible', null]);
});

test('hébergement : urgences proches (capacités globales), type d’urgence et hôpital souhaité à titre d’information, suivi du transport de SES résidents', async () => {
  const ch = (await pool.query("SELECT id FROM etablissements WHERE code = 'CH-T1'")).rows[0].id;
  // Urgences proches : hôpitaux de la région, civières libres, statut déclaré, services ouverts, soins intensifs ; jamais de patient
  const up = await appel('ch', 'GET', `/urgences-proches?etablissement_id=${ch}`);
  assert.strictEqual(up.statut, 200, JSON.stringify(up.corps));
  const mb = up.corps.find((x) => x.id === ids.mb);
  assert.ok(mb && typeof mb.urgence.civieres_libres === 'number' && mb.distance_km != null);
  assert.deepStrictEqual(Object.keys(mb).sort(), ['chrono', 'distance_km', 'id', 'latitude', 'liaison_secours', 'longitude', 'nom', 'rang', 'services_ouverts', 'soins_intensifs', 'source_distance', 'statut_declare', 'temps_min', 'urgence', 'ville']);
  assert.ok(!/patient_ref|P-\d{5}|R-\d{5}/.test(JSON.stringify(up.corps)), 'aucune référence de patient');
  assert.strictEqual((await appel('tremblay', 'GET', `/urgences-proches?etablissement_id=${ids.mb}`)).statut, 403, 'réservé à l’hébergement');
  assert.strictEqual((await appel('ch', 'GET', `/urgences-proches?etablissement_id=${ids.mb}`)).statut, 403, 'pas pour un autre établissement');
  // Demande de transport : type d'urgence et hôpital souhaité, en liste fermée et dans la région
  const r0 = (await pool.query(`INSERT INTO residents (etablissement_id, reference, prenom, nom, date_naissance, statut) VALUES ($1, 'R-90010', 'Prénom', 'Fictif-Dix', '1941-03-03', 'present') RETURNING id`, [ch])).rows[0].id;
  const co = (await pool.query(`INSERT INTO coordinations (numero, type, resident_id, resident_ref, origine_id, destination_id, statut)
    VALUES ('CO-90010', 'hospitalisation', $1, 'R-90010', $2, $3, 'envoyee') RETURNING id`, [r0, ch, ids.mb])).rows[0].id;
  assert.strictEqual((await appel('ch', 'POST', `/coordinations/${co}/transport`, { organisation_id: ids.ambA, categorie: 'diagnostic libre' })).statut, 400);
  assert.strictEqual((await appel('ch', 'POST', `/coordinations/${co}/transport`, { organisation_id: ids.ambA, hopital_prefere_id: 999999 })).corps.code, 'hopital_introuvable');
  const dt = (await appel('ch', 'POST', `/coordinations/${co}/transport`, { organisation_id: ids.ambA, categorie: 'cardiaque', hopital_prefere_id: ids.sl })).corps;
  assert.ok(dt.id, JSON.stringify(dt));
  assert.strictEqual((await appel('ccs', 'POST', `/secours/transports/${dt.id}/action`, { action: 'affecter_ccs', unite_id: ids.u4 })).statut, 200);
  const vue = (await appel('para', 'GET', '/secours/transports')).corps.find((x) => x.id === dt.id);
  assert.deepStrictEqual([vue.categorie_urgence, vue.hopital_prefere, vue.destination], ['cardiaque', 'CHU Saint-Laurent', 'Hôpital Mont-Bellevue']);
  for (const a of [{ action: 'accepter', unite_id: ids.u4 }, { action: 'en_route' }, { action: 'pris_en_charge' }]) assert.strictEqual((await appel('para', 'POST', `/secours/transports/${dt.id}/action`, a)).statut, 200);
  // L'équipage décide : préalerte vers un autre hôpital que celui de la coordination, inscrite à l'historique du transport
  const pa = await appel('para', 'POST', '/secours/prealertes', { unite_id: ids.u4, destination_id: ids.sl, priorite: 'urgente', categorie: 'cardiaque', delai_min: 14, demande_transport_id: dt.id });
  assert.strictEqual(pa.statut, 200, JSON.stringify(pa.corps));
  // Le CHSLD suit SON transport : unité, plaque, état du véhicule, hôpital, heure prévue, puis arrivée confirmée
  let suivi = (await appel('ch', 'GET', `/transports?etablissement_id=${ch}`)).corps;
  let d = suivi.find((x) => x.id === dt.id);
  assert.deepStrictEqual([d.unite, d.plaque, d.etat_vehicule, d.prealerte.destination, d.prealerte.destination_id], ['12-40', 'FICT 040', 'transport_hopital', 'CHU Saint-Laurent', ids.sl]);
  assert.ok(d.prealerte.heure_prevue && !d.prealerte.arrivee_confirmee_le);
  assert.ok(suivi.every((x) => x.origine_id === ch || x.destination_id === ch), 'seulement ses transports');
  assert.ok(!JSON.stringify(suivi).includes('Fictif'), 'aucune identité');
  assert.ok(!('priorite' in d.prealerte) && !('categorie' in d.prealerte), 'aucune donnée de l’intervention');
  const f = (await appel('ch', 'GET', `/transports/${dt.id}?etablissement_id=${ch}`)).corps;
  assert.deepStrictEqual(f.evenements.find((e) => e.type === 'prealerte').detail.autre_destination, true);
  await action('bouchard', pa.corps, { etablissement_id: ids.sl, action: 'confirmer_vehicule', unite_numero: '12-40' });
  d = (await appel('ch', 'GET', `/transports?etablissement_id=${ch}`)).corps.find((x) => x.id === dt.id);
  assert.deepStrictEqual([d.etat_vehicule, Boolean(d.prealerte.arrivee_confirmee_le)], ['a_l_hopital', true]);
  // Changement de destination : le suivi du transport suit la nouvelle préalerte
  await action('bouchard', pa.corps, { etablissement_id: ids.sl, action: 'confirmer_remise' });
});

test('parcours final : demande du CCS, confirmation rapide qui ne bloque jamais, civière réservée, arrivée et installation, profil en démo seulement', async () => {
  const rs = require('../src/reservations');
  const u5 = (await pool.query("INSERT INTO unites_secours (organisation_id, numero, plaque) VALUES ($1, '12-50', 'FICT 050') RETURNING id", [ids.ambA])).rows[0].id;
  const u6 = (await pool.query("INSERT INTO unites_secours (organisation_id, numero, plaque) VALUES ($1, '12-60', 'FICT 060') RETURNING id", [ids.ambA])).rows[0].id;
  await pool.query("INSERT INTO civieres (etablissement_id, code) VALUES ($1, 'RES-1'), ($1, 'RES-2')", [ids.sl]);
  // Profil minimal : refusé hors démonstration
  const profil = { tranche_age: '80+', sexe: 'F', signes: ['chute', 'douleur_thoracique'] };
  assert.strictEqual((await appel('ccs', 'POST', '/secours/prealertes', { unite_id: u5, destination_id: ids.sl, priorite: 'urgente', categorie: 'cardiaque', delai_min: 12, profil })).corps.code, 'profil_reserve_demo');
  const avant = process.env.ARRIMO_ENV; process.env.ARRIMO_ENV = 'demo';
  let pa;
  try {
    assert.strictEqual((await appel('ccs', 'POST', '/secours/prealertes', { unite_id: u5, destination_id: ids.sl, priorite: 'urgente', categorie: 'cardiaque', profil: { signes: ['texte libre'] } })).statut, 400, 'listes fermées');
    // Le CCS envoie la demande pour une unité de sa région (jamais d'une autre région)
    const r = await appel('ccs', 'POST', '/secours/prealertes', { unite_id: u5, destination_id: ids.sl, priorite: 'urgente', categorie: 'cardiaque', delai_min: 12, profil });
    assert.strictEqual(r.statut, 200, JSON.stringify(r.corps)); pa = r.corps;
  } finally { if (avant == null) delete process.env.ARRIMO_ENV; else process.env.ARRIMO_ENV = avant; }
  // L'hôpital voit le profil (listes fermées) et la demande en attente ; l'ambulance et le CCS voient la confirmation, jamais le profil
  let h = (await appel('bouchard', 'GET', `/secours/prealertes?etablissement_id=${ids.sl}`)).corps.prealertes.find((x) => x.id === pa.id);
  assert.deepStrictEqual(h.profil, { tranche_age: '80+', sexe: 'F', signes: ['chute', 'douleur_thoracique'] });
  assert.strictEqual(h.confirmation.statut, 'en_attente'); assert.strictEqual(h.confirmation.delai_s, 60);
  const vueAmb = (await appel('para', 'GET', '/secours/prealertes')).corps.prealertes.find((x) => x.id === pa.id);
  assert.ok(vueAmb.confirmation && !vueAmb.profil, 'profil réservé à l’hôpital');
  assert.ok(!(await pool.query("SELECT 1 FROM journal WHERE detail ILIKE '%80+%' OR detail ILIKE '%chute%'")).rowCount, 'aucun profil au journal');
  // Réorienter exige un motif ; accepter réserve une civière, qui ne peut être donnée à un autre patient
  assert.strictEqual((await appel('bouchard', 'POST', `/secours/prealertes/${pa.id}/reponse`, { etablissement_id: ids.sl, reponse: 'reorienter' })).corps.code, 'motif_requis_reorientation');
  let rep = await appel('bouchard', 'POST', `/secours/prealertes/${pa.id}/reponse`, { etablissement_id: ids.sl, reponse: 'accepter' });
  assert.strictEqual(rep.corps.statut, 'acceptee'); assert.ok(rep.corps.delai_reponse_s >= 0);
  h = (await appel('bouchard', 'GET', `/secours/prealertes?etablissement_id=${ids.sl}`)).corps.prealertes.find((x) => x.id === pa.id);
  assert.strictEqual(h.reservation.statut, 'reservee'); const civ = h.reservation.civiere_id;
  const civCode = h.reservation.civiere;
  const autre = await appel('bouchard', 'POST', `/civieres/${civ}/action`, { action: 'placer', patient_ref: 'P-77777' });
  assert.strictEqual(autre.corps.code, 'civiere_reservee', JSON.stringify(autre.corps));
  assert.strictEqual((await appel('bouchard', 'POST', `/secours/prealertes/${pa.id}/reponse`, { etablissement_id: ids.sl, reponse: 'accepter' })).corps.code, 'confirmation_close');
  // Sans réponse dans le délai : acceptée, transport poursuivi, civière réservée
  const pb = (await appel('para', 'POST', '/secours/prealertes', { unite_id: u6, destination_id: ids.sl, priorite: 'non_urgente', categorie: 'medicale', delai_min: 20 })).corps;
  await pool.query("UPDATE prealerte_confirmations SET echeance = now() - interval '1 second' WHERE prealerte_id = $1", [pb.id]);
  assert.ok(await rs.echeances(pool) >= 1);
  const vb = (await appel('ccs', 'GET', '/secours/prealertes')).corps.prealertes.find((x) => x.id === pb.id);
  assert.deepStrictEqual([vb.confirmation.statut, vb.reservation.statut], ['sans_reponse', 'reservee']);
  assert.notStrictEqual(vb.reservation.civiere_id, civ, 'deux réservations, deux civières');
  // Réorienter après coup : la réservation est libérée et OG propose une autre urgence ; rien n'est bloqué
  rep = await appel('bouchard', 'POST', `/secours/prealertes/${pb.id}/reponse`, { etablissement_id: ids.sl, reponse: 'reorienter', motif: 'scanner_indisponible' });
  assert.deepStrictEqual([rep.corps.statut, rep.corps.motif], ['reorientee', 'scanner_indisponible']);
  await appel('para', 'POST', `/secours/unites/${u6}/position`, { latitude: 45.45, longitude: -73.6 });
  const alt = (await appel('para', 'GET', `/secours/prealertes/${pb.id}/alternative`)).corps;
  assert.ok(alt.urgences.every((x) => x.id !== ids.sl)); assert.strictEqual(alt.og.id, ids.mb);
  assert.ok((await pool.query("SELECT 1 FROM journal WHERE action = 'Préalerte réorientée' AND detail LIKE $1", [`${pb.numero}%scanner_indisponible`])).rowCount, 'motif et délai au journal');
  // Priorité immédiate : aucune attente, hôpital averti, civière réservée aussitôt
  await action('para', pb, { action: 'annuler' });
  const pc = (await appel('para', 'POST', '/secours/prealertes', { unite_id: u6, destination_id: ids.mb, priorite: 'immediate', categorie: 'traumatologie', delai_min: 5 })).corps;
  const vc = (await appel('tremblay', 'GET', `/secours/prealertes?etablissement_id=${ids.mb}`)).corps.prealertes.find((x) => x.id === pc.id);
  assert.strictEqual(vc.confirmation.statut, 'avertie'); assert.ok(['reservee', 'sans_civiere'].includes(vc.reservation.statut));
  // Arrivée : bon véhicule, patient installé sur la civière réservée (référence patient), puis la civière est occupée
  await action('bouchard', pa, { etablissement_id: ids.sl, action: 'confirmer_vehicule', unite_numero: '12-50' });
  const inst = await appel('bouchard', 'POST', `/secours/prealertes/${pa.id}/installer`, { etablissement_id: ids.sl, patient_ref: 'P-50001' });
  assert.strictEqual(inst.statut, 200, JSON.stringify(inst.corps)); assert.deepStrictEqual([inst.corps.civiere, inst.corps.patient_ref], [civCode, 'P-50001']);
  assert.strictEqual((await pool.query('SELECT etat FROM civieres WHERE id = $1', [civ])).rows[0].etat, 'occupee');
  const hist = (await appel('bouchard', 'GET', `/secours/prealertes/${pa.id}?etablissement_id=${ids.sl}`)).corps.evenements.map((e) => e.type);
  for (const t of ['envoyee', 'acceptee_hopital', 'civiere_reservee', 'patient_installe']) assert.ok(hist.includes(t), t);
  // Flux en direct : réservé aux comptes connectés
  assert.strictEqual((await fetch(`${base}/api/flux`)).status, 204, 'sans session : rien n’est diffusé');
});

test('Arrimo Connect v1 (parcours final) : état des véhicules reçu, disponibilité renvoyée, confirmation lue ; webhooks des confirmations', async () => {
  const cx = require('../src/connect');
  const cleAvant = process.env.ARRIMO_MFA_ENCRYPTION_KEY; process.env.ARRIMO_MFA_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64');
  try {
    const sys = await cx.creerConnecteurSecours(pool, ids.ambA, 'Logiciel ambulancier fictif (parcours final)');
    const sysCcs = await cx.creerConnecteurSecours(pool, ids.ccs, 'Logiciel de répartition fictif (parcours final)');
    const connect = async (s0, methode, chemin, corps) => {
      const brut = corps ? JSON.stringify(corps) : ''; const h = Date.now();
      const r = await fetch(`${base}/api${chemin}`, { method: methode, headers: { 'Content-Type': 'application/json', 'X-Arrimo-Cle': s0.cle, 'X-Arrimo-Horodatage': String(h),
        'X-Arrimo-Signature': cx.signer(s0.secret, h, methode, `/api${chemin.split('?')[0]}`, brut) }, body: corps ? brut : undefined });
      return { statut: r.status, corps: await r.json().catch(() => null) };
    };
    let r = await connect(sys, 'POST', '/connect/v1/unites/12-40/etat', { etat: 'en_route' });
    assert.strictEqual(r.statut, 200, JSON.stringify(r.corps)); assert.strictEqual(r.corps.etat, 'en_route');
    assert.strictEqual((await connect(sysCcs, 'POST', '/connect/v1/unites/12-40/etat', { etat: 'disponible' })).statut, 403, 'le CCS n’agit pas sur les unités');
    r = await connect(sysCcs, 'GET', '/connect/v1/vehicules');
    assert.ok(r.corps.some((v) => v.numero === '12-40' && v.etat === 'en_route'), JSON.stringify(r.corps).slice(0, 200));
    await appel('para', 'POST', `/secours/unites/${ids.u4}/position`, { latitude: 45.40, longitude: -71.89 });
    r = await connect(sys, 'GET', '/connect/v1/disponibilite?unite_numero=12-40');
    assert.strictEqual(r.statut, 200, JSON.stringify(r.corps)); assert.ok(r.corps.urgences.length && 'og' in r.corps);
    r = await connect(sysCcs, 'GET', '/connect/v1/disponibilite?latitude=45.40&longitude=-71.89');
    assert.ok(r.corps.urgences.every((h) => 'civieres_libres' in (h.urgence || { civieres_libres: null })));
    // Webhook abonné aux préalertes : la confirmation de l'hôpital y est poussée (sans profil)
    await pool.query("INSERT INTO webhooks (organisation_id, nom, url, secret, evenements) VALUES ($1, 'Fictif', 'https://exemple.invalid/h', 'x', '{prealerte}')", [ids.ambA]);
    // Le transport du test précédent occupe encore 12-40 : terminé ici, sinon la nouvelle préalerte est refusée (véhicule engagé)
    await pool.query("UPDATE demandes_transport SET statut = 'arrivee', arrivee_le = now() WHERE unite_id = $1 AND statut IN ('acceptee', 'en_route', 'pris_en_charge')", [ids.u4]);
    await pool.query("UPDATE prealertes SET statut = 'annulee' WHERE unite_id = $1 AND statut NOT IN ('cloturee', 'annulee', 'remplacee')", [ids.u4]);
    const pa = await connect(sys, 'POST', '/connect/v1/prealertes', { unite_numero: '12-40', destination_id: ids.mb, priorite: 'urgente', categorie: 'medicale', delai_min: 10, cle_envoi: 'connect-final-0001' });
    assert.strictEqual(pa.statut, 200, JSON.stringify(pa.corps));
    await appel('tremblay', 'POST', `/secours/prealertes/${pa.corps.id}/reponse`, { etablissement_id: ids.mb, reponse: 'accepter' });
    r = await connect(sys, 'GET', `/connect/v1/prealertes/${pa.corps.numero}/confirmation`);
    assert.strictEqual(r.corps.confirmation.statut, 'acceptee');
    const ev = (await pool.query("SELECT evenement FROM webhook_livraisons WHERE charge->>'numero' = $1 ORDER BY id", [pa.corps.numero])).rows.map((x) => x.evenement);
    assert.ok(ev.includes('prealerte.acceptee') && (ev.includes('prealerte.civiere_reservee') || ev.includes('prealerte.sans_civiere')), ev.join(','));
  } finally { if (cleAvant === undefined) delete process.env.ARRIMO_MFA_ENCRYPTION_KEY; else process.env.ARRIMO_MFA_ENCRYPTION_KEY = cleAvant; }
});

test('SH et connexions externes : organisation de secours et profils, modules un par un, FHIR R4, HL7 v2, webhooks signés ; client par client, secrets remis, révocables', async () => {
  const http = require('node:http');
  const avant = { cle: process.env.SH_API_KEY, local: process.env.ARRIMO_WEBHOOKS_LOCAL };
  process.env.SH_API_KEY = 'cle-sh-connexions-0123456789'; process.env.ARRIMO_WEBHOOKS_LOCAL = '1';
  test.after(() => { for (const [k, v] of [['SH_API_KEY', avant.cle], ['ARRIMO_WEBHOOKS_LOCAL', avant.local]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  const sh = async (methode, chemin, corps) => {
    const r = await fetch(`${base}/api${chemin}`, { method: methode, headers: { 'Content-Type': 'application/json', 'X-SH-Key': process.env.SH_API_KEY }, body: corps ? JSON.stringify({ par: 'admin@sh.exemple', ...corps }) : undefined });
    return { statut: r.status, corps: await r.json().catch(() => null) };
  };
  const mails = []; const cm = require('../src/courriel'); cm.definirTransport(async (m) => { mails.push(m); });
  const remise = async () => (await appel(null, 'POST', '/remise', { jeton: mails.at(-1).texte.match(/\/remise#([A-Za-z0-9_-]+)/)[1] })).corps;
  try {
    // 1. Client de type Urgences-santé créé depuis SH : un seul modèle, deux profils activés un par un
    let r = await sh('POST', '/sh/organisations-secours', { code: 'US-SH', nom: 'Urgences-santé fictive (SH)', type_etablissement: 'urgences_sante', config_id: ids.cfg, profils_choix: { profil_ccs: true, profil_ambulance: false } });
    assert.strictEqual(r.statut, 200, JSON.stringify(r.corps)); assert.deepStrictEqual([r.corps.type, r.corps.profils, r.corps.actif], ['urgences_sante', ['ccs'], false]);
    assert.strictEqual((await sh('POST', '/sh/organisations-secours', { code: 'X2', nom: 'Type établissement', type_etablissement: 'hopital', config_id: ids.cfg })).corps.code, 'organisation_invalide');
    assert.strictEqual((await sh('PUT', '/sh/organisations-secours/US-SH', { actif: false })).corps.code, 'motif_desactivation');
    r = await sh('PUT', '/sh/organisations-secours/US-SH', { profils_choix: { profil_ccs: true, profil_ambulance: true }, actif: true });
    assert.deepStrictEqual([r.corps.profils, r.corps.actif], [['ccs', 'ambulance'], true]);
    assert.ok((await sh('GET', '/sh/organisations-secours')).corps.some((o) => o.code === 'US-SH'));
    assert.strictEqual((await fetch(`${base}/api/sh/organisations-secours`)).status, 401, 'clé SH exigée');
    // 2. Modules un par un sur un établissement relié (Liaison Secours, Liaison Établissements)
    r = await sh('PUT', '/sh/etablissements/LM', { modules_choix: { liaison_secours: true, transport_ambulancier: true } });
    assert.strictEqual(r.statut, 200, JSON.stringify(r.corps));
    let mods = (await pool.query("SELECT modules FROM etablissements WHERE code = 'LM'")).rows[0].modules;
    assert.deepStrictEqual([mods.liaison_secours, mods.transport_ambulancier], [true, true]);
    await sh('PUT', '/sh/etablissements/LM', { modules_choix: { liaison_secours: false } });
    mods = (await pool.query("SELECT modules FROM etablissements WHERE code = 'LM'")).rows[0].modules;
    assert.ok(!('liaison_secours' in mods) && mods.transport_ambulancier === true);
    assert.strictEqual((await sh('PUT', '/sh/etablissements/LM', { modules_choix: { profil_ccs: true } })).corps.code, 'module_invalide', 'un profil de secours n’est pas un module d’établissement');
    // 3. FHIR R4 : portée activée pour MB seulement ; données de MB seulement ; jamais de Patient
    assert.strictEqual((await sh('POST', '/sh/connexions/MB', { genre: 'fhir', nom: 'Dossier hospitalier fictif' })).corps.code, 'courriel_technique_requis');
    r = await sh('POST', '/sh/connexions/MB', { genre: 'fhir', nom: 'Dossier hospitalier fictif', courriel_technique: 'it@mb.exemple' });
    assert.strictEqual(r.statut, 200, JSON.stringify(r.corps)); assert.ok(!JSON.stringify(r.corps).includes('arr_'));
    const cleFhir = (await remise()).cle;
    const fhir = async (chemin, cle = cleFhir) => { const x = await fetch(`${base}/api/fhir/r4${chemin}`, { headers: { Authorization: `Bearer ${cle}` } }); return { statut: x.status, type: x.headers.get('content-type'), corps: await x.json() }; };
    assert.strictEqual((await fetch(`${base}/api/fhir/r4/metadata`)).status, 200);
    let f = await fhir('/Location');
    assert.strictEqual(f.statut, 200); assert.match(f.type, /fhir\+json/); assert.ok(f.corps.total > 0 && f.corps.entry.every((e) => e.resource.managingOrganization.reference === 'Organization/MB'));
    assert.strictEqual((await fhir('/Organization/SL')).statut, 404, 'jamais un autre établissement');
    f = await fhir('/Encounter');
    assert.ok(f.corps.entry.every((e) => !e.resource.subject && e.resource.class.code === 'EMER'));
    assert.ok(f.corps.entry.some((e) => /^PA-/.test(e.resource.id)));
    assert.notStrictEqual((await fhir('/Patient')).statut, 200, 'aucune ressource Patient');
    assert.strictEqual((await appel(null, 'POST', '/connecteurs/evenements', { identifiant: 'x', evenement: 'conge', lit: 'MED-201' }, { 'X-Connecteur-Key': cleFhir })).statut, 403, 'portée FHIR seulement');
    // 4. HL7 v2 brut : lit libre de MB occupé par A01 ; nom ignoré ; idempotent ; accusé HL7
    await sh('POST', '/sh/connexions/MB', { genre: 'hl7v2', nom: 'Moteur d’interface fictif', courriel_technique: 'it@mb.exemple' });
    const cleHl7 = (await remise()).cle;
    const lit = (await pool.query("SELECT code FROM lits WHERE etablissement_id = $1 AND etat = 'libre' ORDER BY code LIMIT 1", [ids.mb])).rows[0].code;
    const msg = `MSH|^~\\&|SIH|MB|ARRIMO|ARRIMO|20261112103000||ADT^A01|CTRL-0001|P|2.5\rEVN|A01|20261112103000\rPID|1||P-88001^^^MB||NomFictif^PrenomFictif||19500101\rPV1|1|I|MED^201^${lit}`;
    const hl7 = async (texte, cle = cleHl7) => { const x = await fetch(`${base}/api/connecteurs/hl7v2`, { method: 'POST', headers: { 'Content-Type': 'application/hl7-v2', 'X-Connecteur-Key': cle }, body: texte }); return { statut: x.status, texte: await x.text() }; };
    let h = await hl7(msg);
    assert.strictEqual(h.statut, 200, h.texte); assert.match(h.texte, /MSA\|AA\|CTRL-0001/);
    assert.deepStrictEqual((await pool.query('SELECT etat, patient_ref FROM lits WHERE etablissement_id = $1 AND code = $2', [ids.mb, lit])).rows[0], { etat: 'occupe', patient_ref: 'P-88001' });
    assert.match((await hl7(msg)).texte, /MSA\|AA\|CTRL-0001\|deja_recu/);
    const traces = JSON.stringify((await pool.query("SELECT * FROM messages_connecteur")).rows) + JSON.stringify((await pool.query("SELECT detail FROM journal WHERE detail IS NOT NULL")).rows);
    assert.ok(!traces.includes('NomFictif') && !traces.includes('PrenomFictif') && !traces.includes('19500101'), 'aucune identité conservée');
    assert.match((await hl7(msg.replace('ADT^A01', 'ADT^A28').replace('CTRL-0001', 'CTRL-0002'))).texte, /MSA\|AE\|CTRL-0002\|hl7_evenement_non_pris_en_charge/);
    assert.strictEqual((await hl7(msg, cleFhir)).statut, 403, 'portée HL7 v2 requise');
    // 5. Webhooks signés : événements du client seulement, signature vérifiable, nouvelles tentatives, révocation
    const recus = []; let repondre = 200;
    const srv = http.createServer((q, s) => { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => { recus.push({ h: q.headers, b }); s.writeHead(repondre); s.end(); }); });
    await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
    test.after(() => srv.close());
    assert.strictEqual((await sh('POST', '/sh/connexions/MB', { genre: 'webhook', url: 'http://10.0.0.5/x', courriel_technique: 'it@mb.exemple' })).corps.code, 'webhook_url_invalide');
    r = await sh('POST', '/sh/connexions/MB', { genre: 'webhook', nom: 'SIH fictif', url: `http://127.0.0.1:${srv.address().port}/arrimo`, evenements: ['prealerte'], courriel_technique: 'it@mb.exemple' });
    assert.strictEqual(r.statut, 200, JSON.stringify(r.corps));
    const secretWh = (await remise()).secret; const whId = r.corps.id;
    // Transports laissés en cours par les tests précédents : terminés, sinon le véhicule reste réellement engagé (refus attendu)
    await pool.query("UPDATE demandes_transport SET statut = 'arrivee', arrivee_le = now() WHERE unite_id = ANY($1) AND statut IN ('acceptee', 'en_route', 'pris_en_charge')", [[ids.u1, ids.u2]]);
    await pool.query("UPDATE prealertes SET statut = 'annulee' WHERE unite_id = $1 AND statut NOT IN ('cloturee', 'annulee', 'remplacee')", [ids.u1]);
    const pa = (await appel('para', 'POST', '/secours/prealertes', { unite_id: ids.u1, destination_id: ids.mb, priorite: 'urgente', categorie: 'cardiaque', delai_min: 9 })).corps;
    // Une préalerte vers un autre hôpital n'est pas envoyée à MB
    await pool.query("UPDATE prealertes SET statut = 'annulee' WHERE unite_id = $1 AND statut NOT IN ('cloturee', 'annulee', 'remplacee')", [ids.u2]);
    await appel('para', 'POST', '/secours/prealertes', { unite_id: ids.u2, destination_id: ids.sl, priorite: 'urgente', categorie: 'cardiaque' });
    const wh = require('../src/webhooks');
    let env = await wh.envoyer(pool);
    assert.strictEqual(recus.length, 1, JSON.stringify(env));
    const { h: entetes, b: corps } = recus[0];
    assert.strictEqual(entetes['x-arrimo-signature'], wh.signer(secretWh, entetes['x-arrimo-horodatage'], corps));
    const charge = JSON.parse(corps);
    assert.deepStrictEqual([charge.evenement, charge.numero, charge.priorite], ['prealerte.envoyee', pa.numero, 'urgente']);
    assert.ok(!('patient' in charge) && !corps.includes('Fictif'));
    // Système du client en panne : nouvelles tentatives, puis abandon visible
    repondre = 503;
    await appel('tremblay', 'POST', `/secours/prealertes/${pa.id}/action`, { etablissement_id: ids.mb, action: 'prendre_en_compte' });
    await wh.envoyer(pool);
    let l = (await pool.query("SELECT statut, tentatives, derniere_erreur FROM webhook_livraisons WHERE webhook_id = $1 AND evenement = 'prealerte.prendre_en_compte'", [whId])).rows[0];
    assert.deepStrictEqual([l.statut, l.tentatives, l.derniere_erreur], ['a_envoyer', 1, 'HTTP 503']);
    // Révocation : plus rien n'est envoyé
    const liste = (await sh('GET', '/sh/connexions/MB')).corps;
    assert.ok(liste.connexions.some((x) => x.genre === 'webhook' && x.en_attente === 1) && !JSON.stringify(liste).includes(secretWh));
    r = await sh('POST', `/sh/connexions/MB/webhook/${whId}/revoquer`, {});
    assert.strictEqual(r.corps.actif, false);
    l = (await pool.query("SELECT statut FROM webhook_livraisons WHERE webhook_id = $1 AND evenement = 'prealerte.prendre_en_compte'", [whId])).rows[0];
    assert.strictEqual(l.statut, 'abandonnee');
    // Révocation de la portée FHIR : la clé ne lit plus rien ; journal d'administration
    const fhirId = liste.connexions.find((x) => x.genre === 'connecteur' && x.portees.includes('fhir')).id;
    await sh('POST', `/sh/connexions/MB/connecteur/${fhirId}/revoquer`, {});
    assert.strictEqual((await fhir('/Location')).statut, 401);
    const j = (await pool.query("SELECT action FROM journal_admin WHERE action LIKE 'Connexion%'")).rows.map((x) => x.action);
    assert.ok(j.filter((x) => x === 'Connexion activée').length >= 3 && j.includes('Connexion désactivée'));
    assert.strictEqual((await sh('POST', '/sh/connexions/MB/connecteur/999999/revoquer', {})).statut, 404);
    assert.strictEqual((await sh('POST', '/sh/connexions/US-SH', { genre: 'fhir', courriel_technique: 'it@us.exemple' })).corps.code, 'connexion_genre_invalide', 'FHIR : établissements seulement');
  } finally { cm.definirTransport(null); }
});

test('intégration : page publique et réponse d’OG sur le DSN (complément, jamais remplacement ; aucune connexion réelle revendiquée)', async () => {
  const p = await fetch(`${base}/integration`);
  assert.strictEqual(p.status, 200); const html = await p.text();
  assert.match(html, /ne remplace pas/); assert.match(html, /Dossier santé numérique/); assert.match(html, /FHIR R4/);
  const og = (await appel('tremblay', 'POST', '/assistant', { etablissement_id: ids.mb, question: 'Comment Arrimo peut-il s’arrimer au DSN de notre clinique ?' })).corps;
  assert.deepStrictEqual(og.intentions, ['integration']); assert.match(og.reponse, /ne remplace pas vos systèmes/); assert.match(og.reponse, /seulement après autorisation/);
  // Les questions sur la réintégration d'un résident ne sont pas captées
  const autre = (await appel('tremblay', 'POST', '/assistant', { etablissement_id: ids.mb, question: 'Combien de lits libres en médecine ?' })).corps;
  assert.ok(!(autre.intentions || []).includes('integration'));
});

test('mission proposée par le CCS : Arrimo transmet, le CCS décide, l’équipage accepte ou refuse ; même statut partout ; position en « Disponible », jamais hors service', async () => {
  const u7 = (await pool.query("INSERT INTO unites_secours (organisation_id, numero, plaque) VALUES ($1, '12-70', 'FICT 070') RETURNING id", [ids.ambA])).rows[0].id;
  const u8 = (await pool.query("INSERT INTO unites_secours (organisation_id, numero, plaque) VALUES ($1, '12-80', 'FICT 080') RETURNING id", [ids.ambA])).rows[0].id;
  const vu = async (id) => (await appel('ccs', 'GET', '/secours/vehicules')).corps.find((x) => x.id === id);
  // Position transmise en « Disponible » : visible du CCS ; hors service : jamais montrée
  await appel('para', 'POST', `/secours/unites/${u7}/position`, { latitude: 45.40, longitude: -71.89 });
  assert.ok((await vu(u7)).position, 'position d’une ambulance disponible visible du CCS');
  await appel('para', 'POST', `/secours/unites/${u8}/etat`, { etat: 'hors_service' });
  await appel('para', 'POST', `/secours/unites/${u8}/position`, { latitude: 45.41, longitude: -71.88 });
  assert.strictEqual((await vu(u8)).position, null, 'jamais la position d’une ambulance hors service');
  // Refus : rôle, données, unité non disponible
  const corps = { unite_id: u7, lieu: '120, rue des Érables, Val-des-Pins', priorite: 'urgente', categorie: 'cardiaque' };
  assert.strictEqual((await appel('para', 'POST', '/secours/missions', corps)).statut, 403, 'l’équipage ne se propose pas de mission');
  assert.strictEqual((await appel('ccs', 'POST', '/secours/missions', { ...corps, lieu: '  ' })).corps.code, 'mission_lieu_requis');
  assert.strictEqual((await appel('ccs', 'POST', '/secours/missions', { ...corps, categorie: 'douleur thoracique' })).corps.code, 'mission_invalide');
  assert.strictEqual((await appel('ccs', 'POST', '/secours/missions', { ...corps, unite_id: u8 })).corps.code, 'unite_non_disponible');
  // 1. Le CCS transmet ; une seule mission ouverte par unité
  const m = (await appel('ccs', 'POST', '/secours/missions', corps)).corps;
  assert.match(m.numero, /^MI-\d{6}$/); assert.strictEqual(m.statut, 'proposee');
  assert.strictEqual((await appel('ccs', 'POST', '/secours/missions', corps)).corps.code, 'unite_deja_sollicitee');
  let v = await vu(u7); assert.deepStrictEqual([v.etat || 'disponible', v.mission.type, v.mission.statut], ['disponible', 'mission', 'proposee']);
  // L'autre organisation ne la voit pas et ne peut pas y répondre
  assert.ok(!(await appel('paraB', 'GET', '/secours/missions')).corps.some((x) => x.id === m.id));
  assert.strictEqual((await appel('paraB', 'POST', `/secours/missions/${m.id}/action`, { action: 'accepter' })).statut, 404);
  assert.strictEqual((await appel('ccs', 'POST', `/secours/missions/${m.id}/action`, { action: 'accepter' })).corps.code, 'action_inconnue', 'le CCS ne répond pas à la place de l’équipage');
  // 2. L'équipage accepte : « En route » partout ; puis sur place
  const mAmb = (await appel('para', 'GET', '/secours/missions')).corps.find((x) => x.id === m.id);
  assert.strictEqual(mAmb.lieu, corps.lieu);
  let r = await appel('para', 'POST', `/secours/missions/${m.id}/action`, { action: 'accepter', version: mAmb.version });
  assert.strictEqual(r.corps.statut, 'acceptee');
  v = await vu(u7); assert.deepStrictEqual([v.etat, v.source, v.mission.statut], ['en_route', 'mission_ccs', 'acceptee']);
  r = await appel('para', 'POST', `/secours/missions/${m.id}/action`, { action: 'sur_place' });
  assert.strictEqual((await vu(u7)).etat, 'sur_place');
  // 3. Patient à transporter : la préalerte prolonge la mission, qui se termine ; l'état devient « Transport du patient »
  const pa = (await appel('para', 'POST', '/secours/prealertes', { unite_id: u7, destination_id: ids.mb, priorite: 'urgente', categorie: 'cardiaque', delai_min: 12 })).corps;
  assert.ok(pa.numero);
  v = await vu(u7); assert.deepStrictEqual([v.etat, v.mission.type], ['transport_hopital', 'prealerte']);
  assert.strictEqual((await pool.query('SELECT statut FROM missions_ccs WHERE id = $1', [m.id])).rows[0].statut, 'terminee');
  await appel('para', 'POST', `/secours/prealertes/${pa.id}/action`, { action: 'annuler', motif: 'autre' }).catch(() => {});
  // 4. Refus par l'équipage et annulation par le CCS : l'unité reste ou redevient disponible
  await appel('para', 'POST', `/secours/unites/${u7}/etat`, { etat: 'disponible' });
  const m2 = (await appel('ccs', 'POST', '/secours/missions', corps)).corps;
  r = await appel('para', 'POST', `/secours/missions/${m2.id}/action`, { action: 'refuser', motif: 'hors_secteur' });
  assert.deepStrictEqual([r.corps.statut, r.corps.motif_refus], ['refusee', 'hors_secteur']);
  assert.strictEqual((await vu(u7)).etat, 'disponible');
  const m3 = (await appel('ccs', 'POST', '/secours/missions', corps)).corps;
  await appel('para', 'POST', `/secours/missions/${m3.id}/action`, { action: 'accepter' });
  r = await appel('ccs', 'POST', `/secours/missions/${m3.id}/action`, { action: 'annuler' });
  assert.strictEqual(r.corps.statut, 'annulee');
  v = await vu(u7); assert.deepStrictEqual([v.etat, v.mission], ['disponible', null]);
  // Historique immuable
  await assert.rejects(pool.query('DELETE FROM mission_ccs_evenements'));
});

test('CCS : simulation isolée, affectation atomique, refus et réaffectation', async () => {
  const envAvant = process.env.ARRIMO_ENV;
  try {
    process.env.ARRIMO_ENV = 'production';
    assert.strictEqual((await appel('ccs', 'GET', '/secours/interventions-demo')).statut, 404);
    process.env.ARRIMO_ENV = 'demo';
    assert.strictEqual((await appel('para', 'POST', '/secours/interventions-demo', { scenario: 'chute' })).statut, 403);
    const appelDemo = await appel('ccs', 'POST', '/secours/interventions-demo', { scenario: 'chute' });
    assert.strictEqual(appelDemo.statut, 200);
    const id = appelDemo.corps.id;
    const unite = (await pool.query("INSERT INTO unites_secours (organisation_id, numero) VALUES ($1, 'SIM-CCS') RETURNING id", [ids.ambA])).rows[0];
    const affecter = () => appel('ccs', 'POST', `/secours/interventions-demo/${id}/affecter`, { unite_id: unite.id });
    const essais = await Promise.all([affecter(), affecter()]);
    assert.deepStrictEqual(essais.map((r) => r.statut).sort(), [200, 409]);
    const mission = essais.find((r) => r.statut === 200).corps;
    assert.strictEqual((await appel('para', 'POST', `/secours/missions/${mission.id}/action`, { action: 'refuser', motif: 'hors_secteur' })).statut, 200);
    const nouvelle = await affecter();
    assert.strictEqual(nouvelle.statut, 200);
    assert.notStrictEqual(nouvelle.corps.id, mission.id);
    const visibles = await appel('ccs', 'GET', '/secours/interventions-demo');
    assert.ok(visibles.corps.some((i) => i.id === id && i.mission === nouvelle.corps.numero));
  } finally {
    if (envAvant === undefined) delete process.env.ARRIMO_ENV;
    else process.env.ARRIMO_ENV = envAvant;
  }
});


test('capacités Secours sans origine connue : urgences visibles, distance et ETA indisponibles', async () => {
  const r = await appel('ccs', 'GET', '/secours/urgences-classees?capacites_seules=1');
  assert.strictEqual(r.statut, 200);
  assert.strictEqual(r.corps.depart, null);
  assert.strictEqual(r.corps.og, null);
  assert.ok(r.corps.urgences.length > 0);
  assert.ok(r.corps.urgences.every((h) => h.distance_km === null && h.temps_min === null));
});

test('un CCS peut consulter une mission d’un autre CCS de la région mais ne peut pas l’annuler', async () => {
  const c = (await pool.query(`INSERT INTO organisations_secours (code, nom, type, profils, config_id)
    VALUES ('CCS-SEC', 'CCS fictif secondaire', 'ccs', '{ccs}', $1) RETURNING id`, [ids.cfg])).rows[0];
  await compte('ccs.sec@demo.arrimo', 'Répartition secondaire', 'repartiteur', c.id);
  await connecter('ccsSec', 'ccs.sec@demo.arrimo');
  const un = (await pool.query("INSERT INTO unites_secours (organisation_id, numero) VALUES ($1, 'CCS-SCOP') RETURNING id", [ids.ambA])).rows[0];
  const m = await appel('ccs', 'POST', '/secours/missions',
    { unite_id: un.id, lieu: 'Point fictif', priorite: 'urgente', categorie: 'medicale' });
  assert.strictEqual(m.statut, 200);
  const l = await appel('ccsSec', 'GET', '/secours/missions');
  assert.strictEqual(l.statut, 200);
  assert.strictEqual(l.corps.find((x) => x.id === m.corps.id).peut_annuler, false);
  const url = `/secours/missions/${m.corps.id}/action`;
  const action = { action: 'annuler', version: m.corps.version };
  assert.strictEqual((await appel('ccsSec', 'POST', url, action)).statut, 404);
  assert.strictEqual((await appel('ccs', 'POST', url, action)).statut, 200);
});

test('équipage restreint : un véhicule attribué, sans accès au second véhicule de la même organisation', async () => {
  await pool.query('INSERT INTO utilisateur_unites_secours (utilisateur_id, unite_id) VALUES ($1, $2)', [ids.para, ids.u1]);
  await pool.query('UPDATE organisations_secours SET restreindre_equipages_aux_unites = true WHERE id = $1', [ids.ambA]);
  try {
    const unites = await appel('para', 'GET', '/secours/unites');
    assert.strictEqual(unites.statut, 200);
    assert.deepStrictEqual(unites.corps.map((u) => u.id), [ids.u1]);
    assert.strictEqual((await appel('para', 'GET', `/secours/vehicules/${ids.u2}`)).statut, 404);
    assert.strictEqual((await appel('para', 'POST', `/secours/unites/${ids.u2}/etat`, { etat: 'hors_service' })).statut, 404);
    assert.strictEqual((await appel('para', 'POST', '/secours/prealertes',
      { unite_id: ids.u2, destination_id: ids.mb, priorite: 'urgente', categorie: 'medicale' })).statut, 404);
    assert.strictEqual((await appel('ccs', 'GET', `/secours/vehicules/${ids.u2}`)).statut, 200);
  } finally {
    await pool.query('UPDATE organisations_secours SET restreindre_equipages_aux_unites = false WHERE id = $1', [ids.ambA]);
  }
});

test('acceptation obligatoire (refonte unifiée §6.1) : retour hôpital → CHSLD sans transport avant l’accord du CHSLD, même par l’API ; urgence non retardée', async () => {
  const TE = require('../src/types-etablissement');
  const cfgCh = await TE.configChsld(pool, (await pool.query('SELECT config_id FROM etablissements WHERE id = $1', [ids.mb])).rows[0].config_id);
  const a = (await pool.query(`INSERT INTO etablissements (code, nom, ville, adresse, latitude, longitude, config_id, partage, module_actif, type_etablissement, modules)
    VALUES ('CH-AC1', 'CHSLD AC1', 'Sherbrooke', '1, rue fictive', 45.41, -71.90, $1, 'complet', true, 'chsld', '{"transport_ambulancier": true}') RETURNING id`, [cfgCh])).rows[0].id;
  await pool.query(`UPDATE etablissements SET modules = COALESCE(modules, '{}'::jsonb) || '{"transport_ambulancier": true}' WHERE id = $1`, [ids.mb]);
  const res = (await pool.query(`INSERT INTO residents (etablissement_id, reference, prenom, nom, date_naissance, statut) VALUES ($1, 'R-90501', 'Prénom', 'Fictif', '1940-01-01', 'hospitalise') RETURNING id`, [a])).rows[0].id;
  const co = (await pool.query(`INSERT INTO coordinations (numero, type, resident_id, resident_ref, origine_id, destination_id, statut) VALUES ('CO-90501', 'retour', $1, 'R-90501', $2, $3, 'envoyee') RETURNING id`, [res, ids.mb, a])).rows[0].id;
  const r = await appel('tremblay', 'POST', `/coordinations/${co}/transport`, { organisation_id: ids.ambA });
  assert.strictEqual(r.statut, 409, JSON.stringify(r.corps)); assert.strictEqual(r.corps.code, 'acceptation_requise');
  await pool.query("UPDATE coordinations SET statut = 'acceptee' WHERE id = $1", [co]);
  const ok = await appel('tremblay', 'POST', `/coordinations/${co}/transport`, { organisation_id: ids.ambA });
  assert.strictEqual(ok.statut, 200, JSON.stringify(ok.corps));
  // Hospitalisation urgente : transport possible dès la transmission, sans attendre d'acceptation
  const coordo = await compte('coord.ac1@demo.arrimo', 'Coordination AC1', 'coordonnateur', null);
  await pool.query('INSERT INTO utilisateur_etablissements VALUES ($1, $2)', [coordo, a]); await connecter('ac1', 'coord.ac1@demo.arrimo');
  const res2 = (await pool.query(`INSERT INTO residents (etablissement_id, reference, prenom, nom, date_naissance, statut) VALUES ($1, 'R-90502', 'Prénom', 'Fictif', '1940-01-01', 'present') RETURNING id`, [a])).rows[0].id;
  const co2 = (await pool.query(`INSERT INTO coordinations (numero, type, resident_id, resident_ref, origine_id, destination_id, statut) VALUES ('CO-90502', 'hospitalisation', $1, 'R-90502', $2, $3, 'envoyee') RETURNING id`, [res2, a, ids.mb])).rows[0].id;
  assert.strictEqual((await appel('ac1', 'POST', `/coordinations/${co2}/transport`, { organisation_id: ids.ambA })).statut, 200);
});
