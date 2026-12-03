'use strict';
/**
 * Cellule CSV sûre (audit de sécurité du 3 déc. 2026) : une valeur saisie qui commence par = + - @ (ou tabulation,
 * retour chariot) serait évaluée comme une formule par le tableur à l'ouverture (injection de formule) : elle est
 * préfixée d'une apostrophe. Les nombres, y compris négatifs, restent intacts. Guillemets ajoutés si nécessaire.
 */
function neutraliser(v) {
  const s = v == null ? '' : v instanceof Date ? v.toISOString() : String(v);
  return /^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s) ? `'${s}` : s;
}
function cellule(v, { toujours = false } = {}) {
  const s = neutraliser(v);
  return toujours || /[;",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
module.exports = { neutraliser, cellule };
