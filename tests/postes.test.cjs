'use strict';
/** Espaces personnels (30 nov. 2026) : identité et poste, heure locale par établissement (position, pays, saisie), périmètre de l'agent,
 *  administration des postes (droits, isolement), import CSV, Accueil de l'entretien enrichi, OG fondé sur les données. */
const test = require('node:test');
const assert = require('node:assert');
const { demarrerServeur } = require('./serveur-test.cjs');
const { creerPool, transaction } = require('../src/db');
const { creerApp } = require('../src/app');
const { viderBase } = require('../db/vider');
const { seed, MOT_DE_PASSE_DEMO } = require('../db/seed');
const { hacher } = require('../src/auth');
const F = require('../src/fuseau');
const { changerEtat } = require('../src/regles');

let pool; let serveur; let base; const tok = {}; const ids = {}; const envAvant = process.env.ARRIMO_ENV;
async function appel(qui, m, c, b) {
  const r = await fetch(`${base}/api${c}`, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok[qui]}` }, body: b ? JSON.stringify(b) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
}
async function compte(cle, role, etab, profil = null) {
  const u = (await pool.query('INSERT INTO utilisateurs (email, nom, mot_de_passe_hash, role, profil) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [`${cle}@demo.arrimo`, `Prénom${cle} Nom`, hacher(MOT_DE_PASSE_DEMO), role, profil])).rows[0].id;
  await pool.query('INSERT INTO utilisateur_etablissements VALUES ($1, $2)', [u, etab]);
  tok[cle] = (await (await fetch(`${base}/api/connexion`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${cle}@demo.arrimo`, mot_de_passe: MOT_DE_PASSE_DEMO }) })).json()).token;
  return u;
}

test.before(async () => {
  process.env.ARRIMO_ENV = 'demo'; require('./routeur-fictif.cjs').activer();
  pool = creerPool(process.env.TEST_DATABASE_URL); await viderBase(pool); await seed(pool, { silencieux: true });
  serveur = await demarrerServeur(creerApp(pool)); base = `http://127.0.0.1:${serveur.address().port}`;
  const e = (await pool.query("SELECT id FROM etablissements WHERE code = 'MB'")).rows[0]; ids.h = e.id;
  ids.h2 = (await pool.query("SELECT id FROM etablissements WHERE code <> 'MB' AND type_etablissement = 'hopital' ORDER BY id LIMIT 1")).rows[0].id;
  ids.dir = await compte('dir', 'admin_etab', ids.h, 'direction');
  ids.ent = await compte('ent', 'entretien', ids.h, 'entretien');
  ids.coord = await compte('coord', 'coordonnateur', ids.h, 'coordination');
  ids.dir2 = await compte('dir2', 'admin_etab', ids.h2, 'direction');
});
test.after(async () => { process.env.ARRIMO_ENV = envAvant; await new Promise((r) => serveur.close(r)); await pool.end(); });

test('fuseau : validation, résolution saisi > position > pays, jour local juste avant et après minuit', async () => {
  assert.ok(F.valide('America/Moncton')); assert.ok(F.valide('Africa/Abidjan'));
  assert.ok(!F.valide('Mars/Olympus')); assert.ok(!F.valide('America/Toronto; DROP TABLE x')); assert.throws(() => F.normaliser('Pas/Un_Fuseau'), { code: 'fuseau_invalide', statut: 400 });
  assert.strictEqual((await F.deEtablissement(pool, ids.h)).source, 'pays');
  assert.ok(await F.retenirAuto(pool, ids.h, 'America/Halifax'));
  assert.deepStrictEqual(await F.deEtablissement(pool, ids.h), { fuseau: 'America/Halifax', source: 'position' });
  assert.strictEqual(await F.retenirAuto(pool, ids.h, 'Inconnu/Ville'), false);
  await pool.query("UPDATE etablissements SET fuseau_saisi = 'America/Toronto' WHERE id = $1", [ids.h]);
  assert.deepStrictEqual(await F.deEtablissement(pool, ids.h), { fuseau: 'America/Toronto', source: 'saisi' });
  // 23 h 30 à Toronto le 29 = 4 h 30 UTC le 30 ; à Berlin, déjà le 30
  const t = new Date('2026-11-30T04:30:00Z');
  assert.deepStrictEqual(F.local(t, 'America/Toronto'), { jour: '2026-11-29', heure: '23:30' });
  assert.deepStrictEqual(F.local(t, 'Europe/Berlin'), { jour: '2026-11-30', heure: '05:30' });
  // /moi expose le fuseau résolu de chaque établissement
  const moi = await appel('coord', 'GET', '/moi');
  assert.strictEqual(moi.body.etablissements.find((x) => x.id === ids.h).fuseau, 'America/Toronto');
  await pool.query('UPDATE etablissements SET fuseau_saisi = NULL, fuseau_auto = NULL WHERE id = $1', [ids.h]);
});

