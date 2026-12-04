'use strict';
/**
 * Incidents et vigilance opérationnelle (cahier ultime du 4 déc. 2026, §9). Signalement rapide, horodaté, responsable, actions,
 * notifications, suivi, clôture documentée. Ne remplace pas les registres réglementaires (déclaration d'incident/accident) :
 * la case « à déclarer au registre réglementaire » rappelle l'obligation, Arrimo ne la remplit pas.
 * Un incident urgent affiche toujours la consigne d'utiliser les procédures d'urgence existantes (911) ; rien ne bloque l'appel.
 */
const { ErreurHttp, transaction } = require('./db');
const K = require('./continuite-commun');
const EV = require('./evenements-metier');

const TYPES = ['chute', 'absence_inhabituelle', 'intervention_non_realisee', 'transport_manque', 'retard_important', 'retour_imprevu', 'defaut_transmission', 'preparation_chambre', 'autre'];
// Actions de suivi proposées par défaut (protocole local à valider ; modifiables par l'établissement dans ses procédures)
const SUIVI_DEFAUT = {
  chute: 'Informer l’infirmière responsable et consigner l’évaluation selon le protocole de l’établissement',
  absence_inhabituelle: 'Appliquer la procédure de recherche de l’établissement et informer la coordination',
  intervention_non_realisee: 'Vérifier auprès du partenaire et réaffecter l’intervention',
  transport_manque: 'Recontacter le transporteur et reprogrammer',
  retard_important: 'Informer le responsable et documenter la cause',
  retour_imprevu: 'Obtenir les informations de sortie et organiser les interventions',
  defaut_transmission: 'Compléter la transmission et informer l’équipe suivante',
  preparation_chambre: 'Informer l’entretien et la coordination',
  autre: 'Assurer le suivi selon le protocole de l’établissement',
};
const CONSIGNE = 'Situation urgente : utilisez immédiatement les procédures d’urgence de l’établissement (911 au besoin). Le signalement dans Arrimo vient ensuite.';
const CONSIGNE_EN = 'Urgent situation: use the facility’s emergency procedures immediately (911 if needed). Reporting in Arrimo comes afterwards.';

