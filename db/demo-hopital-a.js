'use strict';
/**
 * Démonstration seulement (ARRIMO_ENV=demo), 4 déc. 2026 : patients FICTIFS de l'Hôpital A (HX) pour la présentation.
 * - 4 patients NSA : fiche fictive (prénom, nom, date de naissance), lit occupé, statut NSA daté, orientation, besoins
 *   (aides, chambre, langue, municipalité de la famille) ; aucun diagnostic.
 * - 6 patients à l'urgence : fiche fictive, civière occupée depuis une heure d'arrivée réaliste ; 4 d'entre eux ont une
 *   demande de lit (service, priorité, besoins d'isolement ou de télémétrie), 2 sont encore en évaluation.
 * Tout passe par les mêmes règles que l'interface (patients.js, regles.js, terrain.js, nsa-besoins.js) et est journalisé.
 * Rejouable : un patient déjà présent (même identité) n'est pas recréé. Aucune donnée réelle, aucune donnée clinique.
 */
const { creerPool, transaction } = require('../src/db');
const { changerEtat, changerEtatCiviere } = require('../src/regles');
const { estDemo } = require('../src/environnement');

const NSA = [
  { prenom: 'Gérard', nom: 'Bélanger', date_naissance: '1938-05-11', orientation: 'chsld', jours: 41, besoins: { codes: ['fauteuil', 'leve_personne'], chambre_sexe: 'M', langue: 'fr', municipalite_famille: 'Trois-Rivières' } },
  { prenom: 'Monique', nom: 'Thibodeau', date_naissance: '1942-10-03', orientation: 'chsld', jours: 18, besoins: { codes: ['unite_securisee', 'marchette'], chambre_sexe: 'F', langue: 'fr', municipalite_famille: 'Shawinigan' } },
  { prenom: 'Arthur', nom: 'McNeil', date_naissance: '1945-01-27', orientation: 'rpa', jours: 7, besoins: { codes: ['marchette'], chambre_sexe: 'indifferent', langue: 'en', municipalite_famille: 'Bécancour' } },
  { prenom: 'Denise', nom: 'Paquette', date_naissance: '1950-07-19', orientation: 'readaptation', jours: 2, besoins: { codes: ['oxygene'], chambre_sexe: 'F', langue: 'fr', municipalite_famille: 'Nicolet' } },
];
// heures = depuis l'arrivée ; demande = service, priorité et besoins de la demande de lit (absente : patient en évaluation)
const URGENCE = [
  { prenom: 'Sylvain', nom: 'Bouchard', date_naissance: '1958-02-14', heures: 26, demande: { type: 'MED', priorite: 'p1', besoins: { besoin_telemetrie: true } } },
  { prenom: 'Nathalie', nom: 'Caron', date_naissance: '1971-08-30', heures: 14, demande: { type: 'CHIR', priorite: 'p2', besoins: {} } },
  { prenom: 'Robert', nom: 'Gingras', date_naissance: '1949-11-05', heures: 9, demande: { type: 'MED', priorite: 'p2', besoins: { besoin_isolement: true } } },
  { prenom: 'Chantal', nom: 'Morin', date_naissance: '1983-04-22', heures: 5, demande: { type: 'MED', priorite: 'p3', besoins: {} } },
  { prenom: 'Kevin', nom: 'Lapointe', date_naissance: '1996-12-09', heures: 2 },
  { prenom: 'Pierrette', nom: 'Dion', date_naissance: '1940-06-16', heures: 1 },
];

async function utilisateur(pool, etabId) {
  const u = (await pool.query(`SELECT u.id, u.nom, u.email, u.role, array_agg(ue.etablissement_id) AS etabs FROM utilisateurs u
      JOIN utilisateur_etablissements ue ON ue.utilisateur_id = u.id
    WHERE u.actif AND u.role = 'coordonnateur' AND u.id IN (SELECT utilisateur_id FROM utilisateur_etablissements WHERE etablissement_id = $1)
    GROUP BY u.id ORDER BY (u.email = 'hopital.a@demo.arrimo') DESC, u.id LIMIT 1`, [etabId])).rows[0];
  if (!u) throw new Error('Aucun compte de coordination à l’Hôpital A.');
  return { ...u, etabs: u.etabs.map(Number), gestionnaire: false, admin: false, langue: 'fr' };
}
const dejaLa = (pool, etabId, p) => pool.query(`SELECT id, reference FROM patients WHERE etablissement_id = $1 AND nom = $2 AND prenom = $3 AND date_naissance = $4
  AND parcours NOT IN ('sorti', 'annule', 'transfere') ORDER BY id DESC LIMIT 1`, [etabId, p.nom, p.prenom, p.date_naissance]).then((r) => r.rows[0]);

