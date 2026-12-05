'use strict';
/**
 * Démonstration « Continuité des soins » et « Arrimo Network » (cahier ultime du 4 déc. 2026) — environnement fictif seulement.
 * Déclenchée depuis SH (POST /api/sh/demo-continuite/peupler, clé de service), après la création des démonstrations CHSLD et RPA.
 * - Réseau fictif « Réseau de démonstration de l’Estrie fictive » avec les milieux de vie de démonstration présents (CHSLD-ERA,
 *   CHSLD-STL, RPA-PINS), un CLSC fictif (organisation prestataire) et son compte d'intervenant (domaine @clsc.example.invalid).
 * - Conventions de partage explicites : entre milieux de vie (parcours, transferts, messagerie, événements), avec le CLSC
 *   (interventions, messagerie). Arrimo Network activé seulement pour ces établissements fictifs.
 * - Scénarios saisis par l'API avec les comptes de démonstration existants (mêmes règles que l'interface) : un parcours hospitalier
 *   autonome en cours (hôpital sans compte), un retour annoncé, une demande au CLSC, des interventions du jour, un incident.
 * Rejouable : si le réseau existe déjà, rien n'est recréé.
 */
const { ErreurHttp } = require('./db');
const { hacherAsync } = require('./auth');
const { environnement } = require('./environnement');
const { courrielDe, CHSLD, RPA } = require('../db/provisionner-chsld');
const RC = require('./reseau-coordination');

const RESEAU = { code: 'RES-DEMO', nom: 'Réseau de démonstration (fictif)', type: 'territorial' };
// CLSC : l'organisation existante de la démonstration (DEMO-CLSC, créée par SH) ; créée seulement si elle manque (jamais de doublon)
const CLSC = { code: 'DEMO-CLSC', nom: 'CLSC de démonstration', courriel: 'intervenant.demo@clsc.example.invalid' };

