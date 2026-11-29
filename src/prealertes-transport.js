'use strict';
/**
 * Préalertes de transport (cahier de stabilisation du 29 nov. 2026, §6).
 * Chaque étape d'un transport organisé par le CCS (affectation, acceptation, prise en charge, arrivée estimée à 10 puis 5 min,
 * arrivée, retard, réaffectation, estimation indisponible) crée une préalerte pour les DEUX établissements (origine et destination),
 * avec un historique et trois états distincts : reçue (livrée à un poste de l'établissement), consultée (ouverte par une personne),
 * prise en compte (accusé de réception explicite). Une préalerte n'est jamais répétée : une seule par étape, par cible et par
 * affectation ; un retard n'est signalé que si l'arrivée recule d'au moins 10 min par rapport à la dernière heure annoncée.
 * Aucun renseignement clinique : numéro du transport, établissements, véhicule et minutes seulement.
 */
const { ErreurHttp, transaction } = require('./db');
const { exigerEtablissement } = require('./auth');

const CODES = ['affectee', 'acceptee', 'pris_en_charge', 'eta_10', 'eta_5', 'arrivee', 'retard', 'reaffectee', 'eta_indisponible'];
const REPETABLES = ['retard', 'reaffectee'];
// Les étapes déjà notifiées par transports.js (aviserLesDeux) ne créent pas une seconde notification : seulement la préalerte.
const AVEC_NOTIFICATION = ['eta_10', 'eta_5', 'retard', 'eta_indisponible'];
const SEUILS = [[5, 'eta_5'], [10, 'eta_10']];
const RETARD_MIN = 10;          // recul de l'arrivée estimée qui justifie une préalerte « retard »
const POSITION_PERIMEE_MIN = 10; // au-delà, l'estimation n'est plus fiable : « estimation indisponible »

/** Cible du trajet en cours : l'origine (ambulance en route vers la prise en charge) ou la destination (patient à bord). */
const cibleDe = (statut) => (statut === 'en_route' || statut === 'acceptee' ? 'origine' : statut === 'pris_en_charge' ? 'destination' : null);

async function nomEtab(c, id) { return id ? (await c.query('SELECT nom FROM etablissements WHERE id = $1', [id])).rows[0]?.nom || '' : ''; }

/** Émet une préalerte aux deux établissements. Retourne le nombre de lignes créées (0 = déjà émise : rien n'est répété). */
async function emettre(c, d, code, { eta_min = null, cible = null } = {}) {
  if (!CODES.includes(code)) return 0;
  const etabs = [...new Set([d.origine_id, d.destination_id].filter(Boolean))];
  if (!etabs.length) return 0;
  const unite = d.unite_id ? (await c.query('SELECT numero FROM unites_secours WHERE id = $1', [d.unite_id])).rows[0]?.numero || null : null;
  const cycle = Number(d.reaffectations || 0);
  let n = 0;
  for (const etab of etabs) {
    const r = await c.query(`INSERT INTO prealertes_transport (demande_id, etablissement_id, code, cible, cycle, eta_min, unite)
      VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING RETURNING id`, [d.id, etab, code, cible || '', cycle, eta_min, unite]);
    if (!r.rowCount) continue;
    n += 1;
    if (AVEC_NOTIFICATION.includes(code)) {
      const lieu = await nomEtab(c, cible === 'origine' ? d.origine_id : d.destination_id);
      await require('./services').notifier(c, etab, null, `transport_pa_${code}`, { numero: d.numero, eta: eta_min == null ? '—' : String(eta_min), lieu, unite: unite || '—' });
    }
  }
  return n;
}

/** Estimation du trajet : itinéraire routier si disponible, sinon distance à vol d'oiseau × facteur de route de la région. */
async function estimer(c, pos, dest, configId) {
  try {
    const r = await require('./routage').itineraire(pos, dest);
    if (r && r.duree_min != null) return { minutes: Math.max(0, Math.round(r.duree_min)), source: 'itineraire' };
  } catch { /* repli ci-dessous */ }
  const S = require('./services');
  const cfg = (await c.query('SELECT facteur_route, vitesse_kmh FROM config_pays WHERE id = $1', [configId])).rows[0] || { facteur_route: 1.3, vitesse_kmh: 70 };
  const x = (v) => v * Math.PI / 180;
  const h = Math.sin(x(dest.latitude - pos.latitude) / 2) ** 2 + Math.cos(x(pos.latitude)) * Math.cos(x(dest.latitude)) * Math.sin(x(dest.longitude - pos.longitude) / 2) ** 2;
  const km = 2 * 6371 * Math.asin(Math.sqrt(h));
  return { minutes: km < 0.2 ? 0 : S.minutesRoute(km, cfg), source: 'vol_oiseau' };
}