async function preparerHopitalA(pool, { journal = console.log } = {}) {
  if (!estDemo()) throw new Error('Réservé à l’environnement de démonstration (ARRIMO_ENV=demo).');
  const patients = require('../src/patients'); const terrain = require('../src/terrain'); const besoins = require('../src/nsa-besoins');
  const hx = (await pool.query("SELECT id, config_id FROM etablissements WHERE code = 'HX'")).rows[0];
  if (!hx) throw new Error('Hôpital A (HX) introuvable.');
  const u = await utilisateur(pool, hx.id);
  const res = { nsa: 0, urgence: 0, demandes: 0 };

  // 1. Patients NSA
  for (const p of NSA) {
    if (await dejaLa(pool, hx.id, p)) { journal(`NSA déjà en place : ${p.prenom} ${p.nom}`); continue; }
    const lit = (await pool.query(`SELECT l.id FROM lits l JOIN types_unite t ON t.id = l.type_id WHERE l.etablissement_id = $1 AND l.etat = 'libre' AND l.actif
      AND t.code IN ('MED', 'CHIR') ORDER BY (t.code = 'MED') DESC, l.id LIMIT 1`, [hx.id])).rows[0];
    if (!lit) { journal('Plus de lit libre en médecine ou chirurgie : NSA suivants non créés.'); break; }
    const fiche = await patients.creerPatient(pool, u, hx.id, { ...p, confirmer_doublon: true }, { parcours: 'hospitalise', arrivee: new Date(Date.now() - (p.jours + 5) * 86400000) });
    await transaction(pool, async (c) => {
      await changerEtat(c, pool, u.id, lit.id, 'reserve', { patientRef: fiche.reference, detail: 'Admission (démonstration)' });
      await changerEtat(c, pool, u.id, lit.id, 'occupe', { detail: 'Admission (démonstration)' });
    });
    const depuis = new Date(Date.now() - p.jours * 86400000).toISOString().slice(0, 10);
    await terrain.designerNsa(pool, u, lit.id, { orientation: p.orientation, depuis });
    await besoins.modifier(pool, u, lit.id, p.besoins);
    res.nsa += 1; journal(`NSA : ${p.prenom} ${p.nom} (${fiche.reference}), ${p.orientation}, ${p.jours} j`);
  }

  // 2. Patients à l'urgence (civière) et demandes de lit
  for (const p of URGENCE) {
    if (await dejaLa(pool, hx.id, p)) { journal(`Urgence déjà en place : ${p.prenom} ${p.nom}`); continue; }
    const civ = (await pool.query(`SELECT id FROM civieres WHERE etablissement_id = $1 AND etat = 'libre' AND actif ORDER BY id LIMIT 1`, [hx.id])).rows[0];
    if (!civ) { journal('Plus de civière libre : patients suivants non créés.'); break; }
    const arrivee = new Date(Date.now() - p.heures * 3600000);
    const fiche = await patients.creerPatient(pool, u, hx.id, { ...p, confirmer_doublon: true }, { parcours: 'urgence', arrivee });
    await transaction(pool, (c) => changerEtatCiviere(c, pool, u.id, civ.id, 'occupee', { patientRef: fiche.reference, arrivee: arrivee.toISOString(), detail: `Patient placé : ${fiche.reference}` }));
    res.urgence += 1;
    if (p.demande) {
      const type = (await pool.query('SELECT id FROM types_unite WHERE config_id = $1 AND code = $2', [hx.config_id, p.demande.type])).rows[0];
      await terrain.creerDemande(pool, u, { etablissement_id: hx.id, provenance: 'urgence', civiere_id: civ.id, type_id: type.id, priorite: p.demande.priorite, besoins: p.demande.besoins });
      await pool.query(`UPDATE demandes_admission SET cree_le = $3 WHERE etablissement_id = $1 AND patient_ref = $2 AND statut = 'attente'`,
        [hx.id, fiche.reference, new Date(arrivee.getTime() + 90 * 60000)]);   // demande faite 1 h 30 après l'arrivée (ancienneté réaliste)
      await pool.query(`UPDATE patients SET parcours = 'attente_lit' WHERE etablissement_id = $1 AND reference = $2`, [hx.id, fiche.reference]);
      res.demandes += 1;
    }
    journal(`Urgence : ${p.prenom} ${p.nom} (${fiche.reference}) depuis ${p.heures} h${p.demande ? `, demande de lit ${p.demande.type} ${p.demande.priorite.toUpperCase()}` : ', en évaluation'}`);
  }
  return res;
}

if (require.main === module) {
  const pool = creerPool(process.env.DATABASE_URL);
  preparerHopitalA(pool).then((r) => { console.log(JSON.stringify(r)); return pool.end(); }).catch(async (e) => { console.error(e.message); await pool.end(); process.exit(1); });
}
module.exports = { preparerHopitalA, NSA, URGENCE };