async function peupler(pool, base) {
  if (!['demo', 'recette'].includes(environnement()) && process.env.ARRIMO_PATIENTS_FICTIFS !== '1') throw new ErreurHttp(403, 'residents_reserve_demo');
  const mdp = process.env.DEMO_MOT_DE_PASSE;
  if (!mdp) throw new ErreurHttp(409, 'demo_mot_de_passe_absent');
  // Milieux de vie de démonstration présents : CHSLD et RPA créés par SH, ou tout milieu fictif doté d'un compte de coordination fictif
  const liste = [...CHSLD, ...RPA];
  const etabs = (await pool.query(`SELECT e.id, e.code, e.config_id, (SELECT u.email FROM utilisateurs u JOIN utilisateur_etablissements ue ON ue.utilisateur_id = u.id
        WHERE ue.etablissement_id = e.id AND u.actif AND u.email LIKE 'coordination.%@%.example.invalid' ORDER BY u.id LIMIT 1) AS courriel
      FROM etablissements e WHERE e.type_etablissement = 'chsld' AND e.module_actif AND (e.code = ANY($1) OR EXISTS (SELECT 1 FROM utilisateurs u
        JOIN utilisateur_etablissements ue ON ue.utilisateur_id = u.id WHERE ue.etablissement_id = e.id AND u.email LIKE 'coordination.%@%.example.invalid')) ORDER BY e.code`, [liste.map((c) => c.code)])).rows;
  if (!etabs.length) throw new ErreurHttp(409, 'demo_chsld_absents');
  const HOPITAL = 'Hôpital régional fictif (sans Arrimo)';
  const fait = async (id) => (await pool.query('SELECT 1 FROM parcours_hospitaliers WHERE etablissement_id = $1 AND hopital_libre = $2', [id, HOPITAL])).rowCount > 0;
  if ((await pool.query('SELECT 1 FROM reseaux_coordination WHERE code = $1', [RESEAU.code])).rowCount && (await Promise.all(etabs.map((e) => fait(e.id)))).every(Boolean)) return { cree: false, deja: true };
  // Arrimo Network activé pour ces établissements fictifs seulement
  await pool.query(`UPDATE etablissements SET modules = COALESCE(modules, '{}'::jsonb) || '{"reseau_coordination": true}' WHERE id = ANY($1)`, [etabs.map((e) => e.id)]);
  // CLSC fictif (organisation prestataire) et son intervenant
  let org = (await pool.query('SELECT id FROM organisations_secours WHERE code = $1', [CLSC.code])).rows[0];
  if (!org) org = (await pool.query(`INSERT INTO organisations_secours (code, nom, type, config_id, profils) VALUES ($1, $2, 'prestataire', (SELECT id FROM config_pays WHERE code NOT LIKE '%-CHSLD' ORDER BY id LIMIT 1), '{visites}') RETURNING id`, [CLSC.code, CLSC.nom])).rows[0];
  let interv = (await pool.query('SELECT id FROM utilisateurs WHERE email = $1', [CLSC.courriel])).rows[0];
  if (!interv) interv = (await pool.query(`INSERT INTO utilisateurs (email, nom, mot_de_passe_hash, role) VALUES ($1, 'Intervenante CLSC (fictive)', $2, 'intervenant') RETURNING id`, [CLSC.courriel, await hacherAsync(mdp)])).rows[0];
  await pool.query('INSERT INTO utilisateur_organisations VALUES ($1, $2) ON CONFLICT DO NOTHING', [interv.id, org.id]);
  await RC.shEnregistrerReseau(pool, RESEAU);
  for (const e of etabs) await RC.shMembre(pool, { reseau_code: RESEAU.code, etablissement_code: e.code });
  await RC.shMembre(pool, { reseau_code: RESEAU.code, organisation_code: CLSC.code });
  for (let i = 0; i < etabs.length; i += 1) {
    await RC.shConventionAssuree(pool, { etablissement_code: etabs[i].code, partenaire_organisation_code: CLSC.code, reseau_code: RESEAU.code, services: ['interventions', 'messagerie'] });
    for (let j = i + 1; j < etabs.length; j += 1) {
      await RC.shConventionAssuree(pool, { etablissement_code: etabs[i].code, partenaire_etablissement_code: etabs[j].code, reseau_code: RESEAU.code, services: ['parcours', 'transferts', 'messagerie', 'evenements'], niveau: 'liaison_minimale' });
    }
  }
  // Scénarios par l'API (connexion normale du compte de coordination de chaque milieu de vie)
  const appel = async (jeton, methode, chemin, corps) => {
    const r = await fetch(`${base}/api${chemin}`, { method: methode, headers: { 'Content-Type': 'application/json', ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}) }, body: corps ? JSON.stringify(corps) : undefined });
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new ErreurHttp(r.status === 401 ? 409 : r.status, d?.code || 'demo_chsld_echec', d?.vars || {});
    return d;
  };
  const scenarios = [];
  const ilYa = (h) => new Date(Date.now() - h * 3600000).toISOString();
  for (const e of etabs) {
    const fiche = liste.find((c) => c.code === e.code);
    const courriel = e.courriel || (fiche && courrielDe(fiche, 'coordination'));
    if (!courriel) continue;
    let jeton;
    try { jeton = (await appel(null, 'POST', '/connexion', { email: courriel, mot_de_passe: mdp })).token; } catch { continue; }
    try {
      if (await fait(e.id)) continue;
      // Résidents présents sans hospitalisation ni transfert déjà en cours (moteur de coordination existant)
      const res = (await appel(jeton, 'GET', `/continuite/residents?etablissement_id=${e.id}`)).residents.filter((r) => r.statut === 'present' && !r.parcours);
      const libres = (await pool.query(`SELECT r.id FROM residents r WHERE r.id = ANY($1) AND NOT EXISTS (SELECT 1 FROM coordinations c WHERE c.resident_id = r.id
        AND c.statut IN ('preparee', 'envoyee', 'acceptee', 'en_cours'))`, [res.map((r) => r.id)])).rows.map((r) => r.id);
      res.splice(0, res.length, ...res.filter((r) => libres.includes(r.id)));
      if (res.length < 4) continue;
      // 1. Parcours autonome en cours : départ confirmé, arrivée aux urgences déclarée par téléphone (hôpital sans compte Arrimo)
      const p1 = await appel(jeton, 'POST', '/continuite/parcours', { etablissement_id: e.id, resident_id: res[0].id, hopital_libre: HOPITAL, decision: true, source: 'sur_place', survenu_le: ilYa(5) });
      await appel(jeton, 'POST', `/continuite/parcours/${p1.id}/etape`, { etape: 'depart', source: 'sur_place', survenu_le: ilYa(4.5) });
      await appel(jeton, 'POST', `/continuite/parcours/${p1.id}/etape`, { etape: 'arrivee_urgences', niveau: 'declare', source: 'appel', source_detail: 'Poste de l’urgence', survenu_le: ilYa(4) });
      // 2. Retour annoncé pour demain : tableau de préparation partiellement rempli
      const p2 = await appel(jeton, 'POST', '/continuite/parcours', { etablissement_id: e.id, resident_id: res[1].id, hopital_libre: HOPITAL, decision: true, source: 'sur_place', survenu_le: ilYa(72) });
      await appel(jeton, 'POST', `/continuite/parcours/${p2.id}/etape`, { etape: 'depart', source: 'sur_place', survenu_le: ilYa(71) });
      await appel(jeton, 'POST', `/continuite/parcours/${p2.id}/etape`, { etape: 'hospitalisation', niveau: 'confirme', source: 'appel', survenu_le: ilYa(70) });
      await appel(jeton, 'POST', `/continuite/parcours/${p2.id}/etape`, { etape: 'retour_annonce', source: 'courriel', retour_prevu_le: new Date(Date.now() + 26 * 3600000).toISOString() });
      await appel(jeton, 'PUT', `/continuite/parcours/${p2.id}/preparation/transport`, { statut: 'confirme' });
      // 3. Demande au CLSC (partenaire connecté sous convention) et interventions internes du jour
      await appel(jeton, 'POST', '/continuite/interventions', { etablissement_id: e.id, resident_id: res[2].id, modele: 'visite_infirmiere_clsc', partenaire_organisation_id: org.id,
        prevue_le: new Date(Date.now() + 20 * 3600000).toISOString() });
      await appel(jeton, 'POST', '/continuite/interventions', { etablissement_id: e.id, resident_id: res[3].id, titre: 'Accompagnement à la marche', type_service: 'accompagnement', assigne_role: 'equipe_soins',
        prevue_le: new Date(Date.now() + 2 * 3600000).toISOString() });
      // 4. Incident à suivre (non urgent)
      await appel(jeton, 'POST', '/continuite/incidents', { etablissement_id: e.id, type: 'transport_manque', description: 'Transport adapté non présenté pour le rendez-vous de 10 h (fictif).' });
      scenarios.push({ etablissement: e.code, parcours: [p1.numero, p2.numero] });
    } finally { await appel(jeton, 'POST', '/deconnexion').catch(() => {}); }
  }
  // Un message du CLSC vers le premier milieu de vie
  try {
    const j = (await appel(null, 'POST', '/connexion', { email: CLSC.courriel, mot_de_passe: mdp })).token;
    await appel(j, 'POST', '/reseau/messages', { a_etablissement_id: etabs[0].id, sujet: 'Disponibilités de la semaine', corps: 'Bonjour, nous avons deux plages libres jeudi matin pour des visites infirmières (démonstration fictive).' });
    await appel(j, 'POST', '/deconnexion').catch(() => {});
  } catch { /* messagerie facultative pour la démonstration */ }
  return { cree: true, reseau: RESEAU.code, etablissements: etabs.map((e) => e.code), organisation: CLSC.code, comptes: [CLSC.courriel], scenarios };
}
module.exports = { peupler, RESEAU, CLSC };
