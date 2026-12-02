'use strict';
/**
 * Agenda des visites (refonte CHSLD / LTC, 2 déc. 2026, §14-15) : MÊME table que les demandes du portail des proches (demandes_visite).
 * Le personnel autorisé accepte, refuse, propose un autre horaire, enregistre l'arrivée et le départ réels (durée calculée), ou une visite
 * spontanée. Chaque action est journalisée (sans nom de visiteur ni donnée clinique) et le proche concerné est prévenu par son portail.
 * La planification facilite la relation avec les familles ; elle ne restreint jamais le droit des résidents de recevoir des visiteurs.
 */
const { ErreurHttp, transaction } = require('./db');
const ch = require('./chsld');
const { journaliser } = require('./regles');

const GESTION = ['coordonnateur', 'admin_etab', 'gestionnaire', 'equipe_soins'];
const garde = (pool, u, etabId) => ch.etabChsld(pool, u, etabId, { roles: GESTION });
const instant = (v, nom) => { const d = new Date(v); if (!v || Number.isNaN(d.getTime())) throw new ErreurHttp(400, 'parametre_invalide', { nom }); return d; };

/** Visites d'une période (et toujours : demandes en attente et visites en cours), avec le résident et le visiteur. */
async function lister(pool, u, etabId, q = {}) {
  await garde(pool, u, etabId);
  const debut = q.debut ? instant(q.debut, 'debut') : new Date(Date.now() - 86400000);
  const fin = q.fin ? instant(q.fin, 'fin') : new Date(debut.getTime() + 8 * 86400000);
  if (fin - debut > 62 * 86400000 || fin <= debut) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'periode' });
  const rows = (await pool.query(`SELECT v.id, v.statut, v.souhaitee_le, v.alternative_le, v.arrivee_le, v.depart_le, v.participants, v.spontanee, v.note, v.cree_le, v.traite_le,
      r.id AS resident_id, r.prenom AS resident_prenom, r.nom AS resident_nom, r.reference AS resident_ref, r.statut AS resident_statut, l.code AS lit,
      COALESCE(k.prenom || ' ' || k.nom, v.visiteur_nom) AS visiteur, k.relation, ut.nom AS traite_par
    FROM demandes_visite v JOIN residents r ON r.id = v.resident_id LEFT JOIN lits l ON l.id = r.lit_id
    LEFT JOIN resident_contacts k ON k.id = v.contact_id LEFT JOIN utilisateurs ut ON ut.id = v.traite_par
    WHERE v.etablissement_id = $1 AND (v.statut IN ('demandee', 'alternative_proposee', 'en_cours')
      OR COALESCE(v.arrivee_le, v.alternative_le, v.souhaitee_le) BETWEEN $2 AND $3)
    ORDER BY COALESCE(v.arrivee_le, v.alternative_le, v.souhaitee_le)`, [etabId, debut, fin])).rows;
  const maintenant = Date.now();
  const visites = rows.map((x) => ({ ...x, prevue_le: x.alternative_le && x.statut === 'alternative_proposee' ? x.alternative_le : x.souhaitee_le,
    duree_min: x.arrivee_le ? Math.round(((x.depart_le ? new Date(x.depart_le) : new Date(maintenant)) - new Date(x.arrivee_le)) / 60000) : null,
    // Conflit : le résident n'est pas présent (hospitalisé, absent, transféré) pour une visite à venir
    conflit: ['demandee', 'acceptee', 'alternative_proposee'].includes(x.statut) && !['present'].includes(x.resident_statut) ? x.resident_statut : null }));
  const c = (st) => visites.filter((x) => x.statut === st).length;
  return { maintenant: new Date(maintenant).toISOString(), debut, fin, visites,
    compteurs: { en_attente: c('demandee') + c('alternative_proposee'), prevues: c('acceptee'), en_cours: c('en_cours'), terminees: c('terminee'), conflits: visites.filter((x) => x.conflit).length } };
}

const TRANSITIONS = { accepter: ['demandee', 'alternative_proposee'], refuser: ['demandee', 'alternative_proposee'], proposer: ['demandee', 'acceptee'],
  arrivee: ['acceptee', 'demandee'], depart: ['en_cours'], annuler: ['demandee', 'acceptee', 'alternative_proposee'] };
const ACTION_JOURNAL = { accepter: 'Visite confirmée', refuser: 'Visite refusée', proposer: 'Autre horaire de visite proposé', arrivee: 'Arrivée du visiteur', depart: 'Départ du visiteur', annuler: 'Visite annulée' };

