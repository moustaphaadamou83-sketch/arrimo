'use strict';
/**
 * Postes de travail (cahier « Espaces personnels et dashboards métiers », 30 nov. 2026) : qui est la personne connectée, où elle
 * travaille (établissement, département, unité, étage, zone), son quart et l'heure locale de son établissement.
 * Tout vient du compte réel (utilisateurs, utilisateur_postes) ; rien n'est codé en dur. Aucune donnée médicale.
 * Le poste sert aussi de périmètre : un agent ne reçoit que les tâches de son département, étage ou zone lorsqu'ils sont définis.
 */
const { ErreurHttp } = require('./db');
const { exigerEtablissement } = require('./auth');
const F = require('./fuseau');
const REG = require('./registre-modules');

const ROLES = {
  fr: { admin_etab: 'Direction', coordonnateur: 'Coordination', gestionnaire: 'Gestion du réseau', equipe_soins: 'Personnel soignant', entretien: 'Entretien', urgence: 'Urgence' },
  en: { admin_etab: 'Management', coordonnateur: 'Coordination', gestionnaire: 'Network management', equipe_soins: 'Care staff', entretien: 'Housekeeping', urgence: 'Emergency' },
};
const OPERATIONS = ['nettoyage', 'verification', 'preparation', 'tache'];
const ADMINS = ['admin_etab', 'gestionnaire'];

function seuilsValides(o) {
  if (o === null || o === undefined) return {};
  if (typeof o !== 'object' || Array.isArray(o)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'seuils_operations' });
  const r = {};
  for (const [k, v] of Object.entries(o)) {
    if (!OPERATIONS.includes(k) || !Number.isInteger(v) || v < 1 || v > 1440) throw new ErreurHttp(400, 'parametre_invalide', { nom: `seuils_operations.${k}` });
    r[k] = v;
  }
  return r;
}
/** Seuil d'une opération (minutes) : établissement d'abord, puis profil de pays (nettoyage_cible_min), puis 30 min. */
async function seuil(db, etabId, operation) {
  const r = (await db.query(`SELECT e.seuils_operations, c.nettoyage_cible_min FROM etablissements e JOIN config_pays c ON c.id = e.config_id WHERE e.id = $1`, [etabId])).rows[0] || {};
  const v = Number(r.seuils_operations?.[operation]);
  if (v > 0) return v;
  if (['nettoyage', 'verification', 'preparation'].includes(operation) && Number(r.nettoyage_cible_min) > 0) return Number(r.nettoyage_cible_min);
  return 30;
}
const hm = (t) => (t ? String(t).slice(0, 5) : null);
// Date SQL (type date) → AAAA-MM-JJ, sans glissement de fuseau
const iso = (d) => (d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : d ? String(d).slice(0, 10) : null);
/** Condition SQL « x est absent aujourd'hui (heure locale de l'établissement) » ; alias x (utilisateur), paramètre $etab. */
const ABSENT_SQL = (etab) => `EXISTS (SELECT 1 FROM utilisateur_postes ap JOIN etablissements ae ON ae.id = ap.etablissement_id
  WHERE ap.utilisateur_id = x.id AND ap.etablissement_id = ${etab} AND ap.absent_du IS NOT NULL
    AND (now() AT TIME ZONE ${require('./fuseau').SQL.replace(/\be\./g, 'ae.')})::date BETWEEN ap.absent_du AND ap.absent_au)`;
function quartEnCours(debut, fin, heure) {
  if (!debut || !fin || !heure) return null;
  return debut <= fin ? heure >= debut && heure < fin : heure >= debut || heure < fin;   // quart de nuit : 22 h – 6 h
}

/** Poste brut (périmètre) d'un utilisateur dans un établissement, ou null. */
async function poste(db, utilisateurId, etabId) {
  return (await db.query('SELECT * FROM utilisateur_postes WHERE utilisateur_id = $1 AND etablissement_id = $2', [utilisateurId, etabId])).rows[0] || null;
}

