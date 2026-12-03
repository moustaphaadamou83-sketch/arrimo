'use strict';
/**
 * Province d'un établissement (préfixe du code de sa région : CA-QC-04 → CA-QC). Règle commune (3 déc. 2026) : les listes de
 * destinations (Bourse des places, réseau CHSLD, hôpitaux de liaison, « Demander un transfert ») ne proposent que des établissements
 * de la même province. Un établissement sans région n'est jamais exclu (aucune donnée pour décider).
 */
const PREFIXE = "split_part(r.code, '-', 1) || '-' || split_part(r.code, '-', 2)";

/** Province de l'établissement, ou null s'il n'a pas de région. */
async function provinceDe(db, etabId) {
  return (await db.query(`SELECT ${PREFIXE} AS p FROM etablissements e JOIN regions r ON r.id = e.region_id WHERE e.id = $1`, [etabId])).rows[0]?.p || null;
}

/** Condition SQL : l'établissement `alias` est dans la province passée en paramètre $n (null : aucune restriction). */
const filtreSql = (alias, n) => `($${n}::text IS NULL OR ${alias}.region_id IS NULL OR (SELECT ${PREFIXE} FROM regions r WHERE r.id = ${alias}.region_id) = $${n}::text)`;

/** Garde les identifiants d'établissements de la même province que `etabId`. */
async function memeProvince(db, etabId, ids) {
  const p = await provinceDe(db, etabId); if (!p || !ids.length) return ids;
  const ok = new Set((await db.query(`SELECT e.id FROM etablissements e WHERE e.id = ANY($1::int[]) AND ${filtreSql('e', 2)}`, [ids, p])).rows.map((x) => x.id));
  return ids.filter((i) => ok.has(i));
}

/** Filtre des lignes (champ `cle` = id d'établissement) : même province que `etabId`. */
async function filtrerLignes(db, etabId, lignes, cle = 'id') {
  const ok = new Set(await memeProvince(db, etabId, [...new Set(lignes.map((x) => Number(x[cle])).filter(Boolean))]));
  return lignes.filter((x) => x[cle] == null || ok.has(Number(x[cle])));
}

/** Condition SQL : l'organisation de secours `alias` est dans la province de l'établissement $n (sans région : non exclue). */
const organisationSql = (alias, n) => `(${alias}.region_id IS NULL OR (SELECT region_id FROM etablissements WHERE id = $${n}) IS NULL
  OR (SELECT ${PREFIXE} FROM regions r WHERE r.id = ${alias}.region_id) = (SELECT ${PREFIXE} FROM etablissements e2 JOIN regions r ON r.id = e2.region_id WHERE e2.id = $${n}))`;

module.exports = { provinceDe, filtreSql, memeProvince, filtrerLignes, organisationSql };
