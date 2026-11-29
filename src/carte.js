'use strict';
/**
 * Fond de carte (cahier de stabilisation, 29 nov. 2026). Cause du « Access blocked / 403 » : l'en-tête global
 * `Referrer-Policy: no-referrer` ; la politique d'utilisation des tuiles OpenStreetMap refuse les requêtes sans Referer.
 * Les tuiles envoient désormais l'origine seule (strict-origin-when-cross-origin, réglé sur chaque image par Leaflet),
 * le fournisseur est configurable (ARRIMO_CARTE_TUILES, ex. un service commercial ou un serveur de tuiles hébergé au Canada)
 * et la position par défaut aussi (ARRIMO_CARTE_CENTRE « lat,lon », Montréal par défaut).
 */
const DEFAUT_TUILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const DEFAUT_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const DEFAUT_CENTRE = [45.5019, -73.5674];   // Montréal

function lireTuiles(v) {
  const url = String(v || '').trim();
  if (!url) return DEFAUT_TUILES;
  if (!/^https:\/\/[^\s"'<>]+$/.test(url) || !url.includes('{z}') || !url.includes('{x}') || !url.includes('{y}')) return DEFAUT_TUILES;
  return url;
}
/** Origine des tuiles pour la politique de sécurité du contenu ; {s} (sous-domaines a, b, c) devient un joker. */
function origineTuiles(url) {
  const hote = new URL(url.replace(/\{[a-z]+\}/g, (m) => (m === '{s}' ? 'sousdomaine' : '0'))).host;
  return `https://${hote.replace(/^sousdomaine\./, '*.').replace(/sousdomaine/g, '*')}`;
}
function lireCentre(v) {
  const m = String(v || '').match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (!m) return DEFAUT_CENTRE;
  const lat = Number(m[1]); const lon = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lat, lon] : DEFAUT_CENTRE;
}
function config(env = process.env) {
  const tuiles = lireTuiles(env.ARRIMO_CARTE_TUILES);
  return {
    tuiles,
    origine: origineTuiles(tuiles),
    attribution: tuiles === DEFAUT_TUILES ? DEFAUT_ATTRIBUTION : String(env.ARRIMO_CARTE_ATTRIBUTION || DEFAUT_ATTRIBUTION).replace(/[<>](?![a/])/g, ''),
    centre: lireCentre(env.ARRIMO_CARTE_CENTRE),
  };
}
/** Script public lu avant carte-arrimo.js : aucun secret (adresse publique des tuiles et centre par défaut). */
function script(env = process.env) {
  const c = config(env);
  return `window.ARRIMO_CARTE=${JSON.stringify({ tuiles: c.tuiles, attribution: c.attribution, centre: c.centre }).replace(/</g, '\\u003c')};\n`;
}
module.exports = { config, script, DEFAUT_TUILES, DEFAUT_CENTRE, origineTuiles };
