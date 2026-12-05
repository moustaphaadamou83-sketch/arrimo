'use strict';
/**
 * Événements métier communs (cahier ultime du 4 déc. 2026, §20 ; addendum Arrimo Network). UN journal, réutilisé par tous les modules
 * de continuité : une action saisie une seule fois alimente les modules concernés et autorisés.
 *
 * Fiabilité :
 * - Idempotence : clé unique (cle) ; un événement reçu deux fois est reconnu (doublon) et n'a aucun second effet.
 * - Ordonnancement : identifiant croissant ; les lectures (Sillage, Chrono) trient par heure réelle puis par identifiant.
 * - Transactions : les consommateurs ESSENTIELS (statut du résident, mouvements, tâches de suivi, Sillage) s'exécutent dans la même
 *   transaction que l'action : tout ou rien, jamais une action à moitié enregistrée.
 * - Reprise : les consommateurs SECONDAIRES (notifications, signal en direct, Chrono, partenaires) s'exécutent après validation ;
 *   un échec est noté (a_reprendre) et repris par `reprendre` (toutes les 2 min) : une panne des notifications ne fait disparaître
 *   aucune action essentielle.
 * - Aucune donnée clinique dans la charge : numéros, références, étapes, heures, niveaux de confirmation.
 */
const crypto = require('node:crypto');

const TYPES = [
  'IncidentReported', 'TransferRequested', 'LiaisonSheetPrepared', 'ResidentDeparted', 'HospitalArrivalConfirmed', 'HospitalAdmissionConfirmed',
  'InformationRecorded', 'DischargeAnnounced', 'ReturnPreparationStarted', 'TransportAssigned', 'ResidentReturned', 'ServicesResumed', 'PathwayClosed',
  'InterventionRequested', 'InterventionAccepted', 'InterventionRefused', 'InterventionScheduled', 'InterventionStarted', 'InterventionCompleted',
  'InterventionConfirmed', 'InterventionNotDone', 'InterventionCancelled', 'InterventionPostponed', 'TaskOverdue', 'RoomReady',
  'IncidentClosed', 'ExternalAccessGranted', 'ExternalAccessRevoked', 'NetworkMessageSent', 'IdentityLinked',
  // Trajectoires interétablissements (5 déc. 2026)
  'TrajectoryRequested', 'TrajectoryStepRecorded', 'TrajectoryPlaceConfirmed', 'TrajectoryDeparted', 'TrajectoryReceived', 'TrajectoryCompleted',
  'TrajectoryRefused', 'TrajectoryCancelled', 'TrajectoryDelayed',
];

/** Clé d'idempotence par défaut : type + objet + identifiant + étape (une même étape n'est enregistrée qu'une fois). */
const cleDefaut = (ev) => `${ev.type}:${ev.objet}:${ev.objet_id}:${ev.discriminant ?? ''}`;

/**
 * Émet un événement DANS la transaction de l'action (client c). Retourne { evenement, doublon }.
 * Les consommateurs essentiels passés dans `essentiels` (fonctions (c, ev)) s'exécutent ici ; leur échec annule l'action entière.
 */
async function emettre(c, ev, essentiels = []) {
  if (!TYPES.includes(ev.type)) throw new Error(`type d'événement inconnu : ${ev.type}`);
  const cle = String(ev.cle || cleDefaut(ev)).slice(0, 160);
  const r = (await c.query(`INSERT INTO evenements_metier (type, cle, etablissement_id, resident_id, objet, objet_id, survenu_le, par, niveau, source, charge)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) ON CONFLICT (cle) DO NOTHING RETURNING *`,
  [ev.type, cle.length >= 8 ? cle : `${cle}--------`, ev.etablissement_id || null, ev.resident_id || null, ev.objet, ev.objet_id || null,
    ev.survenu_le || new Date(), ev.par || null, ev.niveau || 'confirme', ev.source || 'arrimo', ev.charge || {}])).rows[0];
  if (!r) return { doublon: true, evenement: (await c.query('SELECT * FROM evenements_metier WHERE cle = $1', [cle])).rows[0] };
  const faits = {};
  for (const [nom, f] of essentiels) { await f(c, r); faits[nom] = 'ok'; }
  if (Object.keys(faits).length) await c.query('UPDATE evenements_metier SET consommateurs = consommateurs || $2 WHERE id = $1', [r.id, faits]);
  return { doublon: false, evenement: r };
}

