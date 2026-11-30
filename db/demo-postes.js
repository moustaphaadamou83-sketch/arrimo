'use strict';
/**
 * Comptes de démonstration nominatifs (30 nov. 2026) : noms de personnes FICTIFS et postes de travail, pour qu'on voie sur chaque écran
 * qui fait quoi. Démonstration seulement (comptes @demo.arrimo et @chsld.example.invalid). Aucun département n'est imposé : la démo n'en
 * définit pas sur ses lits, et un département sans correspondance viderait le périmètre de l'agent.
 */
const POSTES = [
  ['direction.a@demo.arrimo', 'Claire Bouchard', 'HX', { fonction: 'Directrice des opérations' }],
  ['hopital.a@demo.arrimo', 'Julie Tremblay', 'HX', { fonction: 'Coordonnatrice des lits', zone: 'Tout l’hôpital', quart_debut: '08:00', quart_fin: '16:00' }],
  ['admissions.a@demo.arrimo', 'Olivier Gagnon', 'HX', { fonction: 'Agent d’accueil et d’admission', unite: 'Admissions', quart_debut: '07:00', quart_fin: '15:00' }],
  ['triage.a@demo.arrimo', 'Sophie Roy', 'HX', { fonction: 'Infirmière au triage', unite: 'Urgence', quart_debut: '07:00', quart_fin: '19:00' }],
  ['soins.a@demo.arrimo', 'Émilie Côté', 'HX', { fonction: 'Infirmière', unite: 'Médecine', zone: 'Aile A', quart_debut: '07:00', quart_fin: '15:00' }],
  ['entretien.a@demo.arrimo', 'Aminata Diallo', 'HX', { fonction: 'Agente d’entretien', unite: 'Médecine', zone: 'Étage 2', quart_debut: '14:00', quart_fin: '22:00' }],
  ['hopital.b@demo.arrimo', 'Simon Lavoie', 'HY', { fonction: 'Coordonnateur des lits', quart_debut: '08:00', quart_fin: '16:00' }],
  ['entretien.b@demo.arrimo', 'Luc Fortin', 'HY', { fonction: 'Agent d’entretien', unite: 'Médecine', zone: 'Étage 1', quart_debut: '07:00', quart_fin: '15:00' }],
  ['coordination.erables@chsld.example.invalid', 'Hélène Pelletier', null, { fonction: 'Directrice et coordonnatrice de l’hébergement' }],
  ['soins.erables@chsld.example.invalid', 'Karim Benali', null, { fonction: 'Préposé aux bénéficiaires', zone: 'Aile B', quart_debut: '07:00', quart_fin: '15:00' }],
  ['entretien.erables@chsld.example.invalid', 'Rosa Lima', null, { fonction: 'Préposée à l’entretien ménager', zone: 'Aile B', quart_debut: '08:00', quart_fin: '16:00' }],
];
/** Applique noms et postes aux comptes existants (aucun compte créé ici) ; l'établissement est celui du compte si non précisé. */
async function appliquerPostes(pool) {
  let n = 0;
  for (const [email, nom, code, p] of POSTES) {
    const u = (await pool.query(`SELECT u.id, (SELECT ue.etablissement_id FROM utilisateur_etablissements ue WHERE ue.utilisateur_id = u.id ORDER BY 1 LIMIT 1) AS etab
      FROM utilisateurs u WHERE u.email = $1`, [email])).rows[0];
    if (!u) continue;
    const etab = code ? (await pool.query('SELECT id FROM etablissements WHERE code = $1', [code])).rows[0]?.id : u.etab;
    if (!etab) continue;
    await pool.query('UPDATE utilisateurs SET nom = $2 WHERE id = $1', [u.id, nom]);
    await pool.query(`INSERT INTO utilisateur_postes (utilisateur_id, etablissement_id, fonction, departement, unite, etage, zone, quart_debut, quart_fin)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (utilisateur_id, etablissement_id) DO UPDATE SET fonction = $3, departement = $4, unite = $5, etage = $6, zone = $7, quart_debut = $8, quart_fin = $9, modifie_le = now()`,
    [u.id, etab, p.fonction || null, p.departement || null, p.unite || null, p.etage || null, p.zone || null, p.quart_debut || null, p.quart_fin || null]);
    n += 1;
  }
  return n;
}
module.exports = { POSTES, appliquerPostes };
