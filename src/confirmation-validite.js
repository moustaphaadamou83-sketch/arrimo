'use strict';
/**
 * Validité d'une confirmation de disponibilité (4 déc. 2026, décision de Moustafa : une seule règle partout).
 * Un lit libre est « confirmé » tant que sa confirmation a moins que la durée réglée pour SON établissement
 * (config_pays.confirmation_lit_validite_min, 60 min par défaut) : même résultat sur la carte du lit, la vue réseau,
 * Chrono régional, le panneau des places, la Bourse et le choix d'une destination.
 * @param {string} a alias SQL de la table lits ; @param {string} defaut minutes par défaut (expression SQL)
 */
const confirmeeSql = (a = 'lits', defaut = '60') => `(${a}.disponibilite_confirmee_le IS NOT NULL AND ${a}.disponibilite_confirmee_le >= now() - make_interval(mins => COALESCE((SELECT cv.confirmation_lit_validite_min FROM etablissements ev JOIN config_pays cv ON cv.id = ev.config_id WHERE ev.id = ${a}.etablissement_id), ${defaut})))`;
/** Durée réglée pour un établissement (minutes) */
async function validiteMin(pool, etabId) {
  const r = (await pool.query('SELECT COALESCE(c.confirmation_lit_validite_min, 60) AS v FROM etablissements e LEFT JOIN config_pays c ON c.id = e.config_id WHERE e.id = $1', [etabId])).rows[0];
  return r ? Number(r.v) : 60;
}
module.exports = { confirmeeSql, validiteMin };
