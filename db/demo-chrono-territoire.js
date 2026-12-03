'use strict';
/**
 * Chrono régional dans la démonstration (cahier du 3 déc. 2026) : périmètres exploitables et persistants après la remise à zéro.
 * - Chrono régional et provincial activés sur les régions de démonstration qui ont des établissements (réglage normalement fait depuis SH).
 * - Deux groupes FICTIFS d'établissements en région 04 (noms explicitement fictifs, aucune organisation réelle).
 * Idempotent : peut être rejoué sans doublon. Jamais en production.
 */
const env = require('../src/environnement');

const GROUPES = [
  { code: 'GRP-DEMO-A', nom: 'Groupe de démonstration A (fictif)', membres: ['HX', 'HY', 'HC', 'CHSLD-ERA', 'CHSLD-STL', 'RPA-TIL', 'HAD-VDP'] },
  { code: 'GRP-DEMO-B', nom: 'Groupe de démonstration B (fictif)', membres: ['HA', 'HB', 'HD', 'HPED', 'PAL-AUBE', 'RI-RUIS', 'SM-PHARE'] },
];

async function configurerChronoDemo(pool) {
  if (env.estProduction()) throw new Error('Configuration de démonstration interdite en production');
  await pool.query(`UPDATE regions r SET chrono_regional = true, chrono_provincial = true
    WHERE EXISTS (SELECT 1 FROM etablissements e WHERE e.region_id = r.id AND e.actif) AND (NOT r.chrono_regional OR NOT r.chrono_provincial)`);
  // Module Chrono sur les établissements de démonstration où il n'a pas été réglé (un refus explicite posé dans SH est respecté)
  await pool.query(`UPDATE etablissements SET modules = COALESCE(modules, '{}'::jsonb) || '{"chrono": true}' WHERE actif AND NOT (COALESCE(modules, '{}'::jsonb) ? 'chrono')`);
  for (const g of GROUPES) {
    const region = (await pool.query(`SELECT e.region_id FROM etablissements e WHERE e.code = ANY($1) AND e.region_id IS NOT NULL LIMIT 1`, [g.membres])).rows[0]?.region_id || null;
    const id = (await pool.query(`INSERT INTO groupes_ressources (code, nom, region_id) VALUES ($1, $2, $3)
      ON CONFLICT (code) DO UPDATE SET nom = EXCLUDED.nom RETURNING id`, [g.code, g.nom, region])).rows[0].id;
    await pool.query('UPDATE etablissements SET groupe_id = $2 WHERE code = ANY($1) AND groupe_id IS DISTINCT FROM $2', [g.membres, id]);
  }
}
module.exports = { configurerChronoDemo, GROUPES };

if (require.main === module) {
  const { creerPool } = require('../src/db');
  const pool = creerPool(process.env.DATABASE_URL);
  configurerChronoDemo(pool).then(() => { console.log('Chrono de démonstration configuré'); return pool.end(); })
    .catch((e) => { console.error(e.message); process.exit(1); });
}