/** Identité et poste de la personne connectée (bandeau de tous les Accueils). */
async function moi(pool, u, etabId) {
  exigerEtablissement(u, etabId);
  const L = u.langue === 'en' ? 'en' : 'fr';
  const [e, p, tz] = await Promise.all([
    pool.query('SELECT id, nom, ville, type_etablissement FROM etablissements WHERE id = $1', [etabId]).then((r) => r.rows[0]),
    poste(pool, u.id, etabId), F.deEtablissement(pool, etabId)]);
  if (!e) throw new ErreurHttp(404, 'etab_introuvable');
  const fam = REG.familleDe(e.type_etablissement);
  const modele = REG.profilDe(fam, u);
  const maintenant = new Date(); const loc = F.local(maintenant, tz.fuseau);
  const debut = hm(p?.quart_debut); const fin = hm(p?.quart_fin);
  return {
    nom: u.nom, email: u.email, role: u.role, profil: u.profil || null,
    fonction: p?.fonction || (modele ? modele[L] : null) || ROLES[L][u.role] || u.role,
    etablissement: { id: e.id, nom: e.nom, ville: e.ville },
    departement: p?.departement || null, unite: p?.unite || null, etage: p?.etage || null, zone: p?.zone || null,
    poste_defini: !!p,
    absence: p?.absent_du && p?.absent_au && loc.jour >= iso(p.absent_du) && loc.jour <= iso(p.absent_au) ? { du: iso(p.absent_du), au: iso(p.absent_au), motif: p.absence_motif } : null,
    quart: debut && fin ? { debut, fin, en_cours: quartEnCours(debut, fin, loc.heure) } : null,
    fuseau: tz.fuseau, fuseau_source: tz.source, maintenant: maintenant.toISOString(), jour_local: loc.jour, heure_locale: loc.heure,
  };
}

/** Personnel d'un établissement et leurs postes (administration de l'établissement). */
async function liste(pool, u, etabId) {
  exigerEtablissement(u, etabId);
  if (!ADMINS.includes(u.role)) throw new ErreurHttp(403, 'role_insuffisant');
  return (await pool.query(`SELECT u.id, u.nom, u.email, u.role, u.profil, u.actif, p.fonction, p.departement, p.unite, p.etage, p.zone,
      to_char(p.quart_debut, 'HH24:MI') AS quart_debut, to_char(p.quart_fin, 'HH24:MI') AS quart_fin,
      to_char(p.absent_du, 'YYYY-MM-DD') AS absent_du, to_char(p.absent_au, 'YYYY-MM-DD') AS absent_au, p.absence_motif
    FROM utilisateurs u JOIN utilisateur_etablissements ue ON ue.utilisateur_id = u.id AND ue.etablissement_id = $1
    LEFT JOIN utilisateur_postes p ON p.utilisateur_id = u.id AND p.etablissement_id = $1
    ORDER BY u.actif DESC, u.nom`, [etabId])).rows;
}

const texte = (v, max, nom) => {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || v.trim().length > max) throw new ErreurHttp(400, 'parametre_invalide', { nom });
  return v.trim();
};
const heureValide = (v, nom) => {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw new ErreurHttp(400, 'parametre_invalide', { nom });
  return v;
};
/** Fixe le poste d'un employé (direction de l'établissement ou gestionnaire réseau) ; journalisé. */
async function modifier(pool, u, utilisateurId, b, { journalAdmin }) {
  const etabId = Number(b.etablissement_id);
  exigerEtablissement(u, etabId);
  if (!ADMINS.includes(u.role)) throw new ErreurHttp(403, 'role_insuffisant');
  const cible = (await pool.query(`SELECT u.id, u.nom, u.email FROM utilisateurs u JOIN utilisateur_etablissements ue ON ue.utilisateur_id = u.id
    WHERE u.id = $1 AND ue.etablissement_id = $2`, [utilisateurId, etabId])).rows[0];
  if (!cible) throw new ErreurHttp(404, 'utilisateur_introuvable');
  const v = { fonction: texte(b.fonction, 80, 'fonction'), departement: texte(b.departement, 80, 'departement'), unite: texte(b.unite, 80, 'unite'),
    etage: texte(b.etage, 20, 'etage'), zone: texte(b.zone, 80, 'zone'), quart_debut: heureValide(b.quart_debut, 'quart_debut'), quart_fin: heureValide(b.quart_fin, 'quart_fin') };
  if (!v.quart_debut !== !v.quart_fin) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'quart' });
  const r = (await pool.query(`INSERT INTO utilisateur_postes (utilisateur_id, etablissement_id, fonction, departement, unite, etage, zone, quart_debut, quart_fin, modifie_par)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    ON CONFLICT (utilisateur_id, etablissement_id) DO UPDATE SET fonction = $3, departement = $4, unite = $5, etage = $6, zone = $7, quart_debut = $8, quart_fin = $9,
      modifie_le = now(), modifie_par = $10 RETURNING *`,
  [cible.id, etabId, v.fonction, v.departement, v.unite, v.etage, v.zone, v.quart_debut, v.quart_fin, u.id || null])).rows[0];
  await journalAdmin(pool, u, 'Poste de travail modifié', cible.email,
    [v.fonction, v.departement, v.unite, v.etage && `étage ${v.etage}`, v.zone, v.quart_debut && `${v.quart_debut}–${v.quart_fin}`].filter(Boolean).join(' · ') || 'poste vidé', etabId);
  return { ...r, quart_debut: hm(r.quart_debut), quart_fin: hm(r.quart_fin) };
}

