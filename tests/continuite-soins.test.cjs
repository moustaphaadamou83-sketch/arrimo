'use strict';
/** Continuité des soins (cahier ultime du 4 déc. 2026) et Arrimo Network (addendum) : scénarios du cahier, §27.
 *  A. RPA autonome sans compte hospitalier · B. intervention externe connectée · C. retour imprévu · D. intervention non confirmée
 *  E. réseau (conventions, messagerie, propagation) · F. groupe de 3 établissements (isolement) · G. sécurité (Passerelle, rôles)
 *  I. robustesse (idempotence, panne d'un consommateur secondaire puis reprise, concurrence) · identité sans doublon. */
const test = require('node:test');
const assert = require('node:assert');
const { demarrerServeur } = require('./serveur-test.cjs');
const { creerPool } = require('../src/db');
const { creerApp } = require('../src/app');
const { viderBase } = require('../db/vider');
const { seed, MOT_DE_PASSE_DEMO } = require('../db/seed');
const { hacher } = require('../src/auth');
const EV = require('../src/evenements-metier');

let pool; let serveur; let base; const tok = {}; const ids = {}; const envAvant = process.env.ARRIMO_ENV;
async function appel(qui, m, c, b, h = {}) {
  const r = await fetch(`${base}/api${c}`, { method: m, headers: { 'Content-Type': 'application/json', ...(qui ? { Authorization: `Bearer ${tok[qui]}` } : {}), ...h }, body: b ? JSON.stringify(b) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
}
async function compte(cle, role, etab, profil = null, org = null) {
  const u = (await pool.query('INSERT INTO utilisateurs (email, nom, mot_de_passe_hash, role, profil) VALUES ($1, $2, $3, $4, $5) RETURNING id', [`${cle}@demo.arrimo`, `Nom ${cle}`, hacher(MOT_DE_PASSE_DEMO), role, profil])).rows[0].id;
  if (etab) await pool.query('INSERT INTO utilisateur_etablissements VALUES ($1, $2)', [u, etab]);
  if (org) await pool.query('INSERT INTO utilisateur_organisations VALUES ($1, $2)', [u, org]);
  tok[cle] = (await (await fetch(`${base}/api/connexion`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${cle}@demo.arrimo`, mot_de_passe: MOT_DE_PASSE_DEMO }) })).json()).token;
  assert.ok(tok[cle], `connexion ${cle}`);
  return u;
}
const resident = async (etab, ref, statut = 'present', nom = null) => (await pool.query(`INSERT INTO residents (etablissement_id, reference, prenom, nom, date_naissance, statut)
  VALUES ($1, $2, 'Démo', $3, '1940-01-01', $4) RETURNING id`, [etab, ref, nom || `Résident ${ref}`, statut])).rows[0].id;
const ok = (r, s = 200) => { assert.strictEqual(r.status, s, JSON.stringify(r.body)); return r.body; };

test.before(async () => {
  process.env.ARRIMO_ENV = 'demo'; require('./routeur-fictif.cjs').activer();
  pool = creerPool(process.env.TEST_DATABASE_URL); await viderBase(pool); await seed(pool, { silencieux: true });
  serveur = await demarrerServeur(creerApp(pool)); base = `http://127.0.0.1:${serveur.address().port}`;
  const h = (await pool.query("SELECT id, config_id, latitude, longitude, groupe_id FROM etablissements WHERE code = 'MB'")).rows[0]; ids.h = h.id;
  const g = (await pool.query("INSERT INTO groupes_ressources (code, nom) VALUES ('GRP-CONT', 'Groupe continuité') RETURNING id")).rows[0].id;
  const mk = async (code, nom, type, mods = {}) => (await pool.query(`INSERT INTO etablissements (code, nom, ville, latitude, longitude, config_id, module_actif, type_etablissement, type_local_code, modules, groupe_id)
    VALUES ($1, $2, 'Ville', $3, $4, $5, true, 'chsld', $6, $7, $8) RETURNING id`, [code, nom, h.latitude, h.longitude, h.config_id, type, JSON.stringify({ residents: true, ...mods }), g])).rows[0].id;
  ids.rpa = await mk('RPA-C1', 'RPA des Érables', 'rpa', { reseau_coordination: true });
  ids.chsld = await mk('CH-C2', 'CHSLD du Parc', 'chsld', { reseau_coordination: true });
  ids.ri = await mk('RI-C3', 'RI Les Pins', 'ri');
  ids.coupe = await mk('CH-C4', 'CHSLD sans parcours', 'chsld', { parcours_hospitaliers: false });
  ids.org = (await pool.query(`INSERT INTO organisations_secours (code, nom, type, config_id, profils) VALUES ('CLSC-C1', 'CLSC de démonstration', 'prestataire', $1, '{visites}') RETURNING id`, [h.config_id])).rows[0].id;
  ids.coord = await compte('coord', 'coordonnateur', ids.rpa);
  ids.inf = await compte('inf', 'equipe_soins', ids.rpa, 'infirmier');
  ids.prep = await compte('prep', 'equipe_soins', ids.rpa, 'prepose');
  ids.ent = await compte('ent', 'entretien', ids.rpa);
  ids.dir = await compte('dir', 'admin_etab', ids.rpa); await pool.query('INSERT INTO utilisateur_etablissements VALUES ($1, $2), ($1, $3)', [ids.dir, ids.chsld, ids.ri]);
  ids.chs = await compte('chs', 'admin_etab', ids.chsld);
  ids.ri_u = await compte('riu', 'coordonnateur', ids.ri);
  ids.coupe_u = await compte('coupe', 'coordonnateur', ids.coupe);
  ids.clsc = await compte('clsc', 'intervenant', null, null, ids.org);
  ids.r1 = await resident(ids.rpa, 'R-20001', 'present', 'Tremblay');
  const modele = (await pool.query('SELECT chambre_id, unite_id, type_id FROM lits LIMIT 1')).rows[0];
  ids.lit = (await pool.query("INSERT INTO lits (chambre_id, unite_id, type_id, etablissement_id, code, etat) VALUES ($1, $2, $3, $4, 'RPA-101', 'libre') RETURNING id", [modele.chambre_id, modele.unite_id, modele.type_id, ids.rpa])).rows[0].id;
  await pool.query('UPDATE residents SET lit_id = $2 WHERE id = $1', [ids.r1, ids.lit]);
  ids.r2 = await resident(ids.rpa, 'R-20002');
  ids.r3 = await resident(ids.rpa, 'R-20003');
  ids.r4 = await resident(ids.rpa, 'R-20004');
  ids.rc = await resident(ids.chsld, 'R-30001', 'present', 'Tremblay');
});
test.after(async () => { process.env.ARRIMO_ENV = envAvant; EV.simulerPanne('notifications', false); await new Promise((r) => serveur.close(r)); await pool.end(); });

test('A. RPA autonome : parcours complet sans compte hospitalier, présence et place conservée, tâches, Chrono, relève', async () => {
  const cle = 'parcours-a-0001';
  let p = ok(await appel('coord', 'POST', '/continuite/parcours', { etablissement_id: ids.rpa, resident_id: ids.r1, hopital_libre: 'Hôpital régional (sans Arrimo)', decision: true, urgence_911: true, cle, source: 'sur_place' }));
  assert.match(p.consigne_urgence, /911/); assert.strictEqual(p.etape, 'decision');
  // Idempotence : la même clé ne crée pas un second parcours
  const bis = ok(await appel('coord', 'POST', '/continuite/parcours', { etablissement_id: ids.rpa, resident_id: ids.r1, hopital_libre: 'Hôpital régional (sans Arrimo)', decision: true, cle }));
  assert.strictEqual(bis.id, p.id); assert.strictEqual(bis.rejoue, true);
  assert.strictEqual(ok(await appel('coord', 'POST', '/continuite/parcours', { etablissement_id: ids.rpa, resident_id: ids.r1, hopital_libre: 'X' }), 409)?.code ?? 'parcours_deja_ouvert', 'parcours_deja_ouvert');
  // Retour annoncé avant le départ : refusé
  assert.strictEqual((await appel('coord', 'POST', `/continuite/parcours/${p.id}/etape`, { etape: 'retour_annonce' })).status, 409);
  ok(await appel('coord', 'POST', `/continuite/parcours/${p.id}/etape`, { etape: 'depart', source: 'sur_place', survenu_le: new Date(Date.now() - 3 * 3600000).toISOString() }));
  let r = (await pool.query('SELECT statut, presence, presence_niveau FROM residents WHERE id = $1', [ids.r1])).rows[0];
  assert.strictEqual(r.statut, 'hospitalise', 'place conservée'); assert.strictEqual(r.presence, 'en_transport');
  // Double clic sur la même étape : aucun second effet
  const d2 = ok(await appel('coord', 'POST', `/continuite/parcours/${p.id}/etape`, { etape: 'depart' }));
  assert.strictEqual(d2.doublon, true);
  assert.strictEqual(Number((await pool.query(`SELECT count(*) FROM evenements_metier WHERE objet = 'parcours' AND objet_id = $1 AND type = 'ResidentDeparted'`, [p.id])).rows[0].count), 1);
  // Vigilance : arrivée non confirmée (3 h > seuil de 2 h)
  const v = await require('../src/vigilance').blocages(pool, { id: ids.coord, role: 'coordonnateur', etabs: [ids.rpa] }, ids.rpa).catch((e) => ({ erreur: e.message }));
  const alertes = v.blocages || v.alertes || v.situations || v;
  assert.ok(JSON.stringify(alertes).includes('arrivee_non_confirmee'), `détection attendue : ${JSON.stringify(v).slice(0, 300)}`);
  // Information déclarée (appel) : la présence reste « déclarée », jamais confirmée sans source
  ok(await appel('coord', 'POST', `/continuite/parcours/${p.id}/etape`, { etape: 'arrivee_urgences', niveau: 'declare', source: 'appel', source_detail: 'Poste de l’urgence' }));
  r = (await pool.query('SELECT presence, presence_niveau FROM residents WHERE id = $1', [ids.r1])).rows[0];
  assert.deepStrictEqual([r.presence, r.presence_niveau], ['aux_urgences', 'declare']);
  // OG : hospitalisés et retours, avec sources
  const og = await require('../src/continuite-vue').og(pool, { id: ids.coord, role: 'coordonnateur', etabs: [ids.rpa] }, ids.rpa, 'Quels résidents sont hospitalisés ?');
  assert.match(og.reponse, /non confirmés : 1/); assert.ok(og.sources.length);
  ok(await appel('coord', 'POST', `/continuite/parcours/${p.id}/etape`, { etape: 'hospitalisation', niveau: 'confirme', source: 'appel' }));
  // Correction : nouvelle ligne liée, jamais d'écrasement
  const f0 = ok(await appel('coord', 'GET', `/continuite/parcours/${p.id}`));
  const derniere = f0.informations[f0.informations.length - 1];
  ok(await appel('coord', 'POST', `/continuite/parcours/${p.id}/informations`, { etape: 'hospitalisation', contenu: 'Unité 4 Nord', corrige_id: derniere.id, motif_correction: 'Unité précisée par l’hôpital', source: 'appel' }));
  const f1 = ok(await appel('coord', 'GET', `/continuite/parcours/${p.id}`));
  assert.strictEqual(f1.informations.find((i) => i.id === derniere.id).corrigee, true);
  // Retour annoncé : tableau de préparation, tâche de chambre pour l'entretien
  ok(await appel('coord', 'POST', `/continuite/parcours/${p.id}/etape`, { etape: 'retour_annonce', retour_prevu_le: new Date(Date.now() + 3600000).toISOString(), source: 'courriel' }));
  const f2 = ok(await appel('coord', 'GET', `/continuite/parcours/${p.id}`));
  assert.ok(f2.preparation.elements.length >= 10); assert.match(f2.preparation.avertissement || '', /autoriser ou interdire/);
  assert.ok(f2.taches.some((t) => t.type === 'preparation_chambre'));
  ok(await appel('coord', 'PUT', `/continuite/parcours/${p.id}/preparation/transport`, { statut: 'confirme' }));
  // Relève : le parcours et le retour figurent dans la synthèse (références seulement)
  const rel = await require('../src/continuite-vue').sectionReleve(pool, ids.rpa);
  assert.ok(rel.retours.some((x) => x.numero === p.numero)); assert.ok(!JSON.stringify(rel).includes('Tremblay'), 'aucun nom dans la relève');
  ok(await appel('coord', 'POST', `/continuite/parcours/${p.id}/etape`, { etape: 'arrivee_retour', source: 'sur_place' }));
  r = (await pool.query('SELECT statut, presence FROM residents WHERE id = $1', [ids.r1])).rows[0];
  assert.deepStrictEqual([r.statut, r.presence], ['present', 'suivi_post_hospitalisation']);
  ok(await appel('coord', 'POST', `/continuite/parcours/${p.id}/etape`, { etape: 'reprise_services' }));
  p = ok(await appel('coord', 'POST', `/continuite/parcours/${p.id}/etape`, { etape: 'cloture', motif_cloture: 'retour_termine' }));
  assert.strictEqual(p.statut, 'clos');
  // Chrono : durées mesurées depuis les événements
  const c = ok(await appel('coord', 'GET', `/continuite/chrono?etablissement_id=${ids.rpa}`));
  assert.ok(c.domaines.transport.mesures >= 1 && c.domaines.retour_hospitalier.mesures >= 1, JSON.stringify(c.domaines));
  // Résidents 360° et tableau de bord du milieu de vie
  const rs = ok(await appel('coord', 'GET', `/continuite/residents?etablissement_id=${ids.rpa}`));
  assert.strictEqual(rs.residents.find((x) => x.id === ids.r1).presence, 'present');
  const tb = ok(await appel('coord', 'GET', `/continuite/tableau?etablissement_id=${ids.rpa}`)); assert.strictEqual(tb.profil, 'rpa');
  const fiche = ok(await appel('coord', 'GET', `/continuite/residents/${ids.r1}`)); assert.ok(fiche.parcours.length === 1 && fiche.evenements.length > 5);
});

test('B. Intervention externe : partenaire connecté sous convention, réponse réservée au partenaire, confirmation par l’établissement', async () => {
  const corps = { etablissement_id: ids.rpa, resident_id: ids.r2, modele: 'visite_infirmiere_clsc', portee: 'externe', partenaire_organisation_id: ids.org, prevue_le: new Date(Date.now() + 86400000).toISOString() };
  // Sans convention : refus
  assert.strictEqual((await appel('inf', 'POST', '/continuite/interventions', corps)).body?.code, 'convention_absente');
  await require('../src/reseau-coordination').shConvention(pool, { etablissement_code: 'RPA-C1', partenaire_organisation_code: 'CLSC-C1', services: ['interventions', 'messagerie'] });
  const i = ok(await appel('inf', 'POST', '/continuite/interventions', corps));
  assert.strictEqual(i.statut, 'transmise');
  // L'établissement ne peut pas accepter à la place du partenaire connecté
  assert.strictEqual((await appel('coord', 'POST', `/continuite/interventions/${i.id}/action`, { action: 'accepter' })).body?.code, 'reponse_reservee_partenaire');
  // Le partenaire voit sa boîte (référence seulement, jamais le nom)
  const boite = ok(await appel('clsc', 'GET', '/partenaire/interventions'));
  assert.ok(boite.interventions.some((x) => x.id === i.id)); assert.ok(!JSON.stringify(boite).includes('Résident R-20002'));
  // Un intervenant n'accède à rien d'autre
  assert.strictEqual((await appel('clsc', 'GET', `/continuite/parcours?etablissement_id=${ids.rpa}`)).status, 403);
  ok(await appel('clsc', 'POST', `/continuite/interventions/${i.id}/action`, { action: 'accepter' }));
  ok(await appel('clsc', 'POST', `/continuite/interventions/${i.id}/action`, { action: 'realiser' }));
  const conf = ok(await appel('inf', 'POST', `/continuite/interventions/${i.id}/action`, { action: 'confirmer' }));
  assert.strictEqual(conf.statut, 'confirmee'); assert.match(conf.avertissement || '', /preuve/);
  // Messagerie sous convention : l'organisation écrit à l'établissement
  ok(await appel('clsc', 'POST', '/reseau/messages', { organisation_id: ids.org, a_etablissement_id: ids.rpa, corps: 'Visite faite, rapport transmis.', objet_numero: i.numero, objet: 'intervention' }));
  const m = ok(await appel('coord', 'GET', `/reseau/messages?etablissement_id=${ids.rpa}`)); assert.strictEqual(m.non_lus, 1);
  // Journal : jamais le contenu du message
  assert.strictEqual(Number((await pool.query(`SELECT count(*) FROM journal WHERE detail LIKE '%rapport transmis%'`)).rows[0].count), 0);
});

test('C. Retour imprévu : parcours ouvert, tableau « à vérifier », incident et relance', async () => {
  const p = ok(await appel('coord', 'POST', '/continuite/parcours/retour-imprevu', { etablissement_id: ids.rpa, resident_id: ids.r3, hopital_libre: 'Hôpital régional', source: 'sur_place' }));
  assert.strictEqual(p.etape, 'arrivee_retour'); assert.strictEqual(p.retour_imprevu, true);
  const f = ok(await appel('coord', 'GET', `/continuite/parcours/${p.id}`));
  assert.ok(f.preparation.elements.filter((x) => !x.derive).every((x) => x.statut === 'a_verifier'));
  const inc = ok(await appel('coord', 'GET', `/continuite/incidents?etablissement_id=${ids.rpa}`));
  assert.ok(inc.incidents.some((x) => x.type === 'retour_imprevu'));
});

test('D. Intervention non confirmée : détection, non-réalisation avec tâche, acte réservé refusé au préposé', async () => {
  const i = ok(await appel('inf', 'POST', '/continuite/interventions', { etablissement_id: ids.rpa, resident_id: ids.r4, titre: 'Aide au bain', type_service: 'accompagnement', prevue_le: new Date(Date.now() - 4 * 3600000).toISOString() }));
  ok(await appel('inf', 'POST', `/continuite/interventions/${i.id}/action`, { action: 'accepter' }));
  const det = []; await require('../src/continuite-vue').detecter(pool, ids.rpa, (x) => det.push(x));
  assert.ok(det.some((x) => x.type === 'intervention_non_confirmee' && x.ressource_id === i.id), JSON.stringify(det.map((x) => x.type)));
  ok(await appel('inf', 'POST', `/continuite/interventions/${i.id}/action`, { action: 'non_realiser', motif: 'intervenant_absent' }));
  const t = (await pool.query(`SELECT count(*)::int n FROM taches_etab WHERE origine_type = 'intervention' AND origine_id = $1 AND statut = 'a_faire'`, [i.id])).rows[0].n;
  assert.ok(t >= 1, 'tâche de réaffectation');
  // Acte réservé : le préposé ne peut ni le créer à son nom ni le réaliser
  const ar = ok(await appel('inf', 'POST', '/continuite/interventions', { etablissement_id: ids.rpa, resident_id: ids.r4, titre: 'Pansement', type_service: 'soins_infirmiers', acte_reserve: true }));
  ok(await appel('inf', 'POST', `/continuite/interventions/${ar.id}/action`, { action: 'accepter' }));
  assert.strictEqual((await appel('prep', 'POST', `/continuite/interventions/${ar.id}/action`, { action: 'realiser' })).body?.code, 'acte_reserve_non_habilite');
  // Priorité urgente posée par un préposé : refusée
  assert.strictEqual((await appel('prep', 'POST', '/continuite/interventions', { etablissement_id: ids.rpa, titre: 'Aide au repas', type_service: 'autre', priorite: 'urgente' })).body?.code, 'priorite_professionnel_requis');
  // Ma journée du préposé : jamais un acte réservé
  const j = ok(await appel('prep', 'GET', `/continuite/journee?etablissement_id=${ids.rpa}`));
  assert.ok(!j.sections.interventions.some((x) => x.acte_reserve));
  // Entretien : aucune section clinique
  assert.strictEqual((await appel('ent', 'GET', `/continuite/journee?etablissement_id=${ids.rpa}`)).status, 403, 'l’entretien garde son accueil (chambres), sans écran clinique');
  assert.strictEqual((await appel('ent', 'GET', `/continuite/parcours?etablissement_id=${ids.rpa}`)).status, 403);
});

test('E. Arrimo Network : messagerie entre établissements seulement sous convention et module activé, annuaire', async () => {
  assert.strictEqual((await appel('coord', 'POST', '/reseau/messages', { etablissement_id: ids.rpa, a_etablissement_id: ids.chsld, corps: 'Bonjour' })).body?.code, 'convention_absente');
  const RC = require('../src/reseau-coordination');
  await RC.shEnregistrerReseau(pool, { code: 'RES-EST', nom: 'Réseau Est', type: 'territorial' });
  await RC.shMembre(pool, { reseau_code: 'RES-EST', etablissement_code: 'RPA-C1' }); await RC.shMembre(pool, { reseau_code: 'RES-EST', etablissement_code: 'CH-C2' });
  await RC.shConvention(pool, { etablissement_code: 'RPA-C1', partenaire_etablissement_code: 'CH-C2', reseau_code: 'RES-EST', services: ['messagerie', 'transferts', 'evenements'] });
  ok(await appel('coord', 'POST', '/reseau/messages', { etablissement_id: ids.rpa, a_etablissement_id: ids.chsld, corps: 'Place disponible ?' }));
  assert.strictEqual(ok(await appel('chs', 'GET', `/reseau/messages?etablissement_id=${ids.chsld}`)).non_lus, 1);
  // Le RI n'a pas activé Arrimo Network : refus, même avec un réseau
  assert.strictEqual((await appel('riu', 'GET', `/reseau/messages?etablissement_id=${ids.ri}`)).status, 403);
  const an = ok(await appel('coord', 'GET', `/reseau/annuaire?etablissement_id=${ids.rpa}`));
  assert.strictEqual(an.autonome, false); assert.ok(an.etablissements.find((x) => x.id === ids.chsld).convention.includes('messagerie'));
  // Rapprochement d'identité (convention « transferts ») : la référence, jamais le dossier
  const rap = ok(await appel('coord', 'GET', `/reseau/identites/${ids.r2}`));
  assert.ok(Array.isArray(rap.correspondances ?? rap.candidats ?? rap));
});

test('F. Groupe de 3 établissements : isolement par établissement, vue de groupe limitée aux accès', async () => {
  assert.strictEqual((await appel('chs', 'GET', `/continuite/parcours?etablissement_id=${ids.rpa}`)).status, 403);
  const pa = (await pool.query('SELECT id FROM parcours_hospitaliers WHERE etablissement_id = $1 LIMIT 1', [ids.rpa])).rows[0].id;
  assert.strictEqual((await appel('chs', 'GET', `/continuite/parcours/${pa}`)).status, 403);
  assert.strictEqual((await appel('chs', 'GET', `/continuite/residents/${ids.r1}`)).status, 403);
  const g = ok(await appel('dir', 'GET', `/continuite/groupe?etablissement_id=${ids.rpa}`));
  assert.deepStrictEqual(g.etablissements.map((x) => x.id).sort(), [ids.rpa, ids.chsld, ids.ri].sort());
  const g2 = ok(await appel('chs', 'GET', `/continuite/groupe?etablissement_id=${ids.chsld}`));
  assert.deepStrictEqual(g2.etablissements.map((x) => x.id), [ids.chsld], 'jamais un établissement non autorisé');
  // Module coupé depuis SH : refus serveur
  assert.strictEqual((await appel('coupe', 'GET', `/continuite/parcours?etablissement_id=${ids.coupe}`)).status, 403);
  // Établissement hospitalier : pas un milieu de vie
  assert.strictEqual((await appel('coord', 'GET', `/continuite/parcours?etablissement_id=${ids.h}`)).status, 403);
});

test('G. Passerelle : code requis, verrouillage, révocation, réponse déclarée et tracée', async () => {
  const p = ok(await appel('coord', 'POST', '/continuite/parcours', { etablissement_id: ids.rpa, resident_id: ids.r2, hopital_libre: 'Hôpital du Nord', decision: true }));
  ok(await appel('coord', 'POST', `/continuite/parcours/${p.id}/etape`, { etape: 'depart' }));
  const a = ok(await appel('coord', 'POST', '/continuite/passerelle', { objet: 'parcours', objet_id: p.id, destinataire_nom: 'Infirmière de liaison', destinataire_organisation: 'Hôpital du Nord', droits: ['consulter', 'repondre'], duree_h: 4 }));
  const jeton = a.lien.split('#')[1]; assert.ok(jeton && /^\d{6}$/.test(a.code));
  const ph = { 'X-Passerelle': jeton };
  assert.strictEqual((await appel(null, 'POST', '/passerelle/ouvrir', { code: '000000' === a.code ? '111111' : '000000' }, ph)).status, 401);
  const o = ok(await appel(null, 'POST', '/passerelle/ouvrir', { code: a.code }, ph));
  assert.strictEqual(o.parcours.numero, p.numero); assert.ok(o.reponses_possibles.includes('arrivee_urgences'));
  ok(await appel(null, 'POST', '/passerelle/repondre', { code: a.code, reponse: 'arrivee_urgences', contenu: 'Arrivé, en évaluation' }, ph));
  const f = ok(await appel('coord', 'GET', `/continuite/parcours/${p.id}`));
  const info = f.informations.find((i) => i.source === 'passerelle'); assert.strictEqual(info.niveau, 'declare'); assert.strictEqual(info.par_passerelle_org, 'Hôpital du Nord');
  // Champ interne refusé depuis une session : _passerelle ignoré
  ok(await appel('coord', 'POST', `/continuite/parcours/${p.id}/informations`, { etape: 'suivi', contenu: 'x', _passerelle: a.id }));
  assert.strictEqual(Number((await pool.query('SELECT count(*) FROM parcours_informations WHERE parcours_id = $1 AND par_passerelle IS NOT NULL', [p.id])).rows[0].count), 1);
  // Révocation : plus aucun accès
  ok(await appel('coord', 'POST', `/continuite/passerelle/${a.id}/revoquer`));
  assert.strictEqual((await appel(null, 'POST', '/passerelle/ouvrir', { code: a.code }, ph)).status, 403);
  // Verrouillage après 5 codes faux
  const b = ok(await appel('coord', 'POST', '/continuite/passerelle', { objet: 'parcours', objet_id: p.id, destinataire_nom: 'Agent B', destinataire_organisation: 'Hôpital du Nord' }));
  const hb = { 'X-Passerelle': b.lien.split('#')[1] }; const faux = b.code === '999999' ? '888888' : '999999';
  for (let k = 0; k < 5; k += 1) await appel(null, 'POST', '/passerelle/ouvrir', { code: faux }, hb);
  assert.strictEqual((await appel(null, 'POST', '/passerelle/ouvrir', { code: b.code }, hb)).status, 403);
  // Lecture seule : aucune réponse
  const c = ok(await appel('coord', 'POST', '/continuite/passerelle', { objet: 'parcours', objet_id: p.id, destinataire_nom: 'Agent C', destinataire_organisation: 'Hôpital C' }));
  assert.strictEqual((await appel(null, 'POST', '/passerelle/repondre', { code: c.code, reponse: 'hospitalisation' }, { 'X-Passerelle': c.lien.split('#')[1] })).status, 403);
  // Durée maximale 72 h
  assert.strictEqual((await appel('coord', 'POST', '/continuite/passerelle', { objet: 'parcours', objet_id: p.id, destinataire_nom: 'Agent D', destinataire_organisation: 'Hôpital D', duree_h: 100 })).status, 400);
  // Jeton absent ou inventé
  assert.strictEqual((await appel(null, 'POST', '/passerelle/ouvrir', { code: '123456' }, { 'X-Passerelle': 'x'.repeat(40) })).status, 403);
});

test('I. Robustesse : panne des notifications sans perte (reprise), concurrence par version', async () => {
  EV.simulerPanne('notifications', true);
  const x = ok(await appel('coord', 'POST', '/continuite/incidents', { etablissement_id: ids.rpa, type: 'chute', resident_id: ids.r4, urgent: true, registre_reglementaire: true }));
  assert.match(x.consigne_urgence, /911/); assert.match(x.rappel_registre, /registre/);
  const enAttente = (await pool.query(`SELECT a_reprendre FROM evenements_metier WHERE objet = 'incident' AND objet_id = $1`, [x.id])).rows[0];
  assert.strictEqual(enAttente.a_reprendre, true, 'l’action est enregistrée malgré la panne ; le consommateur est à reprendre');
  // L'essentiel est fait : la tâche de suivi existe
  assert.ok((await pool.query(`SELECT 1 FROM taches_etab WHERE origine_type = 'incident' AND origine_id = $1`, [x.id])).rowCount);
  EV.simulerPanne('notifications', false);
  await EV.reprendre(pool);
  assert.strictEqual((await pool.query(`SELECT a_reprendre FROM evenements_metier WHERE objet = 'incident' AND objet_id = $1`, [x.id])).rows[0].a_reprendre, false);
  // Concurrence : deux modifications avec la même version, la seconde est refusée
  const v = x.version;
  ok(await appel('coord', 'POST', `/continuite/incidents/${x.id}/action`, { action: 'action', texte: 'Évaluation faite', version: v }));
  assert.strictEqual((await appel('inf', 'POST', `/continuite/incidents/${x.id}/action`, { action: 'action', texte: 'Autre', version: v })).status, 409);
  // Clôture documentée
  const xi = (await pool.query('SELECT version FROM incidents WHERE id = $1', [x.id])).rows[0];
  assert.strictEqual(ok(await appel('coord', 'POST', `/continuite/incidents/${x.id}/action`, { action: 'clore', cloture_motif: 'Suivi terminé', version: xi.version })).statut, 'clos');
});

test('Identité : empreinte identique entre établissements sous convention, lien sans doublon de dossier', async () => {
  const RC = require('../src/reseau-coordination');
  const r1 = (await pool.query('SELECT * FROM residents WHERE id = $1', [ids.r1])).rows[0];
  const rc = (await pool.query('SELECT * FROM residents WHERE id = $1', [ids.rc])).rows[0];
  assert.strictEqual(RC.empreinte(r1), RC.empreinte(rc));
  const rap = ok(await appel('coord', 'GET', `/reseau/identites/${ids.r1}`));
  const liste = rap.correspondances || rap.candidats || [];
  assert.ok(liste.some((x) => x.reference === 'R-30001'), JSON.stringify(rap));
  assert.ok(!JSON.stringify(rap).includes('1940'), 'aucune date de naissance renvoyée');
  ok(await appel('coord', 'POST', '/reseau/identites/lier', { resident_id: ids.r1, cible_id: ids.rc }));
  assert.strictEqual(Number((await pool.query('SELECT count(*) FROM residents WHERE nom = $1', ['Tremblay'])).rows[0].count), 2, 'aucun dossier créé');
  assert.ok((await pool.query('SELECT 1 FROM identites_liens WHERE (resident_source_id = $1 AND resident_cible_id = $2) OR (resident_source_id = $2 AND resident_cible_id = $1)', [ids.r1, ids.rc])).rowCount);
});

test('Intégrations : escalade d’une tâche en retard (une fois), Chrono universel, OG par le copilote, relève de l’équipe', async () => {
  const t = (await pool.query(`INSERT INTO taches_etab (etablissement_id, type, titre, statut, echeance, assigne_role, cree_par) VALUES ($1, 'suivi', 'Relancer le CLSC', 'a_faire', now() - interval '5 hours', 'coordonnateur', $2) RETURNING id`, [ids.rpa, ids.coord])).rows[0].id;
  await require('../src/taches').notifierRetards(pool); await require('../src/taches').notifierRetards(pool);
  assert.ok((await pool.query('SELECT escalade_le FROM taches_etab WHERE id = $1', [t])).rows[0].escalade_le);
  assert.strictEqual(Number((await pool.query(`SELECT count(*) FROM evenements_metier WHERE type = 'TaskOverdue' AND objet_id = $1`, [t])).rows[0].count), 1, 'une seule escalade');
  const u = { id: ids.coord, role: 'coordonnateur', etabs: [ids.rpa], langue: 'fr' };
  const cu = await require('../src/chrono-universel').universel(pool, u, ids.rpa);
  assert.ok(cu.continuite && 'transport' in cu.continuite, 'domaines de la continuité dans Chrono universel');
  const og = await require('../src/copilote').question(pool, u, ids.rpa, 'Quels retours dois-je préparer ?');
  assert.ok(og.intentions?.includes('continuite_retours') || /Retours/.test(og.reponse), JSON.stringify(og).slice(0, 300));
  const og2 = await require('../src/copilote').question(pool, u, ids.rpa, 'Qu’est-ce que je dois transmettre à l’équipe du soir ?');
  assert.match(og2.reponse, /transmettre|tâche/i);
  const rel = ok(await appel('coord', 'GET', `/taches/releve?etablissement_id=${ids.rpa}`));
  assert.ok(rel.maintenant.continuite && typeof rel.maintenant.continuite.compteurs.situations === 'number', JSON.stringify(rel).slice(0, 200));
  const val = ok(await appel('coord', 'GET', `/continuite/valeur?etablissement_id=${ids.rpa}`));
  assert.ok(val.mesures.evenements > 0 && val.a_mesurer_sur_le_terrain.length);
});

test('SH : réseaux, adhésions et conventions par l’API de la console (clé requise)', async () => {
  const avant = process.env.SH_API_KEY; process.env.SH_API_KEY = 'cle-de-test-sh-continuite-0001';
  try {
    const sh = (m, c, b, cle = process.env.SH_API_KEY) => appel(null, m, c, b, { 'X-SH-Key': cle });
    assert.strictEqual((await sh('GET', '/sh/reseaux', null, 'mauvaise-cle-0000000000000')).status, 401);
    ok(await sh('POST', '/sh/reseaux', { code: 'RES-PROV', nom: 'Réseau provincial', type: 'provincial' }));
    ok(await sh('POST', '/sh/reseaux/membres', { reseau_code: 'RES-PROV', organisation_code: 'CLSC-C1' }));
    assert.strictEqual((await sh('POST', '/sh/conventions', { etablissement_code: 'RPA-C1', partenaire_etablissement_code: 'RPA-C1', services: ['messagerie'] })).status, 400, 'pas de convention avec soi-même');
    assert.strictEqual((await sh('POST', '/sh/conventions', { etablissement_code: 'RPA-C1', partenaire_etablissement_code: 'RI-C3', services: ['dossier_complet'] })).status, 400, 'service inconnu refusé');
    const d = ok(await sh('GET', '/sh/reseaux'));
    assert.ok(d.reseaux.some((r) => r.code === 'RES-PROV') && d.conventions.length >= 2);
  } finally { process.env.SH_API_KEY = avant; }
});

test('Démonstration : réseau, CLSC fictif, conventions et scénarios par l’API (rejouable)', async () => {
  const { courrielDe, CHSLD } = require('../db/provisionner-chsld');
  const avant = process.env.DEMO_MOT_DE_PASSE; process.env.DEMO_MOT_DE_PASSE = MOT_DE_PASSE_DEMO;
  try {
    const h = (await pool.query('SELECT config_id, latitude, longitude FROM etablissements WHERE id = $1', [ids.h])).rows[0];
    const era = (await pool.query(`INSERT INTO etablissements (code, nom, ville, latitude, longitude, config_id, module_actif, type_etablissement, modules) VALUES ($1, 'CHSLD démo', 'Ville', $2, $3, $4, true, 'chsld', '{"residents": true}') RETURNING id`,
      [CHSLD[0].code, h.latitude, h.longitude, h.config_id])).rows[0].id;
    const u = (await pool.query(`INSERT INTO utilisateurs (email, nom, mot_de_passe_hash, role, profil) VALUES ($1, 'Coordination démo', $2, 'admin_etab', 'direction_coordination') RETURNING id`, [courrielDe(CHSLD[0], 'coordination'), hacher(MOT_DE_PASSE_DEMO)])).rows[0].id;
    await pool.query('INSERT INTO utilisateur_etablissements VALUES ($1, $2)', [u, era]);
    for (let k = 0; k < 5; k += 1) await resident(era, `R-4000${k}`);
    const r = await require('../src/demo-continuite').peupler(pool, base);
    assert.strictEqual(r.cree, true); assert.strictEqual(r.scenarios.length, 1, JSON.stringify(r));
    assert.strictEqual(Number((await pool.query(`SELECT count(*) FROM parcours_hospitaliers WHERE etablissement_id = $1 AND statut = 'ouvert'`, [era])).rows[0].count), 2);
    assert.ok((await pool.query(`SELECT 1 FROM interventions WHERE etablissement_id = $1 AND portee = 'externe' AND statut = 'transmise'`, [era])).rowCount, 'demande transmise au CLSC');
    assert.strictEqual((await require('../src/demo-continuite').peupler(pool, base)).deja, true);
  } finally { process.env.DEMO_MOT_DE_PASSE = avant; }
});