async function agir(pool, u, visiteId, b = {}) {
  const a = b.action;
  if (!TRANSITIONS[a]) throw new ErreurHttp(400, 'action_inconnue');
  const v0 = (await pool.query('SELECT * FROM demandes_visite WHERE id = $1', [visiteId])).rows[0];
  if (!v0) throw new ErreurHttp(404, 'visite_introuvable');
  await garde(pool, u, v0.etablissement_id);
  return transaction(pool, async (c) => {
    const v = (await c.query('SELECT * FROM demandes_visite WHERE id = $1 FOR UPDATE', [visiteId])).rows[0];
    if (!TRANSITIONS[a].includes(v.statut)) throw new ErreurHttp(409, 'visite_deja_traitee');
    if (b.jeton !== undefined) {
      const ok = typeof b.jeton === 'string' && v.qr_jeton && b.jeton.length === v.qr_jeton.length && require('node:crypto').timingSafeEqual(Buffer.from(b.jeton), Buffer.from(v.qr_jeton));
      if (!ok || a !== 'arrivee') throw new ErreurHttp(403, 'code_visite_invalide');
    }
    let sql; const p = [v.id, u.id || null];
    if (a === 'accepter') sql = `statut = 'acceptee', souhaitee_le = CASE WHEN statut = 'alternative_proposee' AND alternative_le IS NOT NULL THEN alternative_le ELSE souhaitee_le END, traite_par = $2, traite_le = now()`;
    else if (a === 'refuser') sql = "statut = 'refusee', traite_par = $2, traite_le = now()";
    else if (a === 'annuler') sql = "statut = 'annulee', traite_par = $2, traite_le = now()";
    else if (a === 'proposer') { const alt = instant(b.alternative_le, 'alternative_le'); if (alt < new Date()) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'alternative_le' }); p.push(alt); sql = "statut = 'alternative_proposee', alternative_le = $3, traite_par = $2, traite_le = now()"; }
    else if (a === 'arrivee') sql = "statut = 'en_cours', arrivee_le = now(), traite_par = COALESCE(traite_par, $2), traite_le = COALESCE(traite_le, now())";
    else sql = "statut = 'terminee', depart_le = now(), traite_par = COALESCE(traite_par, $2)";
    const n = (await c.query(`UPDATE demandes_visite SET ${sql}, modifie_le = now() WHERE id = $1 RETURNING *`, p)).rows[0];
    await journaliser(c, { etablissementId: v.etablissement_id, utilisateurId: u.id, action: ACTION_JOURNAL[a], detail: `visite ${v.id} · ${v.statut} → ${n.statut}` });
    if (v.contact_id) await require('./portail-notifications').signaler(c, v.resident_id, 'rendez_vous', v.contact_id).catch(() => {});
    require('./flux').signaler();
    return n;
  });
}

/** Visite spontanée (sans demande préalable) : arrivée enregistrée tout de suite. */
async function spontanee(pool, u, b = {}) {
  const etabId = Number(b.etablissement_id); await garde(pool, u, etabId);
  const r = (await pool.query('SELECT id FROM residents WHERE id = $1 AND etablissement_id = $2', [Number(b.resident_id), etabId])).rows[0];
  if (!r) throw new ErreurHttp(404, 'objet_introuvable');
  const nom = String(b.visiteur_nom || '').trim(); if (!nom || nom.length > 80) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'visiteur_nom' });
  const participants = Math.min(Math.max(Number(b.participants) || 1, 1), 10);
  return transaction(pool, async (c) => {
    const v = (await c.query(`INSERT INTO demandes_visite (etablissement_id, resident_id, contact_id, souhaitee_le, statut, spontanee, visiteur_nom, participants, arrivee_le, traite_par, traite_le)
      VALUES ($1, $2, NULL, now(), 'en_cours', true, $3, $4, now(), $5, now()) RETURNING *`, [etabId, r.id, nom, participants, u.id || null])).rows[0];
    await journaliser(c, { etablissementId: etabId, utilisateurId: u.id, action: 'Arrivée du visiteur', detail: `visite ${v.id} · spontanée` });
    return v;
  });
}

/**
 * Module Proches (refonte CHSLD, 2 déc. 2026, §11) : tous les proches des résidents de l'établissement, leurs rôles distincts (contact
 * d'urgence, aidant, représentant légal), leurs autorisations, le statut de leur compte au portail et leurs visites prévues.
 * Le lien familial ne donne aucun accès aux renseignements médicaux ; l'invitation et la révocation restent celles du portail.
 */
async function proches(pool, u, etabId) {
  await garde(pool, u, etabId);
  return (await pool.query(`SELECT k.id, k.prenom, k.nom, k.relation, k.telephone, k.courriel, k.rang, k.principal, k.contact_urgence, k.proche_aidant, k.representant_legal,
      k.representant_verifie_le, k.autorisations, k.langue, r.id AS resident_id, r.prenom AS resident_prenom, r.nom AS resident_nom, r.reference AS resident_ref, r.statut AS resident_statut,
      a.id AS acces_id, CASE WHEN a.id IS NULL THEN 'aucun' WHEN a.actif THEN 'actif' ELSE 'invite' END AS portail, a.derniere_connexion,
      (SELECT count(*)::int FROM demandes_visite v WHERE v.contact_id = k.id AND v.statut IN ('demandee', 'acceptee', 'alternative_proposee') AND v.souhaitee_le > now()) AS visites_prevues,
      (SELECT min(v.souhaitee_le) FROM demandes_visite v WHERE v.contact_id = k.id AND v.statut = 'acceptee' AND v.souhaitee_le > now()) AS prochaine_visite
    FROM resident_contacts k JOIN residents r ON r.id = k.resident_id
    LEFT JOIN proches_acces a ON a.contact_id = k.id AND a.revoque_le IS NULL
    WHERE r.etablissement_id = $1 AND k.actif AND r.statut NOT IN ('sorti', 'transfere')
    ORDER BY r.nom, r.prenom, k.rang`, [etabId])).rows;
}

function brancher(api, pool, route, entier) {
  api.get('/chsld/proches', route((req) => proches(pool, req.utilisateur, entier(req.query.etablissement_id, 'etablissement_id'))));
  api.get('/chsld/agenda', route((req) => lister(pool, req.utilisateur, entier(req.query.etablissement_id, 'etablissement_id'), req.query)));
  api.post('/chsld/agenda/spontanee', route((req) => spontanee(pool, req.utilisateur, req.body)));
  api.post('/chsld/agenda/:id/action', route((req) => agir(pool, req.utilisateur, entier(req.params.id, 'id'), req.body)));
}
module.exports = { lister, agir, spontanee, proches, brancher };
