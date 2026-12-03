'use strict';
/**
 * Réseau de démonstration de l'Ontario (cahier n° 3, §29 ; 2 déc. 2026) : 5 hôpitaux, 10 établissements de soins de longue durée,
 * 2 centres de réadaptation et 3 transporteurs, TOUS FICTIFS (noms suffixés « (fictitious) »), dans la région Centre (Ontario),
 * autour de Durham. Patients et résidents fictifs (références seulement), capacités et événements simulés. Aucun établissement réel
 * n'est nommé : un établissement personnalisé pour un prospect se configure depuis SH, toujours avec la mention « données simulées ».
 * Idempotent (codes ON-*). Démonstration seulement.
 */
const { hacher } = require('../src/auth');

const H = [['ON-H1', 'Lakeshore General Hospital (fictitious)', 'Ajax', 43.858, -79.036], ['ON-H2', 'Durham Valley Hospital (fictitious)', 'Oshawa', 43.897, -78.865],
  ['ON-H3', 'Pickering Community Hospital (fictitious)', 'Pickering', 43.838, -79.089], ['ON-H4', 'Whitby Regional Hospital (fictitious)', 'Whitby', 43.876, -78.942],
  ['ON-H5', 'Port Perry Memorial Hospital (fictitious)', 'Port Perry', 44.104, -78.944]];
const R = [['ON-R1', 'Durham Rehabilitation Centre (fictitious)', 'Oshawa', 43.91, -78.88], ['ON-R2', 'Lakeview Rehab (fictitious)', 'Pickering', 43.83, -79.07]];
const LTC = [['ON-L1', 'Maple Grove Long-Term Care (fictitious)', 'Ajax', 43.85, -79.02], ['ON-L2', 'Harbour View LTC (fictitious)', 'Whitby', 43.86, -78.93],
  ['ON-L3', 'Oak Ridge Care Home (fictitious)', 'Oshawa', 43.92, -78.85], ['ON-L4', 'Cedar Brook LTC (fictitious)', 'Pickering', 43.85, -79.1],
  ['ON-L5', 'Riverside Manor (fictitious)', 'Bowmanville', 43.91, -78.69], ['ON-L6', 'Pine Hill Residence LTC (fictitious)', 'Uxbridge', 44.11, -79.12],
  ['ON-L7', 'Sunset Shores LTC (fictitious)', 'Ajax', 43.84, -79.05], ['ON-L8', 'Lakeridge Gardens LTC (fictitious)', 'Brooklin', 43.96, -78.96],
  ['ON-L9', 'Birchwood Care (fictitious)', 'Courtice', 43.91, -78.79], ['ON-L10', 'Willow Creek LTC (fictitious)', 'Port Perry', 44.1, -78.95]];
const T = [['ON-T1', 'Durham Ambulance Demo (fictitious)', 'ambulancier'], ['ON-T2', 'Lakeshore Medical Transport (fictitious)', 'ambulancier'], ['ON-T3', 'Accessible Ride Demo (fictitious)', 'transport_adapte']];