async function signaler(pool, u, b = {}) {
  const e = await K.etabMilieu(pool, u, b.etablissement_id, { module: 'incidents', roles: [...K.SOIGNER] });
  if (!TYPES.includes(b.type)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'type' });
  if (b.type === 'autre' && !K.texte(b.type_autre, 80)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'type_autre' });
  const survenu = K.date(b.survenu_le, 'survenu_le') || new Date();
  if (survenu.getTime() > Date.now() + 5 * 60000) throw new ErreurHttp(400, 'heure_reelle_future');
  const urgent = b.urgent === true;
  const resp = K.entier(b.responsable_id);
  if (resp && !(await pool.query('SELECT 1 FROM utilisateur_etablissements ue JOIN utilisateurs x ON x.id = ue.utilisateur_id WHERE ue.utilisateur_id = $1 AND ue.etablissement_id = $2 AND x.actif', [resp, e.id])).rowCount) throw new ErreurHttp(404, 'objet_introuvable');
  const res = await transaction(pool, async (c) => {
    let r = null;
    if (b.resident_id) {
      r = (await c.query('SELECT id, reference FROM residents WHERE id = $1 AND etablissement_id = $2', [K.entier(b.resident_id), e.id])).rows[0];
      if (!r) throw new ErreurHttp(404, 'resident_introuvable');
    }
    const i = (await c.query(`INSERT INTO incidents (numero, etablissement_id, resident_id, type, type_autre, urgent, description, survenu_le, signale_par, responsable_id, registre_reglementaire)
      VALUES ('IC-' || lpad(nextval('incident_seq')::text, 5, '0'), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
    [e.id, r?.id || null, b.type, b.type === 'autre' ? K.texte(b.type_autre, 80) : null, urgent, K.texte(b.description, 500), survenu, u.id, resp, b.registre_reglementaire === true])).rows[0];
    const ev = await EV.emettre(c, { type: 'IncidentReported', objet: 'incident', objet_id: i.id, resident_id: i.resident_id, etablissement_id: e.id, par: u.id, survenu_le: survenu,
      charge: { numero: i.numero, type: i.type, urgent } },
    [['taches', (cc) => K.tache(cc, e.id, u, { type: 'suivi', titre: `Suivi de l’incident ${i.numero}${r ? ` (${r.reference})` : ''} : ${SUIVI_DEFAUT[i.type]}`, resident_id: r?.id,
      assigne_role: resp ? null : 'coordonnateur', echeance: new Date(Date.now() + (urgent ? 30 : 240) * 60000), origine_type: 'incident', origine_id: i.id })
      .then((t) => (resp ? cc.query('UPDATE taches_etab SET assigne_a = $2 WHERE id = $1', [t.id, resp]) : null))]]);
    // Journal : type et numéro seulement (la description peut contenir un nom)
    await K.journal(c, e.id, u, 'Incident signalé', `${i.numero} · ${i.type}${urgent ? ' · urgent' : ''}`);
    return { incident: i, evenements: [ev.evenement] };
  });
  await EV.diffuser(pool, res.evenements);
  return { ...res.incident, consigne_urgence: urgent ? (u.langue === 'en' ? CONSIGNE_EN : CONSIGNE) : null, rappel_registre: res.incident.registre_reglementaire
    ? 'À déclarer aussi au registre réglementaire de l’établissement : Arrimo ne remplace pas ce registre.' : null };
}
async function lire(pool, u, id) {
  const i = (await pool.query('SELECT * FROM incidents WHERE id = $1', [K.entier(id)])).rows[0];
  if (!i) throw new ErreurHttp(404, 'incident_introuvable');
  await K.etabMilieu(pool, u, i.etablissement_id, { module: 'incidents', roles: [...K.SOIGNER] });
  return i;
}
async function agir(pool, u, id, b = {}) {
  const i0 = await lire(pool, u, id);
  return transaction(pool, async (c) => {
    const i = (await c.query('SELECT * FROM incidents WHERE id = $1 FOR UPDATE', [i0.id])).rows[0];
    K.versionAttendue(i, b.version);
    if (i.statut === 'clos') throw new ErreurHttp(409, 'incident_clos');
    let evs = [];
    if (b.action === 'action') {
      const a = K.texte(b.texte, 300); if (!a || a.length < 2) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'texte' });
      await c.query('INSERT INTO incident_actions (incident_id, action, par) VALUES ($1, $2, $3)', [i.id, a, u.id]);
      await c.query(`UPDATE incidents SET statut = 'en_suivi', version = version + 1 WHERE id = $1`, [i.id]);
    } else if (b.action === 'responsable') {
      const resp = K.entier(b.responsable_id);
      if (!resp || !(await c.query('SELECT 1 FROM utilisateur_etablissements ue JOIN utilisateurs x ON x.id = ue.utilisateur_id WHERE ue.utilisateur_id = $1 AND ue.etablissement_id = $2 AND x.actif', [resp, i.etablissement_id])).rowCount) throw new ErreurHttp(404, 'objet_introuvable');
      await c.query('UPDATE incidents SET responsable_id = $2, version = version + 1 WHERE id = $1', [i.id, resp]);
    } else if (b.action === 'clore') {
      if (!K.GERER.includes(u.role) && u.role !== 'equipe_soins') throw new ErreurHttp(403, 'role_insuffisant');
      const motif = K.texte(b.cloture_motif, 300); if (!motif) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'cloture_motif' });
      await c.query(`UPDATE incidents SET statut = 'clos', cloture_motif = $2, clos_le = now(), clos_par = $3, version = version + 1 WHERE id = $1`, [i.id, motif, u.id]);
      await c.query(`UPDATE taches_etab SET statut = 'faite', fait_le = now(), fait_par = $2, version = version + 1 WHERE origine_type = 'incident' AND origine_id = $1 AND statut IN ('a_faire', 'en_cours')`, [i.id, u.id]);
      evs = [(await EV.emettre(c, { type: 'IncidentClosed', objet: 'incident', objet_id: i.id, resident_id: i.resident_id, etablissement_id: i.etablissement_id, par: u.id, charge: { numero: i.numero } })).evenement];
    } else throw new ErreurHttp(400, 'parametre_invalide', { nom: 'action' });
    await K.journal(c, i.etablissement_id, u, 'Incident', `${i.numero} · ${b.action}`);
    require('./flux').signaler();
    return { ...(await c.query('SELECT * FROM incidents WHERE id = $1', [i.id])).rows[0], _evs: evs };
  }).then(async (r) => { await EV.diffuser(pool, r._evs); delete r._evs; return r; });
}
async function liste(pool, u, q = {}) {
  const e = await K.etabMilieu(pool, u, q.etablissement_id, { module: 'incidents', roles: [...K.SOIGNER] });
  const tous = q.statut === 'tous';
  const rows = (await pool.query(`SELECT i.*, r.reference AS resident_ref, s.nom AS signale_par_nom, x.nom AS responsable,
      (SELECT json_agg(json_build_object('action', a.action, 'le', a.le, 'par', ax.nom) ORDER BY a.le) FROM incident_actions a LEFT JOIN utilisateurs ax ON ax.id = a.par WHERE a.incident_id = i.id) AS actions
    FROM incidents i LEFT JOIN residents r ON r.id = i.resident_id LEFT JOIN utilisateurs s ON s.id = i.signale_par LEFT JOIN utilisateurs x ON x.id = i.responsable_id
    WHERE i.etablissement_id = $1 AND ($2 OR i.statut <> 'clos') ORDER BY (i.statut = 'clos'), i.urgent DESC, i.signale_le DESC LIMIT 300`, [e.id, tous])).rows;
  return { incidents: rows, types: TYPES, compteurs: { ouverts: rows.filter((i) => i.statut !== 'clos').length, urgents: rows.filter((i) => i.urgent && i.statut !== 'clos').length } };
}

module.exports = { TYPES, signaler, agir, liste, lire, CONSIGNE };