const MOTIFS_ABSENCE = ['conge', 'formation', 'affectation', 'autre'];
/**
 * Absence d'un employé (direction) : période et motif ADMINISTRATIF seulement (jamais médical). Pendant l'absence, ses tâches ouvertes
 * reviennent à la file de son rôle (journalisé), aucune tâche ne peut lui être attribuée et l'attribution automatique l'ignore.
 * du = null : absence retirée.
 */
async function absence(pool, u, utilisateurId, b, { journalAdmin }) {
  const etabId = Number(b.etablissement_id);
  exigerEtablissement(u, etabId);
  if (!ADMINS.includes(u.role)) throw new ErreurHttp(403, 'role_insuffisant');
  const cible = (await pool.query(`SELECT u.id, u.email FROM utilisateurs u JOIN utilisateur_etablissements ue ON ue.utilisateur_id = u.id
    WHERE u.id = $1 AND ue.etablissement_id = $2`, [utilisateurId, etabId])).rows[0];
  if (!cible) throw new ErreurHttp(404, 'utilisateur_introuvable');
  const jour = (v, nom) => { if (v == null || v === '') return null; if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new ErreurHttp(400, 'parametre_invalide', { nom }); return v; };
  const du = jour(b.du, 'du'); const au = du ? jour(b.au, 'au') : null;
  if (du && (!au || au < du)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'au' });
  const motif = du ? (MOTIFS_ABSENCE.includes(b.motif) ? b.motif : 'autre') : null;
  await pool.query(`INSERT INTO utilisateur_postes (utilisateur_id, etablissement_id, absent_du, absent_au, absence_motif, modifie_par) VALUES ($1, $2, $3, $4, $5, $6)
    ON CONFLICT (utilisateur_id, etablissement_id) DO UPDATE SET absent_du = $3, absent_au = $4, absence_motif = $5, modifie_le = now(), modifie_par = $6`,
  [cible.id, etabId, du, au, motif, u.id || null]);
  await journalAdmin(pool, u, du ? 'Absence déclarée' : 'Absence retirée', cible.email, du ? `${du} → ${au} · ${motif}` : '', etabId);
  const remises = await appliquerAbsences(pool, etabId);
  return { utilisateur_id: cible.id, absent_du: du, absent_au: au, absence_motif: motif, taches_remises: remises };
}
/** Tâches ouvertes des personnes absentes aujourd'hui → file de leur rôle (journalisé). Appelé à la déclaration et toutes les 15 min. */
async function appliquerAbsences(pool, etabId = null) {
  const r = await pool.query(`UPDATE taches_etab t SET assigne_a = NULL, version = version + 1 FROM utilisateurs x
    WHERE x.id = t.assigne_a AND t.statut IN ('a_faire', 'en_cours') AND ($1::int IS NULL OR t.etablissement_id = $1) AND ${ABSENT_SQL('t.etablissement_id')}
    RETURNING t.id, t.etablissement_id, x.nom`, [etabId]);
  for (const t of r.rows) await pool.query("INSERT INTO journal (etablissement_id, action, detail) VALUES ($1, 'Tâche attribuée', $2)", [t.etablissement_id, `tâche ${t.id} → file du rôle (absence de ${t.nom})`]);
  if (r.rowCount) require('./flux').signaler();
  return r.rowCount;
}

/** Périmètre d'un agent : une ressource est dans son périmètre si chaque critère défini (département, étage, zone) correspond. */
function dansPerimetre(p, lieu) {
  if (!p) return true;
  const eq = (a, b) => String(a || '').trim().toLocaleLowerCase('fr') === String(b || '').trim().toLocaleLowerCase('fr');
  if (p.departement && !eq(p.departement, lieu.departement)) return false;
  if (p.etage && !eq(p.etage, lieu.etage)) return false;
  if (p.zone && lieu.zone && !eq(p.zone, lieu.zone)) return false;
  return true;
}

module.exports = { OPERATIONS, seuilsValides, seuil, poste, moi, liste, modifier, absence, appliquerAbsences, ABSENT_SQL, dansPerimetre, quartEnCours };