/**
 * Nouvelle position d'une unité : arrivée estimée du transport en cours vers sa prochaine étape, puis préalertes à 10 et 5 min
 * et retard. Appelée hors transaction de position (une erreur ici n'empêche jamais d'enregistrer la position).
 */
async function apresPosition(pool, uniteId, pos) {
  return transaction(pool, async (c) => {
    const d = (await c.query(`SELECT d.* FROM demandes_transport d WHERE d.unite_id = $1 AND d.statut IN ('en_route', 'pris_en_charge')
      ORDER BY d.id DESC LIMIT 1 FOR UPDATE`, [uniteId])).rows[0];
    if (!d) return null;
    const cible = cibleDe(d.statut);
    const etabId = cible === 'origine' ? d.origine_id : d.destination_id;
    const dest = etabId ? (await c.query('SELECT latitude, longitude, config_id FROM etablissements WHERE id = $1', [etabId])).rows[0] : null;
    if (!dest || dest.latitude == null) return null;   // domicile ou établissement sans coordonnées : l'équipage peut préalerter lui-même
    const e = await estimer(c, pos, dest, dest.config_id);
    const arrivee = new Date(Date.now() + e.minutes * 60000);
    const memeCible = d.eta_auto_cible === cible;
    await c.query(`UPDATE demandes_transport SET eta_auto_min = $2, eta_auto_le = now(), eta_auto_cible = $3, eta_auto_source = $4,
      eta_annoncee_le = CASE WHEN $5 THEN eta_annoncee_le ELSE NULL END WHERE id = $1`, [d.id, e.minutes, cible, e.source, memeCible]);
    const emis = [];
    // Seuils : le plus proche seulement (un passage direct sous 5 min n'envoie pas aussi « 10 min »)
    const seuil = SEUILS.find(([m]) => e.minutes <= m);
    if (seuil) {
      const deja5 = (await c.query("SELECT 1 FROM prealertes_transport WHERE demande_id = $1 AND code = 'eta_5' AND cible = $2 AND cycle = $3 LIMIT 1", [d.id, cible, Number(d.reaffectations || 0)])).rowCount;
      if (!(seuil[1] === 'eta_10' && deja5) && await emettre(c, d, seuil[1], { eta_min: e.minutes, cible })) {
        emis.push(seuil[1]);
        await c.query('UPDATE demandes_transport SET eta_annoncee_le = $2 WHERE id = $1', [d.id, arrivee]);
      }
    }
    // Retard : l'arrivée recule d'au moins 10 min par rapport à la dernière heure annoncée
    const annoncee = memeCible && d.eta_annoncee_le ? new Date(d.eta_annoncee_le) : null;
    if (!emis.length && annoncee && arrivee - annoncee >= RETARD_MIN * 60000) {
      await emettre(c, d, 'retard', { eta_min: e.minutes, cible });
      await c.query('UPDATE demandes_transport SET eta_annoncee_le = $2 WHERE id = $1', [d.id, arrivee]);
      emis.push('retard');
    }
    return { transport: d.numero, cible, minutes: e.minutes, source: e.source, emis };
  });
}

/** Veille (chaque minute) : trajet en cours sans position récente → « estimation indisponible », une fois par étape et affectation. */
async function veiller(pool) {
  const rows = (await pool.query(`SELECT d.* FROM demandes_transport d WHERE d.statut IN ('en_route', 'pris_en_charge') AND d.unite_id IS NOT NULL
      AND COALESCE(d.pris_en_charge_le, d.en_route_le, d.modifie_le) < now() - make_interval(mins => $1)
      AND NOT EXISTS (SELECT 1 FROM positions_unites p WHERE p.unite_id = d.unite_id AND COALESCE(p.position_le, p.enregistree_le) > now() - make_interval(mins => $1))`, [POSITION_PERIMEE_MIN])).rows;
  let n = 0;
  for (const d of rows) {
    await transaction(pool, async (c) => { n += await emettre(c, d, 'eta_indisponible', { cible: cibleDe(d.statut) }); });
  }
  if (n) require('./flux').signaler();
  return n;
}

const restante = (d) => (d.eta_auto_min != null && d.eta_auto_le ? Math.max(0, Math.round(d.eta_auto_min - (Date.now() - new Date(d.eta_auto_le).getTime()) / 60000)) : null);
const fiable = (d) => !!(d.eta_auto_le && Date.now() - new Date(d.eta_auto_le).getTime() <= POSITION_PERIMEE_MIN * 60000);