test('identité : fonction du modèle de profil, puis du poste ; heure locale ; quart en cours ou non', async () => {
  let r = await appel('ent', 'GET', `/moi/poste?etablissement_id=${ids.h}`);
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.nom, 'Prénoment Nom'); assert.strictEqual(r.body.fonction, 'Entretien'); assert.strictEqual(r.body.departement, null);
  assert.match(r.body.jour_local, /^\d{4}-\d{2}-\d{2}$/); assert.match(r.body.heure_locale, /^\d{2}:\d{2}$/);
  await pool.query(`INSERT INTO utilisateur_postes (utilisateur_id, etablissement_id, fonction, unite, zone, quart_debut, quart_fin) VALUES ($1, $2, 'Agente d''entretien', 'Médecine', 'Étage 2', '00:00', '23:59')`, [ids.ent, ids.h]);
  r = await appel('ent', 'GET', `/moi/poste?etablissement_id=${ids.h}`);
  assert.strictEqual(r.body.fonction, 'Agente d\'entretien'); assert.strictEqual(r.body.zone, 'Étage 2'); assert.strictEqual(r.body.quart.en_cours, true);
  // Un autre établissement : refusé (isolement)
  assert.strictEqual((await appel('ent', 'GET', `/moi/poste?etablissement_id=${ids.h2}`)).status, 403);
  // Quart de nuit
  const { quartEnCours } = require('../src/postes');
  assert.strictEqual(quartEnCours('22:00', '06:00', '23:15'), true); assert.strictEqual(quartEnCours('22:00', '06:00', '05:59'), true); assert.strictEqual(quartEnCours('22:00', '06:00', '12:00'), false);
});

test('administration des postes : direction seulement, établissement isolé, valeurs contrôlées, journalisé', async () => {
  const corps = { etablissement_id: ids.h, fonction: 'Coordonnatrice des lits', unite: 'Médecine', quart_debut: '08:00', quart_fin: '16:00' };
  assert.strictEqual((await appel('ent', 'PUT', `/admin/postes/${ids.coord}`, corps)).status, 403);
  assert.strictEqual((await appel('coord', 'PUT', `/admin/postes/${ids.coord}`, corps)).status, 403);
  assert.strictEqual((await appel('dir2', 'PUT', `/admin/postes/${ids.coord}`, corps)).status, 403);   // direction d'un autre établissement
  assert.strictEqual((await appel('dir', 'PUT', `/admin/postes/${ids.dir2}`, corps)).status, 404);     // employé d'un autre établissement
  assert.strictEqual((await appel('dir', 'PUT', `/admin/postes/${ids.coord}`, { ...corps, quart_debut: '25:00' })).status, 400);
  assert.strictEqual((await appel('dir', 'PUT', `/admin/postes/${ids.coord}`, { ...corps, quart_fin: '' })).status, 400);
  assert.strictEqual((await appel('dir', 'PUT', `/admin/postes/${ids.coord}`, { ...corps, fonction: 'x'.repeat(81) })).status, 400);
  const r = await appel('dir', 'PUT', `/admin/postes/${ids.coord}`, corps);
  assert.strictEqual(r.status, 200); assert.strictEqual(r.body.quart_debut, '08:00');
  const liste = await appel('dir', 'GET', `/admin/postes?etablissement_id=${ids.h}`);
  assert.strictEqual(liste.body.find((x) => x.id === ids.coord).fonction, 'Coordonnatrice des lits');
  assert.ok(!liste.body.some((x) => x.id === ids.dir2));
  assert.strictEqual((await appel('coord', 'GET', `/admin/postes?etablissement_id=${ids.h}`)).status, 403);
  const j = (await pool.query("SELECT detail FROM journal_admin WHERE action = 'Poste de travail modifié' ORDER BY id DESC LIMIT 1")).rows[0];
  assert.match(j.detail, /Coordonnatrice des lits/);
  assert.strictEqual((await appel('coord', 'GET', `/moi/poste?etablissement_id=${ids.h}`)).body.fonction, 'Coordonnatrice des lits');
});

