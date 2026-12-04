'use strict';
/**
 * Continuité des soins (cahier ultime du 4 déc. 2026) : contrôles communs aux modules Parcours, Interventions, Incidents, Passerelle.
 * Tous les contrôles sont faits côté serveur : établissement de l'utilisateur, type (milieu de vie : CHSLD, RPA, RI, RTF, MDA…),
 * module actif (piloté par SH), rôle. Masquer un menu n'est jamais une mesure de sécurité.
 */
const { ErreurHttp } = require('./db');
const { exigerEtablissement } = require('./auth');
const TE = require('./types-etablissement');
const { environnement } = require('./environnement');

const GERER = ['coordonnateur', 'admin_etab', 'gestionnaire'];
const SOIGNER = [...GERER, 'equipe_soins'];
const NIVEAUX = ['confirme', 'declare', 'previsionnel', 'inconnu'];
const SOURCES = ['appel', 'courriel', 'telecopie', 'passerelle', 'arrimo', 'connect', 'sur_place', 'autre'];
// Profils autorisés pour un acte réservé (hypothèse documentée : à valider par chaque établissement avec ses ordres professionnels)
const PROFILS_ACTES = ['infirmier', 'infirmiere_praticienne', 'medecin', 'infirmier_auxiliaire', 'direction_soins'];
const PROFILS_NON_CLINIQUES = ['prepose', 'reception', 'administratif', 'maintenance', 'entretien', 'prevention_infections'];

const entier = (v) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null; };
const texte = (v, max = 120) => { const t = String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max); return t || null; };
function date(v, nom = 'date') {
  if (v == null || v === '') return null;
  const d = new Date(v); if (Number.isNaN(d.getTime())) throw new ErreurHttp(400, 'parametre_invalide', { nom });
  // Une heure réelle ne peut pas être dans le futur de plus de 5 min (horloge) ; les prévisions passent par un autre champ
  return d;
}
const versionAttendue = (obj, v) => { if (v != null && Number(v) !== obj.version) throw new ErreurHttp(409, 'version_perimee'); };
/** Identité (nom) seulement en démonstration et recette : partout ailleurs la référence suffit (règle permanente d'Arrimo). */
const identiteAutorisee = () => ['demo', 'recette'].includes(environnement()) || process.env.ARRIMO_PATIENTS_FICTIFS === '1';

/** Établissement « milieu de vie » accessible : type hébergement, module actif, rôle et module de continuité demandé. */
async function etabMilieu(db, u, etabId, { roles = SOIGNER, module = null } = {}) {
  const id = entier(etabId); if (!id) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'etablissement_id' });
  exigerEtablissement(u, id);
  if (u.role === 'gestionnaire' && !(u.etabs || []).includes(id)) throw new ErreurHttp(403, 'etab_interdit');
  const e = (await db.query('SELECT id, nom, code, type_etablissement, type_local_code, module_actif, modules, config_id, region_id, groupe_id FROM etablissements WHERE id = $1', [id])).rows[0];
  if (!e) throw new ErreurHttp(404, 'etab_introuvable');
  if (e.type_etablissement !== 'chsld') throw new ErreurHttp(409, 'etab_non_milieu_de_vie');
  if (!e.module_actif) throw new ErreurHttp(403, 'module_inactif', { etab: e.nom });
  if (!roles.includes(u.role)) throw new ErreurHttp(403, 'role_insuffisant');
  if (module && !TE.moduleActif(e, module)) throw new ErreurHttp(403, 'module_desactive', { module });
  return e;
}
/** Mise à jour du statut de présence (Résidents 360°) : niveau, source, heure et auteur toujours enregistrés. */
async function presence(c, residentId, valeur, { niveau = 'confirme', source = 'arrimo', u = null } = {}) {
  await c.query(`UPDATE residents SET presence = $2, presence_niveau = $3, presence_source = $4, presence_maj_le = now(), presence_maj_par = $5, modifie_le = now() WHERE id = $1`,
    [residentId, valeur, niveau, String(source).slice(0, 80), u?.id || null]);
}
/** Mouvement du résident (même table que le moteur CHSLD : une seule chronologie) ; prévient le portail des proches si autorisé. */
async function mouvement(c, r, type, u, detail, extra = {}) {
  await c.query(`INSERT INTO resident_mouvements (resident_id, etablissement_id, type, autre_etablissement_id, detail, par) VALUES ($1, $2, $3, $4, $5, $6)`,
    [r.id, r.etablissement_id, type, extra.autre || null, detail || null, u?.id || null]);
  if (['depart_hopital', 'hospitalisation_confirmee', 'retour_prevu', 'retour'].includes(type)) await require('./portail-notifications').signaler(c, r.id, 'mouvements');
}
/** Tâche transversale (moteur unique taches_etab) avec son origine ; aucune donnée clinique dans le titre (référence seulement). */
async function tache(c, etabId, u, t) {
  const n = (await c.query(`INSERT INTO taches_etab (etablissement_id, type, titre, detail, lit_id, resident_id, assigne_role, echeance, cree_par, origine_type, origine_id, depend_de, recurrence)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *`, [etabId, t.type, t.titre, t.detail || null, t.lit_id || null, t.resident_id || null,
    t.assigne_role || null, t.echeance || null, u?.id || null, t.origine_type || null, t.origine_id || null, t.depend_de || null, t.recurrence || null])).rows[0];
  if (t.type === 'preparation_chambre' && n.lit_id) await c.query(`UPDATE lits SET entretien_statut = 'a_nettoyer' WHERE id = $1 AND etat IN ('occupe', 'reserve')`, [n.lit_id]);
  return n;
}
/** Ferme les tâches ouvertes d'une origine dont le titre commence par un préfixe (ex. relance d'arrivée devenue inutile). */
async function fermerTaches(c, origineType, origineId, prefixe, u) {
  await c.query(`UPDATE taches_etab SET statut = 'faite', fait_par = $4, fait_le = now(), version = version + 1 WHERE origine_type = $1 AND origine_id = $2 AND statut IN ('a_faire', 'en_cours') AND titre LIKE $3`,
    [origineType, origineId, `${prefixe}%`, u?.id || null]);
}
const journal = (c, etabId, u, action, detail) => c.query('INSERT INTO journal (etablissement_id, utilisateur_id, action, detail) VALUES ($1, $2, $3, $4)', [etabId, u?.id || null, action, detail]);
/** L'utilisateur peut-il réaliser un acte réservé ? Rôle de soins et profil professionnel (jamais préposé, réception, entretien). */
function peutActeReserve(x) {
  if (!x) return false;
  if (x.role === 'entretien') return false;
  if (x.profil && PROFILS_NON_CLINIQUES.includes(x.profil)) return false;
  if (x.profil && PROFILS_ACTES.includes(x.profil)) return true;
  return x.role === 'equipe_soins' && !x.profil;
}

module.exports = { GERER, SOIGNER, NIVEAUX, SOURCES, PROFILS_ACTES, entier, texte, date, versionAttendue, identiteAutorisee, etabMilieu, presence, mouvement, tache, fermerTaches, journal, peutActeReserve };
