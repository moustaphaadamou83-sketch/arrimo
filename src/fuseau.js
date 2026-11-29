'use strict';
/**
 * Heure locale de chaque établissement (30 nov. 2026, demande de Moustafa : « l'heure en fonction du pays, de la ville et de la position exacte »).
 * Ordre : fuseau saisi (SH ou administration) > fuseau déduit de la position exacte (Open-Meteo, déjà interrogé pour la météo)
 * > fuseau du profil de pays > ARRIMO_FUSEAU. Un fuseau n'est enregistré que s'il est reconnu (IANA).
 */
const { ErreurHttp } = require('./db');

function valide(tz) {
  if (typeof tz !== 'string' || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(tz)) return false;
  try { new Intl.DateTimeFormat('fr-CA', { timeZone: tz }); return true; } catch { return false; }
}
/** Valeur à enregistrer (null = retour au fuseau automatique) ; refus explicite d'un fuseau inconnu. */
function normaliser(tz) {
  if (tz === null || tz === '') return null;
  if (!valide(tz)) throw new ErreurHttp(400, 'fuseau_invalide');
  return tz;
}
/** Expression SQL du fuseau résolu d'un établissement (alias e). */
const SQL = "COALESCE(e.fuseau_saisi, e.fuseau_auto, (SELECT cp.fuseau FROM config_pays cp WHERE cp.id = e.config_id), 'America/Toronto')";

async function deEtablissement(db, etabId) {
  const r = (await db.query(`SELECT ${SQL} AS fuseau, e.fuseau_saisi, e.fuseau_auto FROM etablissements e WHERE e.id = $1`, [etabId])).rows[0];
  const f = r && valide(r.fuseau) ? r.fuseau : (process.env.ARRIMO_FUSEAU || 'America/Toronto');
  return { fuseau: f, source: r?.fuseau_saisi ? 'saisi' : r?.fuseau_auto ? 'position' : 'pays' };
}
/** Date locale (AAAA-MM-JJ) et heure locale (HH:MM) d'un instant dans un fuseau. */
function local(instant, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(instant).map((x) => [x.type, x.value]));
  return { jour: `${p.year}-${p.month}-${p.day}`, heure: `${p.hour}:${p.minute}` };
}
/** Fuseau déduit de la position (réponse Open-Meteo « timezone=auto ») : enregistré seulement s'il change et s'il est reconnu. */
async function retenirAuto(pool, etabId, tz) {
  if (!valide(tz) || tz === 'GMT' || tz === 'UTC') return false;
  const r = await pool.query('UPDATE etablissements SET fuseau_auto = $2, fuseau_auto_le = now() WHERE id = $1 AND fuseau_auto IS DISTINCT FROM $2', [etabId, tz]);
  return r.rowCount > 0;
}
module.exports = { valide, normaliser, SQL, deEtablissement, local, retenirAuto };