test('périmètre de l\'agent et Accueil de l\'entretien : lits, civières, arrivées attendues, seuil par établissement', async () => {
  const lits = (await pool.query("SELECT id FROM lits WHERE etablissement_id = $1 AND etat = 'occupe' ORDER BY id LIMIT 2", [ids.h])).rows;
  for (const l of lits) await transaction(pool, (c) => changerEtat(c, pool, null, l.id, 'nettoyage', {}));
  const libre = (await pool.query("SELECT id FROM lits WHERE etablissement_id = $1 AND etat = 'libre' ORDER BY id LIMIT 1", [ids.h])).rows[0];
  await transaction(pool, (c) => changerEtat(c, pool, null, libre.id, 'reserve', {}));
  await pool.query(`UPDATE etablissements SET seuils_operations = '{"nettoyage": 1}' WHERE id = $1`, [ids.h]);
  await pool.query("UPDATE journal SET date = date WHERE false");
  let r = await appel('ent', 'GET', `/entretien/accueil?etablissement_id=${ids.h}`);
  assert.strictEqual(r.status, 200);
  assert.ok(r.body.kpis.lits_a_nettoyer >= 2); assert.ok(r.body.kpis.arrivees_attendues >= 1); assert.strictEqual(r.body.seuil_min, 1);
  assert.strictEqual(r.body.identite.fonction, 'Agente d\'entretien'); assert.strictEqual(r.body.hors_perimetre, 0);
  // Périmètre : un département sans correspondance retire ces ressources à l'agent (la coordination voit tout)
  await pool.query("UPDATE utilisateur_postes SET departement = 'Département inexistant' WHERE utilisateur_id = $1", [ids.ent]);
  r = await appel('ent', 'GET', `/entretien/cycle?etablissement_id=${ids.h}`);
  assert.strictEqual(r.body.en_cours.length, 0); assert.ok(r.body.hors_perimetre >= 2);
  const c = await appel('coord', 'GET', `/entretien/cycle?etablissement_id=${ids.h}`);
  assert.ok(c.body.en_cours.length >= 2);
  await pool.query('UPDATE utilisateur_postes SET departement = NULL WHERE utilisateur_id = $1', [ids.ent]);
  // OG : salutation par le prénom, ordre proposé fondé sur les ressources réelles
  const og = await appel('ent', 'GET', `/og/proactif?etablissement_id=${ids.h}`);
  const p = og.body.points.find((x) => /Bonjour Prénoment/.test(x.texte));
  assert.ok(p, JSON.stringify(og.body.points)); assert.match(p.texte, /Ordre proposé/);
  await pool.query(`UPDATE etablissements SET seuils_operations = '{}' WHERE id = $1`, [ids.h]);
});

test('seuils par opération : valeurs contrôlées', () => {
  const { seuilsValides } = require('../src/postes');
  assert.deepStrictEqual(seuilsValides({ nettoyage: 40, verification: 10 }), { nettoyage: 40, verification: 10 });
  assert.throws(() => seuilsValides({ nettoyage: 0 })); assert.throws(() => seuilsValides({ inconnu: 5 })); assert.throws(() => seuilsValides([1]));
});