async function reseauOntario(pool, { silencieux = true } = {}) {
  let graine = 20261202; const rnd = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
  // Régions de l'Ontario (créées ici en démonstration ; la migration ne modifie aucune table existante)
  await pool.query(`INSERT INTO regions (code, nom, nom_en, pays) VALUES
  ('CA-ON-TOR', 'Toronto', 'Toronto', 'CA'), ('CA-ON-CEN', 'Centre (Ontario)', 'Central (Ontario)', 'CA'), ('CA-ON-EST', 'Est (Ontario)', 'East (Ontario)', 'CA'),
  ('CA-ON-OUE', 'Ouest (Ontario)', 'West (Ontario)', 'CA'), ('CA-ON-NE', 'Nord-Est (Ontario)', 'North East (Ontario)', 'CA'), ('CA-ON-NO', 'Nord-Ouest (Ontario)', 'North West (Ontario)', 'CA')
ON CONFLICT (code) DO NOTHING`);
  const region = (await pool.query("SELECT id FROM regions WHERE code = 'CA-ON-CEN'")).rows[0];
  if (!region) throw new Error('région CA-ON-CEN absente : rejouer db/schema.sql');
  await pool.query('UPDATE regions SET chrono_regional = true, chrono_provincial = true WHERE id = $1', [region.id]);
  const cfgH = (await pool.query("SELECT config_id FROM etablissements WHERE type_etablissement = 'hopital' AND config_id IS NOT NULL ORDER BY id LIMIT 1")).rows[0].config_id;
  const cfgC = (await pool.query("SELECT config_id FROM etablissements WHERE type_etablissement = 'chsld' AND config_id IS NOT NULL ORDER BY id LIMIT 1")).rows[0]?.config_id || cfgH;
  const types = async (cfg) => (await pool.query('SELECT id, code FROM types_unite WHERE config_id = $1 ORDER BY ordre', [cfg])).rows;
  const tH = await types(cfgH); const tC = await types(cfgC);
  const groupe = (await pool.query(`INSERT INTO groupes_ressources (code, nom, region_id) VALUES ('GRP-ON-LTC', 'Durham Care Group (fictitious)', $1)
    ON CONFLICT (code) DO UPDATE SET nom = EXCLUDED.nom RETURNING id`, [region.id])).rows[0].id;
  const etab = async ([code, nom, ville, lat, lon], type, cfg, extra = {}) => {
    const ex = (await pool.query('SELECT id FROM etablissements WHERE code = $1', [code])).rows[0]; if (ex) return { id: ex.id, nouveau: false };
    const id = (await pool.query(`INSERT INTO etablissements (code, nom, ville, latitude, longitude, config_id, partage, module_actif, type_etablissement, region_id, groupe_id, langue, vocation, modules)
      VALUES ($1, $2, $3, $4, $5, $6, 'complet', true, $7, $8, $9, 'en', $10, $11::jsonb) RETURNING id`,
    [code, nom, ville, lat, lon, cfg, type, region.id, extra.groupe || null, extra.vocation || 'general', JSON.stringify(extra.modules || {})])).rows[0].id;
    return { id, nouveau: true };
  };
  const lits = async (etabId, unites, occ, prefixe) => {
    for (const [ti, nomUnite, n] of unites) {
      const u = (await pool.query('INSERT INTO unites (etablissement_id, type_id, nom) VALUES ($1, $2, $3) RETURNING id', [etabId, ti, nomUnite])).rows[0].id;
      for (let i = 1; i <= n; i += 1) {
        const ch = (await pool.query('INSERT INTO chambres (unite_id, numero) VALUES ($1, $2) RETURNING id', [u, `${prefixe}${100 + i}`])).rows[0].id;
        const x = rnd(); const etat = x < occ ? 'occupe' : x < occ + 0.05 ? 'nettoyage' : x < occ + 0.08 ? 'reserve' : 'libre';
        const nsa = etat === 'occupe' && prefixe.startsWith('H') && rnd() < 0.12;
        await pool.query(`INSERT INTO lits (chambre_id, unite_id, type_id, etablissement_id, code, etat, patient_ref, etat_depuis, nsa_depuis, nsa_orientation, disponibilite_confirmee_le)
          VALUES ($1, $2, $3, $4, $5, $6, $7, now() - make_interval(mins => $8::int), $9, $10, $11)`,
        [ch, u, ti, etabId, `${prefixe}-${100 + i}`, etat, ['occupe', 'reserve'].includes(etat) ? `P-${String(10000 + Math.floor(rnd() * 89999))}` : null, 30 + Math.floor(rnd() * 5000),
          nsa ? new Date(Date.now() - (2 + Math.floor(rnd() * 60)) * 86400000) : null, nsa ? (rnd() < 0.7 ? 'chsld' : rnd() < 0.5 ? 'readaptation' : 'domicile') : null,
          etat === 'libre' && rnd() < 0.5 ? new Date(Date.now() - Math.floor(rnd() * 20) * 3600000) : null]);
      }
    }
  };
  let crees = 0;
  for (const [i, h] of H.entries()) {
    const e = await etab(h, 'hopital', cfgH); if (!e.nouveau) continue; crees += 1;
    const med = tH.find((x) => x.code === 'MED') || tH[0]; const chir = tH.find((x) => x.code === 'CHIR') || tH[1] || tH[0];
    await lits(e.id, [[med.id, 'Medicine', 18 + i * 2], [chir.id, 'Surgery', 10 + i]], i === 1 ? 0.97 : 0.86, `H${i + 1}`);
    const n = 8 + i * 2; const occ = i === 1 ? n : Math.floor(n * (0.6 + rnd() * 0.3));
    for (let k = 1; k <= n; k += 1) await pool.query(`INSERT INTO civieres (etablissement_id, code, categorie, etat, patient_ref, arrivee_le, etat_depuis) VALUES ($1, $2, 'reguliere', $3, $4, $5, now())`,
      [e.id, `ED-${i + 1}${String(k).padStart(2, '0')}`, k <= occ ? 'occupee' : 'libre', k <= occ ? `P-${String(20000 + Math.floor(rnd() * 79999))}` : null, k <= occ ? new Date(Date.now() - Math.floor(rnd() * 30) * 3600000) : null]);
  }
  for (const [i, r] of R.entries()) { const e = await etab(r, 'hopital', cfgH, { vocation: 'specialise' }); if (!e.nouveau) continue; crees += 1; await lits(e.id, [[(tH.find((x) => x.code === 'MED') || tH[0]).id, 'Rehabilitation', 14]], 0.8, `R${i + 1}`); }
  for (const [i, l] of LTC.entries()) {
    const e = await etab(l, 'chsld', cfgC, { groupe: i < 5 ? groupe : null, modules: { residents: true, hospitalisations: true, reseau_chsld: true, demandes_hebergement: true, chambres: true } });
    if (!e.nouveau) continue; crees += 1;
    await lits(e.id, [[tC[0].id, 'Long-term care', 20 + (i % 4) * 4]], i === 2 ? 1 : 0.9, `L${i + 1}`);
    for (let k = 0; k < (i % 3); k += 1) await pool.query(`INSERT INTO demandes_hebergement (etablissement_id, numero, provenance, reference_externe, statut, cree_le)
      VALUES ($1, $2, 'mecanisme_acces', $3, $4, now() - make_interval(days => $5::int))`, [e.id, `DH-ON${i + 1}${k}`, `OH-${String(100000 + Math.floor(rnd() * 899999))}`, k ? 'en_verification' : 'recue', 1 + Math.floor(rnd() * 20)]);
  }
  const cfgSecours = (await pool.query("SELECT config_id FROM organisations_secours ORDER BY id LIMIT 1")).rows[0]?.config_id || cfgH;
  for (const [code, nom, type] of T) {
    const ex = (await pool.query('SELECT id FROM organisations_secours WHERE code = $1', [code])).rows[0]; if (ex) continue;
    const o = (await pool.query(`INSERT INTO organisations_secours (code, nom, type, profils, config_id, region_id) VALUES ($1, $2, $3, '{ambulance}', $4, $5) RETURNING id`, [code, nom, type, cfgSecours, region.id])).rows[0].id;
    for (let k = 1; k <= 3; k += 1) await pool.query('INSERT INTO unites_secours (organisation_id, numero, plaque) VALUES ($1, $2, $3)', [o, `${code.slice(3)}-${k}`, `DEMO ${code.slice(3)}${k}`]);
  }
  // Direction régionale de démonstration : vues agrégées de sa région seulement
  const dir = (await pool.query(`INSERT INTO directions_regionales (code, nom, region_id) VALUES ('DIR-ON-CEN', 'Central Region Direction (fictitious)', $1)
    ON CONFLICT (code) DO UPDATE SET nom = EXCLUDED.nom RETURNING id`, [region.id])).rows[0].id;
  if (!(await pool.query("SELECT 1 FROM utilisateurs WHERE email = 'region.on@demo.arrimo'")).rowCount && process.env.DEMO_MOT_DE_PASSE) {
    const u = (await pool.query(`INSERT INTO utilisateurs (email, nom, mot_de_passe_hash, role, langue_interface) VALUES ('region.on@demo.arrimo', 'Morgan Clarke', $1, 'direction_regionale', 'en') RETURNING id`,
      [hacher(process.env.DEMO_MOT_DE_PASSE)])).rows[0].id;
    await pool.query('INSERT INTO utilisateur_directions (utilisateur_id, direction_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [u, dir]);
  }
  // Comptes de démonstration d'établissements de l'Ontario (3 déc. 2026) : un CHSLD (LTC) et un hôpital, en anglais, mot de passe commun de la démo
  if (process.env.DEMO_MOT_DE_PASSE) {
    for (const [email, nom, code, profil] of [['ltc.on@demo.arrimo', 'Jordan Reid · Maple Grove LTC', 'ON-L1', 'direction_coordination'], ['hospital.on@demo.arrimo', 'Avery Singh · Lakeshore General', 'ON-H1', null]]) {
      const etab = (await pool.query('SELECT id FROM etablissements WHERE code = $1', [code])).rows[0];
      if (!etab || (await pool.query('SELECT 1 FROM utilisateurs WHERE email = $1', [email])).rowCount) continue;
      const u = (await pool.query(`INSERT INTO utilisateurs (email, nom, mot_de_passe_hash, role, profil, langue_interface) VALUES ($1, $2, $3, 'admin_etab', $4, 'en') RETURNING id`,
        [email, nom, hacher(process.env.DEMO_MOT_DE_PASSE), profil])).rows[0].id;
      await pool.query('INSERT INTO utilisateur_etablissements (utilisateur_id, etablissement_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [u, etab.id]);
    }
  }
  if (!silencieux) console.log(`Réseau Ontario de démonstration : ${crees} établissement(s) créé(s).`);
  return { crees };
}
module.exports = { reseauOntario };