/** Préalertes des dernières 24 h et transports en approche de l'établissement. Lire la liste marque les préalertes « reçues ». */
async function liste(pool, u, etabId) {
  const id = Number(etabId);
  if (!Number.isInteger(id)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'etablissement_id' });
  exigerEtablissement(u, id);
  await pool.query('UPDATE prealertes_transport SET recue_le = now() WHERE etablissement_id = $1 AND recue_le IS NULL', [id]);
  const prealertes = (await pool.query(`SELECT p.id, p.code, p.cible, p.eta_min, p.unite, p.cree_le, p.recue_le, p.consultee_le, p.prise_en_compte_le,
      uc.nom AS consultee_par, up.nom AS prise_en_compte_par, d.numero, d.statut AS statut_transport, d.origine_id, d.destination_id,
      eo.nom AS origine, ed.nom AS destination
    FROM prealertes_transport p JOIN demandes_transport d ON d.id = p.demande_id
    LEFT JOIN etablissements eo ON eo.id = d.origine_id LEFT JOIN etablissements ed ON ed.id = d.destination_id
    LEFT JOIN utilisateurs uc ON uc.id = p.consultee_par LEFT JOIN utilisateurs up ON up.id = p.prise_en_compte_par
    WHERE p.etablissement_id = $1 AND p.cree_le > now() - interval '24 hours' ORDER BY p.id DESC LIMIT 100`, [id])).rows
    .map((p) => ({ ...p, etat: p.prise_en_compte_le ? 'prise_en_compte' : p.consultee_le ? 'consultee' : 'recue', sens: p.destination_id === id ? 'arrivee' : 'depart' }));
  const approche = (await pool.query(`SELECT d.id, d.numero, d.statut, d.origine_id, d.destination_id, d.eta_auto_min, d.eta_auto_le, d.eta_auto_source, d.eta_auto_cible,
      un.numero AS unite, eo.nom AS origine, ed.nom AS destination
    FROM demandes_transport d LEFT JOIN unites_secours un ON un.id = d.unite_id
    LEFT JOIN etablissements eo ON eo.id = d.origine_id LEFT JOIN etablissements ed ON ed.id = d.destination_id
    WHERE (d.origine_id = $1 OR d.destination_id = $1) AND d.statut IN ('acceptee', 'en_route', 'pris_en_charge') ORDER BY d.id`, [id])).rows
    .map((d) => {
      const cible = cibleDe(d.statut);
      const ok = fiable(d) && d.eta_auto_cible === cible;
      return { id: d.id, numero: d.numero, statut: d.statut, unite: d.unite, origine: d.origine, destination: d.destination, cible,
        vers_nous: (cible === 'origine' ? d.origine_id : d.destination_id) === id,
        eta_min: ok && d.statut !== 'acceptee' ? restante(d) : null, estimation: ok && d.statut !== 'acceptee' ? d.eta_auto_source : null,
        estimation_disponible: ok && d.statut !== 'acceptee' };
    });
  return { prealertes, approche, a_prendre_en_compte: prealertes.filter((p) => !p.prise_en_compte_le).length };
}

/** Consulter (ouverte par une personne) ou prendre en compte (accusé de réception). Idempotent ; tracé dans l'historique du transport. */
async function agir(pool, u, paId, b = {}) {
  const action = b.action;
  if (!['consulter', 'prendre_en_compte'].includes(action)) throw new ErreurHttp(400, 'action_inconnue');
  return transaction(pool, async (c) => {
    const p = (await c.query('SELECT * FROM prealertes_transport WHERE id = $1 FOR UPDATE', [Number(paId)])).rows[0];
    if (!p) throw new ErreurHttp(404, 'introuvable');
    exigerEtablissement(u, p.etablissement_id);
    if (action === 'consulter') {
      if (p.consultee_le) return { ...p, deja: true };
      return (await c.query('UPDATE prealertes_transport SET consultee_le = now(), consultee_par = $2, recue_le = COALESCE(recue_le, now()) WHERE id = $1 RETURNING *', [p.id, u.id])).rows[0];
    }
    if (p.prise_en_compte_le) return { ...p, deja: true };
    const n = (await c.query(`UPDATE prealertes_transport SET prise_en_compte_le = now(), prise_en_compte_par = $2, consultee_le = COALESCE(consultee_le, now()),
      consultee_par = COALESCE(consultee_par, $2), recue_le = COALESCE(recue_le, now()) WHERE id = $1 RETURNING *`, [p.id, u.id])).rows[0];
    await c.query('INSERT INTO demande_transport_evenements (demande_id, type, detail, utilisateur_id) VALUES ($1, $2, $3, $4)',
      [p.demande_id, 'prealerte_prise_en_compte', { code: p.code, etablissement_id: p.etablissement_id }, u.id]);
    return n;
  }).finally(() => require('./flux').signaler());
}

module.exports = { CODES, emettre, apresPosition, veiller, liste, agir, estimer, cibleDe, POSITION_PERIMEE_MIN };
