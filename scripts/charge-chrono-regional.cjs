'use strict';
/**
 * Test de charge de Chrono régional (cahier n° 3, §31) : génère N établissements FICTIFS dans une base de test dédiée
 * (hôpitaux avec lits, civières et patients NSA ; CHSLD avec places et demandes ; transports), puis mesure le temps de la vue régionale
 * (10 appels, médiane et 95e centile) et le temps de la liste nominative paginée. Base de test seulement (nom exigé : *_charge_test).
 *   TEST_DATABASE_URL=postgresql://…/arrimo_charge_test node scripts/charge-chrono-regional.cjs 100 500 1000
 */
const { creerPool } = require('../src/db');
const { viderBase } = require('../db/vider');
const { seed } = require('../db/seed');
const CR = require('../src/chrono-regional');

(async () => {
  const url = process.env.TEST_DATABASE_URL || '';
  if (!/_charge_test(\?|$)/.test(url)) throw new Error('base de charge dédiée exigée (nom se terminant par _charge_test)');
  process.env.ARRIMO_ENV = 'demo'; require('../tests/routeur-fictif.cjs').activer();   // aucun appel réseau pendant la génération
  const pool = creerPool(url); const tailles = process.argv.slice(2).map(Number).filter((x) => x > 0);
  const resultats = [];
  for (const N of tailles.length ? tailles : [100, 500, 1000]) {
    await viderBase(pool); await seed(pool, { silencieux: true });
    const region = (await pool.query("SELECT id FROM regions WHERE code = 'CA-ON-CEN'")).rows[0].id;
    const cfg = (await pool.query('SELECT config_id FROM etablissements ORDER BY id LIMIT 1')).rows[0].config_id;
    const type = (await pool.query('SELECT id FROM types_unite WHERE config_id = $1 ORDER BY ordre LIMIT 1', [cfg])).rows[0].id;
    const t0 = Date.now();
    // Établissements : 1 sur 3 hôpital, sinon CHSLD ; positions réparties ; tout en SQL (generate_series) pour la vitesse
    await pool.query(`INSERT INTO etablissements (code, nom, ville, latitude, longitude, config_id, partage, module_actif, type_etablissement, region_id)
      SELECT 'CH' || g, 'Charge ' || g || ' (fictif)', 'Ville', 43.5 + (g % 50) * 0.01, -79.5 + (g / 50) * 0.01, $1, 'complet', true, CASE WHEN g % 3 = 0 THEN 'hopital' ELSE 'chsld' END, $2
      FROM generate_series(1, $3) g`, [cfg, region, N]);
    await pool.query(`INSERT INTO unites (etablissement_id, type_id, nom) SELECT e.id, $1, 'U' FROM etablissements e WHERE e.code LIKE 'CH%'`, [type]);
    await pool.query(`INSERT INTO chambres (unite_id, numero) SELECT u.id, 'C' || g FROM unites u JOIN etablissements e ON e.id = u.etablissement_id AND e.code LIKE 'CH%', generate_series(1, 30) g`);
    await pool.query(`INSERT INTO lits (chambre_id, unite_id, type_id, etablissement_id, code, etat, patient_ref, etat_depuis, nsa_depuis, nsa_orientation)
      SELECT c.id, u.id, $1, u.etablissement_id, 'L' || c.id, CASE WHEN c.id % 10 = 0 THEN 'libre' ELSE 'occupe' END, CASE WHEN c.id % 10 = 0 THEN NULL ELSE 'P-' || lpad((c.id % 99999)::text, 5, '0') END,
        now() - interval '2 hours', CASE WHEN e.type_etablissement = 'hopital' AND c.id % 9 = 0 AND c.id % 10 <> 0 THEN now() - (c.id % 60) * interval '1 day' END, CASE WHEN e.type_etablissement = 'hopital' AND c.id % 9 = 0 AND c.id % 10 <> 0 THEN 'chsld' END
      FROM chambres c JOIN unites u ON u.id = c.unite_id JOIN etablissements e ON e.id = u.etablissement_id AND e.code LIKE 'CH%'`, [type]);
    await pool.query(`INSERT INTO civieres (etablissement_id, code, categorie, etat, patient_ref, arrivee_le, etat_depuis) SELECT e.id, 'CV' || g, 'reguliere', CASE WHEN g % 4 = 0 THEN 'libre' ELSE 'occupee' END,
        CASE WHEN g % 4 = 0 THEN NULL ELSE 'P-' || lpad(((e.id * 13 + g) % 99999)::text, 5, '0') END, CASE WHEN g % 4 = 0 THEN NULL ELSE now() - g * interval '1 hour' END, now()
      FROM etablissements e, generate_series(1, 12) g WHERE e.code LIKE 'CH%' AND e.type_etablissement = 'hopital'`);
    await pool.query(`INSERT INTO demandes_hebergement (etablissement_id, numero, provenance, statut, cree_le) SELECT e.id, 'DH-C' || e.id || '-' || g, 'mecanisme_acces', 'recue', now() - g * interval '1 day'
      FROM etablissements e, generate_series(1, 3) g WHERE e.code LIKE 'CH%' AND e.type_etablissement = 'chsld'`);
    await pool.query('ANALYZE');
    const generation = Date.now() - t0;
    const u = { id: null, role: 'gestionnaire', gestionnaire: true, etabs: [], langue: 'fr' };
    const temps = [];
    for (let i = 0; i < 10; i += 1) { const a = Date.now(); const r = await CR.vue(pool, u, { niveau: 'region', id: region, sansCache: true }); temps.push(Date.now() - a); if (i === 0 && r.totaux.etablissements < N) throw new Error('périmètre incomplet'); }
    temps.sort((a, b) => a - b);
    const lits = (await pool.query("SELECT count(*)::int n FROM lits l JOIN etablissements e ON e.id = l.etablissement_id WHERE e.code LIKE 'CH%'")).rows[0].n;
    // Utilisateurs simultanés : 25 puis 50 consultations lancées en même temps (même pool de connexions que le serveur)
    const simult = {};
    for (const [k, partage] of [[25, false], [50, false], [50, true]]) { const a0 = Date.now(); const t = await Promise.all(Array.from({ length: k }, async (_, i) => { const a = Date.now(); await CR.vue(pool, { ...u, id: i }, { niveau: 'region', id: region, sansCache: !partage }); return Date.now() - a; }));
      t.sort((x, y) => x - y); const n = `u${k}${partage ? '_partage' : '_sans_partage'}`; simult[`${n}_total_ms`] = Date.now() - a0; simult[`${n}_p95_ms`] = t[Math.floor(k * 0.95) - 1]; }
    resultats.push({ etablissements: N, lits, generation_ms: generation, vue_mediane_ms: temps[5], vue_p95_ms: temps[9], vue_min_ms: temps[0], ...simult });
    console.log(JSON.stringify(resultats[resultats.length - 1]));
  }
  await pool.end();
})().catch((e) => { console.error('ERREUR', e.message); process.exit(1); });