test('import CSV : colonnes du poste facultatives, quart contrôlé', async () => {
  const imp = require('../src/import');
  const csv = 'nom,courriel,role,profil,fonction,departement,unite,etage,zone,quart\nAgent Import,agent.import@demo.arrimo,entretien,entretien,Agent d’entretien,,Médecine,2,Aile A,07:00-15:00\n';
  const v = await imp.verifier(pool, ids.h, 'utilisateurs', csv);
  assert.strictEqual(v.erreurs.length, 0, JSON.stringify(v.erreurs));
  const mauvais = await imp.verifier(pool, ids.h, 'utilisateurs', 'nom,courriel,role,quart\nX,x.import@demo.arrimo,entretien,7h-15h\n');
  assert.ok(mauvais.erreurs.some((e) => e.code === 'quart_invalide'));
});

test('absence : tâches ouvertes remises à la file du rôle, attribution refusée, retour à la normale', async () => {
  const t = (await pool.query(`INSERT INTO taches_etab (etablissement_id, type, titre, assigne_role, assigne_a) VALUES ($1, 'entretien', 'Chambre 201 à préparer', 'entretien', $2) RETURNING id`, [ids.h, ids.ent])).rows[0].id;
  const auj = (await appel('dir', 'GET', `/moi/poste?etablissement_id=${ids.h}`)).body.jour_local;
  assert.strictEqual((await appel('coord', 'PUT', `/admin/postes/${ids.ent}/absence`, { etablissement_id: ids.h, du: auj, au: auj })).status, 403);
  assert.strictEqual((await appel('dir', 'PUT', `/admin/postes/${ids.ent}/absence`, { etablissement_id: ids.h, du: auj, au: '2000-01-01' })).status, 400);
  let r = await appel('dir', 'PUT', `/admin/postes/${ids.ent}/absence`, { etablissement_id: ids.h, du: auj, au: auj, motif: 'formation' });
  assert.strictEqual(r.status, 200); assert.strictEqual(r.body.taches_remises, 1);
  assert.strictEqual((await pool.query('SELECT assigne_a FROM taches_etab WHERE id = $1', [t])).rows[0].assigne_a, null);
  assert.ok((await appel('ent', 'GET', `/moi/poste?etablissement_id=${ids.h}`)).body.absence);
  r = await appel('dir', 'POST', `/taches/${t}/attribuer`, { utilisateur_id: ids.ent });
  assert.strictEqual(r.status, 409); assert.strictEqual(r.body.code, 'agent_absent');
  assert.match((await pool.query("SELECT detail FROM journal WHERE action = 'Tâche attribuée' ORDER BY id DESC LIMIT 1")).rows[0].detail, /absence/);
  // Absence retirée : l'attribution redevient possible
  assert.strictEqual((await appel('dir', 'PUT', `/admin/postes/${ids.ent}/absence`, { etablissement_id: ids.h, du: null })).status, 200);
  assert.strictEqual((await appel('dir', 'POST', `/taches/${t}/attribuer`, { utilisateur_id: ids.ent })).status, 200);
  assert.strictEqual((await appel('ent', 'GET', `/moi/poste?etablissement_id=${ids.h}`)).body.absence, null);
});

test('performance de l\'entretien : responsables seulement, par agent, durées médianes', async () => {
  assert.strictEqual((await appel('ent', 'GET', `/entretien/performance?etablissement_id=${ids.h}`)).status, 403);
  assert.strictEqual((await appel('dir2', 'GET', `/entretien/performance?etablissement_id=${ids.h}`)).status, 403);
  const l = (await pool.query("SELECT id FROM lits WHERE etablissement_id = $1 AND etat = 'nettoyage' ORDER BY id LIMIT 1", [ids.h])).rows[0];
  await transaction(pool, (c) => changerEtat(c, pool, ids.ent, l.id, 'libre', {}));
  const r = await appel('coord', 'GET', `/entretien/performance?etablissement_id=${ids.h}&jours=30`);
  assert.strictEqual(r.status, 200); assert.strictEqual(r.body.jours, 30);
  const a = r.body.agents.find((x) => x.utilisateur_id === ids.ent);
  assert.ok(a && a.remises >= 1 && a.lits >= 1, JSON.stringify(r.body)); assert.ok(a.total_med >= 0);
});