/* ---------------------------------------------------------------- consommateurs secondaires (après validation) */
// Notifications : texte sans nom ni donnée clinique (référence et numéro seulement)
const NOTIFS = {
  ResidentDeparted: 'continuite_depart', DischargeAnnounced: 'continuite_retour_annonce', ResidentReturned: 'continuite_retour',
  InterventionRequested: 'continuite_intervention_demandee', InterventionAccepted: 'continuite_intervention_acceptee', InterventionRefused: 'continuite_intervention_refusee',
  InterventionNotDone: 'continuite_intervention_non_realisee', IncidentReported: 'continuite_incident', InformationRecorded: null,
};
let pannesSimulees = new Set();   // tests seulement : simuler la panne d'un consommateur secondaire (Scénario I)
const simulerPanne = (nom, actif = true) => { if (actif) pannesSimulees.add(nom); else pannesSimulees.delete(nom); };

const SECONDAIRES = {
  notifications: async (pool, ev) => {
    const code = NOTIFS[ev.type];
    if (!code || !ev.etablissement_id) return;
    const vars = { numero: ev.charge.numero || '', reference: ev.charge.resident_ref || '' };
    await require('./services').notifier(pool, ev.etablissement_id, null, code, vars);
    // Partenaire connecté (convention active « evenements ») : il reçoit la même notification, référence seulement
    for (const p of await require('./reseau-coordination').partenairesNotifies(pool, ev)) await require('./services').notifier(pool, p, null, code, vars);
  },
  direct: async () => { require('./flux').signaler(); },
  chrono: async () => { try { require('./chrono-regional').invalider(); } catch { /* module absent */ } },
};

/** Après validation : exécute les consommateurs secondaires ; un échec est noté et repris plus tard (jamais perdu). */
async function diffuser(pool, evenements) {
  for (const ev of [].concat(evenements || []).filter(Boolean)) {
    const etat = {}; let echec = false;
    for (const [nom, f] of Object.entries(SECONDAIRES)) {
      if (ev.consommateurs && ev.consommateurs[nom] === 'ok') continue;
      try { if (pannesSimulees.has(nom)) throw new Error('panne simulée'); await f(pool, ev); etat[nom] = 'ok'; }
      catch { etat[nom] = 'erreur'; echec = true; }
    }
    await pool.query('UPDATE evenements_metier SET consommateurs = consommateurs || $2, a_reprendre = $3 WHERE id = $1', [ev.id, etat, echec]).catch(() => {});
  }
}
/** Reprise des consommateurs secondaires en échec (tâche périodique) : idempotente. */
async function reprendre(pool, limite = 200) {
  const evs = (await pool.query('SELECT * FROM evenements_metier WHERE a_reprendre ORDER BY id LIMIT $1', [limite])).rows;
  await diffuser(pool, evs);
  return evs.length;
}
/** Réconciliation (Scénario I) : événements dont un consommateur secondaire n'a jamais confirmé, sur 7 jours. */
async function aReconcilier(pool, etabId) {
  return (await pool.query(`SELECT id, type, objet, objet_id, saisi_le, consommateurs FROM evenements_metier WHERE etablissement_id = $1 AND saisi_le > now() - interval '7 days'
    AND (a_reprendre OR NOT (consommateurs ? 'notifications')) ORDER BY id`, [etabId])).rows;
}
/** Lecture ordonnée des événements d'un objet (Sillage, Chrono). */
async function fil(db, objet, objetId) {
  return (await db.query(`SELECT id, type, survenu_le, saisi_le, niveau, source, charge, par FROM evenements_metier WHERE objet = $1 AND objet_id = $2
    ORDER BY survenu_le, id`, [objet, objetId])).rows;
}
const cleAleatoire = () => crypto.randomBytes(12).toString('hex');

module.exports = { TYPES, emettre, diffuser, reprendre, aReconcilier, fil, simulerPanne, cleAleatoire, SECONDAIRES };
