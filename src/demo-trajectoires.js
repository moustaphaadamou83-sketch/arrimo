'use strict';
/**
 * Démonstration des trajectoires interétablissements (5 déc. 2026) — environnement fictif seulement.
 * Déclenchée depuis SH (POST /api/sh/demo-trajectoires/peupler) après la création de la fiche MAH et des licences « trajectoires ».
 * Chaque scénario est saisi par l'API avec les comptes du personnel et du MAH (mêmes règles que l'interface) :
 * complet de bout en bout, en cours, refusé, annulé, sans place (attente + retard), place déclinée (retour en attente),
 * hébergement temporaire (place d'origine conservée), hôpital → milieu de vie (direct et MAH).
 * Rejouable : un scénario déjà présent (clé « demo-traj-… ») n'est jamais recréé.
 */
const { ErreurHttp } = require('./db');
const { hacherAsync } = require('./auth');
const { environnement } = require('./environnement');
const ECO = require('../db/provisionner-ecosysteme');
const TRJ = require('./trajectoires');

async function peupler(pool, base) {
  if (!['demo', 'recette'].includes(environnement()) && process.env.ARRIMO_PATIENTS_FICTIFS !== '1') throw new ErreurHttp(403, 'residents_reserve_demo');
  const mdp = process.env.DEMO_MOT_DE_PASSE;
  if (!mdp) throw new ErreurHttp(409, 'demo_mot_de_passe_absent');
  const bilan = { comptes: [], scenarios: [], avertissements: [] };
  const etab = async (code) => (await pool.query('SELECT * FROM etablissements WHERE code = $1 AND actif', [code])).rows[0];
  // 1. MAH : organisation créée par SH ; comptes d'agents (écran Intervenant, onglet Trajectoires)
  const P = ECO.PRESTATAIRES.find((p) => p.type === 'mecanisme_acces');
  const mah = (await pool.query(`SELECT id, nom FROM organisations_secours WHERE code = $1 AND actif AND 'mah' = ANY(profils)`, [P.code])).rows[0];
  if (!mah) throw new ErreurHttp(409, 'demo_mah_absent');
  const hash = await hacherAsync(mdp);
  for (const [nom, cle] of P.comptes) {
    const courriel = ECO.courrielPrestataire(P, cle);
    let u = (await pool.query('SELECT id FROM utilisateurs WHERE email = $1', [courriel])).rows[0];
    if (!u) u = (await pool.query(`INSERT INTO utilisateurs (email, nom, mot_de_passe_hash, role) VALUES ($1, $2, $3, 'intervenant') RETURNING id`, [courriel, `${nom} · ${mah.nom}`, hash])).rows[0];
    await pool.query('INSERT INTO utilisateur_organisations (utilisateur_id, organisation_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [u.id, mah.id]);
    bilan.comptes.push({ organisation: P.code, nom, courriel, role: 'intervenant (MAH)' });
  }
  // 2. Statut des ressources (public / conventionné) pour le circuit : déclaré seulement s'il manque
  for (const [code, statut] of [['CHSLD-ERA', 'public'], ['CHSLD-STL', 'conventionne']]) {
    const e = await etab(code); if (!e) continue;
    await pool.query(`INSERT INTO ressource_profils (etablissement_id, statut_ressource) VALUES ($1, $2) ON CONFLICT (etablissement_id) DO NOTHING`, [e.id, statut]);
  }
  const deja = (await pool.query(`SELECT count(*)::int n FROM trajectoires WHERE cle_idempotence LIKE 'demo-traj-%'`)).rows[0].n;
  if (deja) return { ...bilan, deja: true, trajectoires: deja };

  // 3. Sessions par l'API
  const appel = async (jeton, methode, chemin, corps) => {
    const r = await fetch(`${base}/api${chemin}`, { method: methode, headers: { 'Content-Type': 'application/json', ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}) }, body: corps ? JSON.stringify(corps) : undefined });
    const d = await r.json().catch(() => null);
    if (!r.ok) { const x = new ErreurHttp(r.status === 401 ? 409 : r.status, d?.code || 'demo_trajectoires_echec', d?.vars || {}); x.chemin = `${methode} ${chemin.split('?')[0]}`; throw x; }
    return d;
  };
  const sessions = new Map();
  const jeton = async (courriel) => { if (!sessions.has(courriel)) sessions.set(courriel, (await appel(null, 'POST', '/connexion', { email: courriel, mot_de_passe: mdp })).token); return sessions.get(courriel); };
  // Compte fictif d'un établissement par rôle (coordination de préférence) ; mot de passe de démonstration
  const compte = async (e, roles) => (await pool.query(`SELECT u.email FROM utilisateurs u JOIN utilisateur_etablissements ue ON ue.utilisateur_id = u.id
    WHERE ue.etablissement_id = $1 AND u.actif AND u.role = ANY($2) AND (u.email LIKE '%.example.invalid' OR u.email LIKE '%@demo.arrimo') ORDER BY (u.email LIKE 'coordination.%') DESC, u.id LIMIT 1`, [e.id, roles])).rows[0]?.email;
  const agent = await jeton(ECO.courrielPrestataire(P, P.comptes[0][1]));
  const E = {}; for (const c of ['RPA-JAR', 'RPA-TIL', 'RI-RUIS', 'RTF-LEM', 'CHSLD-ERA', 'CHSLD-STL', 'HX']) E[c] = await etab(c);
  const pris = new Set();
  const resident = async (e) => {
    const r = (await pool.query(`SELECT r.id FROM residents r WHERE r.etablissement_id = $1 AND r.statut = 'present' AND r.id <> ALL($2)
      AND NOT EXISTS (SELECT 1 FROM trajectoires t WHERE t.resident_id = r.id AND t.statut = 'en_cours')
      AND NOT EXISTS (SELECT 1 FROM parcours_hospitaliers p WHERE p.resident_id = r.id AND p.statut = 'ouvert')
      AND NOT EXISTS (SELECT 1 FROM coordinations c WHERE c.resident_id = r.id AND c.statut IN ('preparee', 'envoyee', 'acceptee', 'en_cours')) ORDER BY r.id DESC LIMIT 1`, [e.id, [...pris]])).rows[0];
    if (!r) throw new ErreurHttp(409, 'demo_resident_libre_absent', { etab: e.code }); pris.add(r.id); return r.id;
  };
  const litLibre = async (e) => (await pool.query(`SELECT id, version FROM lits WHERE etablissement_id = $1 AND etat = 'libre' AND actif ORDER BY id LIMIT 1`, [e.id])).rows[0];
  const versionDe = async (id) => (await pool.query('SELECT version FROM trajectoires WHERE id = $1', [id])).rows[0].version;
  const act = async (j, id, corps) => appel(j, 'POST', `/trajectoires/${id}/action`, { ...corps, version: await versionDe(id) });
  const genreDe = async (e) => TRJ.genre(pool, e);
  const avancer = async (t, jusque, { origine, destination, destId = null }) => {
    const l = t.etapes_prevues; let i = l.indexOf(t.etape) + 1;
    for (; i <= l.indexOf(jusque); i += 1) {
      const etape = l[i]; const resp = { ...t, etape: l[i - 1] };
      const qui = ['evaluation_requise', 'evaluation_realisee', 'orientation_autorisee', 'attente_place'].includes(etape) || (etape === 'place_confirmee' && t.circuit === 'mah') ? 'mah'
        : etape === 'transport' ? 'origine' : 'destination';
      const j = qui === 'mah' ? agent : qui === 'origine' ? origine : destination;
      const corps = { action: 'etape', etape };
      if (etape === 'attente_place' && !t._attente) continue;   // place libre : attente sautée
      if (etape === 'place_confirmee' && t.circuit === 'mah') corps.destination_id = destId;
      if (etape === 'preparation') { const dest = (await pool.query('SELECT destination_id FROM trajectoires WHERE id = $1', [t.id])).rows[0].destination_id; corps.lit_id = (await litLibre({ id: dest })).id; }
      if (etape === 'reception') {
        // Chambre préparée par l'entretien de la ressource (ou son responsable s'il n'y a pas d'entretien)
        const dest = (await pool.query('SELECT destination_id, lit_id FROM trajectoires WHERE id = $1', [t.id])).rows[0];
        const ent = await compte({ id: dest.destination_id }, ['entretien']); const je = ent ? await jeton(ent) : destination;
        for (const x of (await pool.query(`SELECT id FROM taches_etab WHERE lit_id = $1 AND statut IN ('a_faire', 'en_cours')`, [dest.lit_id])).rows) await appel(je, 'POST', `/chsld/taches/${x.id}/statut`, { statut: 'faite' });
      }
      await act(j, t.id, corps);
    }
  };
  const essayer = async (nom, fn) => { try { const r = await fn(); bilan.scenarios.push({ scenario: nom, ...r }); } catch (x) { bilan.avertissements.push(`${nom} : ${x.code || x.message}${x.chemin ? ` (${x.chemin})` : ''}`); } };
  const creer = async (j, corps) => appel(j, 'POST', '/trajectoires', { consentement: { par: 'usager' }, ...corps });
  const co = async (code) => jeton(await compte(E[code], ['coordonnateur', 'admin_etab']));
  const gERA = E['CHSLD-ERA'] && await genreDe(E['CHSLD-ERA']); const gSTL = E['CHSLD-STL'] && await genreDe(E['CHSLD-STL']);

  // A. RPA avec soins → CHSLD public par le MAH, de la demande à l'admission terminée
  await essayer('A · RPA → CHSLD public (MAH), complet', async () => {
    const t = await creer(await co('RPA-JAR'), { etablissement_id: E['RPA-JAR'].id, type: 'admission_permanente', resident_id: await resident(E['RPA-JAR']), destination_genre: gERA, mah_organisation_id: mah.id, cle: 'demo-traj-A-0001' });
    await avancer(t, 'admission_terminee', { origine: await co('RPA-JAR'), destination: await co('CHSLD-ERA'), destId: E['CHSLD-ERA'].id });
    return { numero: t.numero, etat: 'admission terminée' };
  });
  // B. RPA → RPA (privé, admission directe, convention « transferts ») : complet, sans étape MAH
  await essayer('B · RPA → RPA (direct), complet', async () => {
    const t = await creer(await co('RPA-TIL'), { etablissement_id: E['RPA-TIL'].id, type: 'changement_milieu', resident_id: await resident(E['RPA-TIL']), destination_id: E['RPA-JAR'].id, cle: 'demo-traj-B-0001' });
    await avancer(t, 'admission_terminee', { origine: await co('RPA-TIL'), destination: await co('RPA-JAR') });
    return { numero: t.numero, etat: 'admission terminée' };
  });
  // C. RI → CHSLD conventionné : aucune place, attente au MAH, retard signalé
  await essayer('C · RI → CHSLD (MAH), aucune place : attente + retard', async () => {
    const t = await creer(await co('RI-RUIS'), { etablissement_id: E['RI-RUIS'].id, type: 'admission_permanente', resident_id: await resident(E['RI-RUIS']), destination_genre: gSTL, mah_organisation_id: mah.id, cle: 'demo-traj-C-0001' });
    await avancer({ ...t, _attente: true }, 'attente_place', { origine: null, destination: null });
    await act(agent, t.id, { action: 'retard', motif: 'aucune_place' });
    return { numero: t.numero, etat: 'attente de place, retard « aucune place »' };
  });
  // D. RTF → CHSLD : refus du MAH (non admissible) après évaluation
  await essayer('D · RTF → CHSLD (MAH), refus non admissible', async () => {
    const t = await creer(await co('RTF-LEM'), { etablissement_id: E['RTF-LEM'].id, type: 'admission_permanente', resident_id: await resident(E['RTF-LEM']), destination_genre: gERA, mah_organisation_id: mah.id, cle: 'demo-traj-D-0001' });
    await avancer(t, 'evaluation_realisee', {});
    await act(agent, t.id, { action: 'refuser', motif: 'non_admissible' });
    return { numero: t.numero, etat: 'refusée (non admissible)' };
  });
  // E. RPA → RI : place attribuée par le MAH puis déclinée par la RI (capacité) → retour en attente de place
  await essayer('E · RPA → RI (MAH), place déclinée, retour en attente', async () => {
    const t = await creer(await co('RPA-JAR'), { etablissement_id: E['RPA-JAR'].id, type: 'changement_milieu', resident_id: await resident(E['RPA-JAR']), destination_genre: 'ri', mah_organisation_id: mah.id, cle: 'demo-traj-E-0001' });
    await avancer(t, 'place_confirmee', { destId: E['RI-RUIS'].id });
    await act(await co('RI-RUIS'), t.id, { action: 'decliner_place', motif: 'capacite_insuffisante' });
    return { numero: t.numero, etat: 'retour en attente de place' };
  });
  // F. Hébergement temporaire RPA → CHSLD (MAH) : terminé, place d'origine conservée
  await essayer('F · RPA → CHSLD hébergement temporaire (MAH), complet', async () => {
    const fin = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
    const t = await creer(await co('RPA-JAR'), { etablissement_id: E['RPA-JAR'].id, type: 'hebergement_temporaire', fin_prevue_le: fin, resident_id: await resident(E['RPA-JAR']), destination_genre: gERA, mah_organisation_id: mah.id, cle: 'demo-traj-F-0001' });
    await avancer(t, 'admission_terminee', { origine: await co('RPA-JAR'), destination: await co('CHSLD-ERA'), destId: E['CHSLD-ERA'].id });
    return { numero: t.numero, etat: 'hébergement temporaire en cours (place d’origine conservée)' };
  });
  // G. CHSLD → CHSLD : changement de milieu annulé par l'origine (choix de l'usager)
  await essayer('G · CHSLD → CHSLD (MAH), annulé', async () => {
    const t = await creer(await co('CHSLD-ERA'), { etablissement_id: E['CHSLD-ERA'].id, type: 'changement_milieu', resident_id: await resident(E['CHSLD-ERA']), destination_genre: gSTL, mah_organisation_id: mah.id, cle: 'demo-traj-G-0001' });
    await avancer(t, 'evaluation_requise', {});
    await act(await co('CHSLD-ERA'), t.id, { action: 'annuler', motif: 'choix_usager' });
    return { numero: t.numero, etat: 'annulée (choix de l’usager)' };
  });
  // H. CHSLD → RPA (privé, direct) : place confirmée, préparation en cours
  await essayer('H · CHSLD → RPA (direct), préparation', async () => {
    const t = await creer(await co('CHSLD-STL'), { etablissement_id: E['CHSLD-STL'].id, type: 'changement_milieu', resident_id: await resident(E['CHSLD-STL']), destination_id: E['RPA-TIL'].id, cle: 'demo-traj-H-0001' });
    await avancer(t, 'preparation', { destination: await co('RPA-TIL') });
    return { numero: t.numero, etat: 'chambre en préparation' };
  });
  // I. Hôpital → RPA (direct) et J. Hôpital → CHSLD (MAH) : patients des lits occupés de l'hôpital X
  const litsHx = E.HX ? (await pool.query(`SELECT id FROM lits WHERE etablissement_id = $1 AND etat = 'occupe' AND patient_ref IS NOT NULL ORDER BY id DESC LIMIT 2`, [E.HX.id])).rows : [];
  const id = (p, n) => ({ prenom: p, nom: n, date_naissance: '1938-04-12' });
  if (litsHx[0]) await essayer('I · Hôpital → RPA (direct), en transport', async () => {
    const t = await creer(await co('HX'), { etablissement_id: E.HX.id, type: 'admission_permanente', lit_id: litsHx[0].id, destination_id: E['RPA-TIL'].id, identite: id('Rolande', 'Bélanger'), cle: 'demo-traj-I-0001' });
    await avancer(t, 'transport', { origine: await co('HX'), destination: await co('RPA-TIL') });
    return { numero: t.numero, etat: 'en transport vers la RPA' };
  });
  if (litsHx[1]) await essayer('J · Hôpital → CHSLD public (MAH), orientation autorisée', async () => {
    const t = await creer(await co('HX'), { etablissement_id: E.HX.id, type: 'admission_permanente', lit_id: litsHx[1].id, destination_genre: gERA, mah_organisation_id: mah.id, identite: id('Gilles', 'Paquette'), cle: 'demo-traj-J-0001' });
    await avancer(t, 'orientation_autorisee', {});
    return { numero: t.numero, etat: 'orientation autorisée, place à attribuer' };
  });
  for (const j of sessions.values()) await appel(j, 'POST', '/deconnexion').catch(() => {});
  return bilan;
}
module.exports = { peupler };
