'use strict';
/* Migration 37 : type d'établissement sur la fiche SH et catalogue de modules par type (commun, hôpital, CHSLD, optionnel).
   Le catalogue reprend src/types-etablissement.js (source unique) : un module n'est souscriptible que s'il est disponible. */
const TYPES_ETABLISSEMENT_VERSION = 37;
async function migrerTypesEtablissement(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [TYPES_ETABLISSEMENT_VERSION])).rowCount) return false;
  await c.query(`ALTER TABLE hopitaux ADD COLUMN IF NOT EXISTS type_etablissement text NOT NULL DEFAULT 'hopital'
    CHECK (type_etablissement IN ('hopital','chsld','maison_aines','rpa','ressource_intermediaire'))`);
  await c.query(`ALTER TABLE sh_modules_catalogue
    ADD COLUMN IF NOT EXISTS categorie text NOT NULL DEFAULT 'hopital' CHECK (categorie IN ('commun','hopital','chsld','secours','optionnel')),
    ADD COLUMN IF NOT EXISTS types text[] NOT NULL DEFAULT '{hopital}',
    ADD COLUMN IF NOT EXISTS statut text NOT NULL DEFAULT 'disponible' CHECK (statut IN ('inclus','disponible','a_venir','etude')),
    ADD COLUMN IF NOT EXISTS ordre int NOT NULL DEFAULT 100,
    ADD COLUMN IF NOT EXISTS nom_en text,
    ADD COLUMN IF NOT EXISTS note text`);
  const { MODULES } = require('../types-etablissement');
  // Les modules existants (lits, civières, transferts, OG, notifications, rapports) gardent leur code, leurs licences et leurs
  // dépendances : une dépendance absente du catalogue d'un type est ignorée à la lecture du catalogue (src/sh/app.js).
  const anciens = { civieres: 'urgence' };
  for (const [i, m] of MODULES.entries()) {
    const code = Object.keys(anciens).find((k) => anciens[k] === m.code) || m.code;
    await c.query(`INSERT INTO sh_modules_catalogue (code, nom, description, dependances, categorie, types, statut, ordre, nom_en, note)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      ON CONFLICT (code) DO UPDATE SET categorie = EXCLUDED.categorie, types = EXCLUDED.types, statut = EXCLUDED.statut, ordre = EXCLUDED.ordre,
        nom_en = EXCLUDED.nom_en, note = EXCLUDED.note`,
    [code, m.nom, m.note || m.nom, m.dependances || [], m.categorie, m.types, m.statut, i + 1, m.nom_en, m.note || null]);
  }
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [TYPES_ETABLISSEMENT_VERSION]);
  return true;
}
/* Migration 38 : module hospitalier « Liaison CHSLD », commun à tous les hôpitaux. Ajout d'une seule ligne au catalogue ;
   aucune ligne existante n'est modifiée (exception fermée du contrôle de publication, docs/CHSLD_MIGRATION_CATALOGUE_SH.md). */
const LIAISON_CHSLD_VERSION = 38;
async function migrerLiaisonChsld(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [LIAISON_CHSLD_VERSION])).rowCount) return false;
  const { MODULES } = require('../types-etablissement');
  const i = MODULES.findIndex((m) => m.code === 'liaison_chsld'); const m = MODULES[i];
  await c.query(`INSERT INTO sh_modules_catalogue (code, nom, description, dependances, categorie, types, statut, ordre, nom_en, note)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (code) DO NOTHING`,
  [m.code, m.nom, m.note || m.nom, m.dependances || [], m.categorie, m.types, m.statut, i + 1, m.nom_en, m.note || null]);
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [LIAISON_CHSLD_VERSION]);
  return true;
}
/* Migration 39 : une production par pays (production ou production_xx). Élargit deux contraintes, ne modifie aucune ligne. */
const PRODUCTIONS_VERSION = 39;
async function migrerProductions(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [PRODUCTIONS_VERSION])).rowCount) return false;
  await c.query(`ALTER TABLE hopitaux DROP CONSTRAINT IF EXISTS hopitaux_environnement_check;
    ALTER TABLE hopitaux ADD CONSTRAINT hopitaux_environnement_check CHECK (environnement IN ('demo','demo_abc','recette','pilote') OR environnement ~ '^production(_[a-z]{2})?$');
    ALTER TABLE sh_golive_operations DROP CONSTRAINT IF EXISTS sh_golive_operations_cible_check;
    ALTER TABLE sh_golive_operations ADD CONSTRAINT sh_golive_operations_cible_check CHECK (cible = 'recette' OR cible ~ '^production(_[a-z]{2})?$');`);
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [PRODUCTIONS_VERSION]);
  return true;
}
/* Migration 40 : types d'établissement propres à un pays. Un type local est un nom ; son comportement vient de son modèle,
   un type opérationnel déjà développé et testé (hôpital ou CHSLD). Aucune ligne existante n'est modifiée. */
const TYPES_LOCAUX_VERSION = 40;
async function migrerTypesLocaux(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [TYPES_LOCAUX_VERSION])).rowCount) return false;
  await c.query(`CREATE TABLE IF NOT EXISTS sh_types_locaux(
    id serial PRIMARY KEY,
    pays_code text NOT NULL CHECK (pays_code ~ '^[A-Z]{2}$'),
    code text NOT NULL CHECK (code ~ '^[a-z][a-z0-9_]{1,39}$'),
    nom text NOT NULL CHECK (char_length(nom) BETWEEN 2 AND 80),
    nom_en text CHECK (nom_en IS NULL OR char_length(nom_en) BETWEEN 2 AND 80),
    modele text NOT NULL CHECK (modele IN ('hopital','chsld')),
    actif boolean NOT NULL DEFAULT true,
    cree_le timestamptz NOT NULL DEFAULT now(),
    UNIQUE(pays_code, code))`);
  await c.query('ALTER TABLE hopitaux ADD COLUMN IF NOT EXISTS type_local_id int REFERENCES sh_types_locaux(id)');
  const owner = (await c.query('SELECT current_user owner')).rows[0].owner; const role = `${owner}_scope`;
  if (!/^[a-z][a-z0-9_]{0,50}$/.test(role)) throw new Error('Rôle SH invalide.');
  await c.query(`GRANT SELECT,INSERT,UPDATE ON sh_types_locaux TO "${role}"`);
  await c.query(`GRANT USAGE,SELECT ON SEQUENCE sh_types_locaux_id_seq TO "${role}"`);
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [TYPES_LOCAUX_VERSION]);
  return true;
}
/* Migration 41 : demandes du formulaire du site public. Table neuve ; aucune ligne existante n'est modifiée. */
const DEMANDES_SITE_VERSION = 41;
async function migrerDemandesSite(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [DEMANDES_SITE_VERSION])).rowCount) return false;
  await c.query(`CREATE TABLE IF NOT EXISTS sh_demandes_site(
    id serial PRIMARY KEY,
    depot_id uuid NOT NULL UNIQUE,
    type text NOT NULL CHECK (type IN ('demo','devis','contact')),
    pays text NOT NULL CHECK (pays IN ('canada','europe','afrique','autre')),
    langue text NOT NULL CHECK (langue IN ('fr','en')),
    nom text NOT NULL, fonction text, organisation text NOT NULL, courriel text NOT NULL, telephone text,
    type_organisation text, format text, nb_etablissements text, offre text, sujet text, message text NOT NULL,
    statut text NOT NULL DEFAULT 'nouvelle' CHECK (statut IN ('nouvelle','en_cours','traitee','rejetee')),
    traite_par int REFERENCES sh_utilisateurs(id) ON DELETE SET NULL, traite_le timestamptz, alerte_le timestamptz,
    recu_le timestamptz NOT NULL DEFAULT now())`);
  await c.query('CREATE INDEX IF NOT EXISTS sh_demandes_site_recu ON sh_demandes_site (recu_le)');
  const owner = (await c.query('SELECT current_user owner')).rows[0].owner; const role = `${owner}_scope`;
  if (!/^[a-z][a-z0-9_]{0,50}$/.test(role)) throw new Error('Rôle SH invalide.');
  await c.query(`GRANT SELECT,INSERT,UPDATE,DELETE ON sh_demandes_site TO "${role}"`);
  await c.query(`GRANT USAGE,SELECT ON SEQUENCE sh_demandes_site_id_seq TO "${role}"`);
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [DEMANDES_SITE_VERSION]);
  return true;
}
/* Migration 42 : catégories pour aînés, sur le modèle CHSLD. Modules désactivés par défaut selon la catégorie ; soutien à domicile non inclus (pas de chambres). */
const TYPES_AINES_VERSION = 42;
async function migrerTypesAines(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [TYPES_AINES_VERSION])).rowCount) return false;
  await c.query("ALTER TABLE sh_types_locaux ADD COLUMN IF NOT EXISTS modules_desactives text[] NOT NULL DEFAULT '{}'");
  const seuls = ['reseau_chsld', 'demandes_hebergement'];
  for (const [code, nom, en, off] of [['chsld_prive', 'CHSLD privé', 'Private CHSLD', []], ['maison_aines', 'Maison des aînés', 'Seniors’ home', []], ['rpa', 'Résidence privée pour aînés (RPA)', 'Private seniors’ residence (RPA)', seuls],
    ['ri', 'Ressource intermédiaire (RI)', 'Intermediate resource (RI)', seuls], ['rtf', 'Ressource de type familial (RTF)', 'Family-type resource (RTF)', [...seuls, 'taches']], ['maison_retraite', 'Maison de retraite', 'Retirement home', seuls]]) {
    await c.query(`INSERT INTO sh_types_locaux (pays_code, code, nom, nom_en, modele, modules_desactives) VALUES ('CA', $1, $2, $3, 'chsld', $4) ON CONFLICT (pays_code, code) DO NOTHING`, [code, nom, en, off]);
  }
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [TYPES_AINES_VERSION]);
  return true;
}
/* Migration 45 (12 nov. 2026) : préhospitalier et Liaison Établissements. Recette d'abord.
   - clients de type organisation de secours (CCS, entreprise ambulancière, Urgences-santé, premiers répondants) : un seul modèle ;
   - catégorie « secours » au catalogue : profils CCS et Ambulance, activés un par un ;
   - modules optionnels « Liaison Secours » (hôpital) et « Liaison Établissements » (transport ambulancier, hôpital et CHSLD).
   Contraintes élargies, lignes du catalogue ajoutées ; aucune ligne existante n'est modifiée. */
const LIAISON_SECOURS_VERSION = 45;
async function migrerLiaisonSecours(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [LIAISON_SECOURS_VERSION])).rowCount) return false;
  const TE = require('../types-etablissement');
  const types = Object.keys(TE.TYPES).map((t) => `'${t}'`).join(',');
  await c.query(`ALTER TABLE hopitaux DROP CONSTRAINT IF EXISTS hopitaux_type_etablissement_check;
    ALTER TABLE hopitaux ADD CONSTRAINT hopitaux_type_etablissement_check CHECK (type_etablissement IN (${types}));
    ALTER TABLE sh_modules_catalogue DROP CONSTRAINT IF EXISTS sh_modules_catalogue_categorie_check;
    ALTER TABLE sh_modules_catalogue ADD CONSTRAINT sh_modules_catalogue_categorie_check CHECK (categorie IN ('commun','hopital','chsld','secours','optionnel'));`);
  for (const code of ['liaison_secours', 'transport_ambulancier', 'profil_ccs', 'profil_ambulance']) {
    const i = TE.MODULES.findIndex((m) => m.code === code); const m = TE.MODULES[i];
    await c.query(`INSERT INTO sh_modules_catalogue (code, nom, description, dependances, categorie, types, statut, ordre, nom_en, note)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (code) DO NOTHING`,
    [m.code, m.nom, m.note || m.nom, m.dependances || [], m.categorie, m.types, m.statut, i + 1, m.nom_en, m.note || null]);
  }
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [LIAISON_SECOURS_VERSION]);
  return true;
}
/* Migration 49 (19 nov. 2026, moteur commun lot 0) : modules du chantier ajoutés au catalogue (statut « a_venir », non activables),
   type « transport adapté » accepté, types locaux soins palliatifs, HAD et santé mentale (modèle CHSLD). Lignes ajoutées seulement. */
const MOTEUR_COMMUN_VERSION = 49;
const MODULES_CHANTIER = ['chrono', 'urgences_direct', 'transferts_suivi', 'transport_planifie', 'bourse_places', 'donnees_regionales', 'mode_crise', 'visites_confirmees', 'eviter_transferts'];
async function migrerMoteurCommun(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [MOTEUR_COMMUN_VERSION])).rowCount) return false;
  const TE = require('../types-etablissement');
  const types = Object.keys(TE.TYPES).map((t) => `'${t}'`).join(',');
  await c.query(`ALTER TABLE hopitaux DROP CONSTRAINT IF EXISTS hopitaux_type_etablissement_check;
    ALTER TABLE hopitaux ADD CONSTRAINT hopitaux_type_etablissement_check CHECK (type_etablissement IN (${types}));`);
  for (const code of MODULES_CHANTIER) {
    const i = TE.MODULES.findIndex((m) => m.code === code); const m = TE.MODULES[i];
    await c.query(`INSERT INTO sh_modules_catalogue (code, nom, description, dependances, categorie, types, statut, ordre, nom_en, note)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (code) DO NOTHING`,
    [m.code, m.nom, m.note || m.nom, m.dependances || [], m.categorie, m.types, m.statut, i + 1, m.nom_en, m.note || null]);
  }
  const seuls = ['reseau_chsld', 'demandes_hebergement'];
  for (const [code, nom, en, off] of [['soins_palliatifs', 'Maison de soins palliatifs', 'Palliative care home', ['reseau_chsld']],
    ['hospitalisation_domicile', 'Hospitalisation à domicile (HAD)', 'Hospital at home', [...seuls, 'taches']], ['sante_mentale', 'Ressource en santé mentale', 'Mental health resource', seuls]]) {
    await c.query(`INSERT INTO sh_types_locaux (pays_code, code, nom, nom_en, modele, modules_desactives) VALUES ('CA', $1, $2, $3, 'chsld', $4) ON CONFLICT (pays_code, code) DO NOTHING`, [code, nom, en, off]);
  }
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [MOTEUR_COMMUN_VERSION]);
  return true;
}
/* Migration 50 (19 nov. 2026) : module Chrono livré, sa carte passe de « Bientôt » à « Disponible ». Une seule valeur modifiée. */
const CHRONO_VERSION = 50;
async function migrerChrono(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [CHRONO_VERSION])).rowCount) return false;
  await c.query("UPDATE sh_modules_catalogue SET statut = 'disponible' WHERE code = 'chrono' AND statut = 'a_venir'");
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [CHRONO_VERSION]);
  return true;
}
/* Migration 51 (20 nov. 2026) : module Urgences en direct livré, sa carte passe à « Disponible ». Page publique : démonstration seulement. */
const URGENCES_DIRECT_VERSION = 51;
async function migrerUrgencesDirect(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [URGENCES_DIRECT_VERSION])).rowCount) return false;
  await c.query("UPDATE sh_modules_catalogue SET statut = 'disponible' WHERE code = 'urgences_direct' AND statut = 'a_venir'");
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [URGENCES_DIRECT_VERSION]);
  return true;
}
/* Migration 52 (20 nov. 2026) : module Transferts (centrale, rapatriements) livré, sa carte passe à « Disponible ». */
const TRANSFERTS_VERSION = 52;
async function migrerTransferts(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [TRANSFERTS_VERSION])).rowCount) return false;
  await c.query("UPDATE sh_modules_catalogue SET statut = 'disponible' WHERE code = 'transferts_suivi' AND statut = 'a_venir'");
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [TRANSFERTS_VERSION]);
  return true;
}
/* Migration 53 (20 nov. 2026) : module Transport non urgent livré, sa carte passe à « Disponible ». */
const TRANSPORT_PLANIFIE_VERSION = 53;
async function migrerTransportPlanifie(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [TRANSPORT_PLANIFIE_VERSION])).rowCount) return false;
  await c.query("UPDATE sh_modules_catalogue SET statut = 'disponible' WHERE code = 'transport_planifie' AND statut = 'a_venir'");
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [TRANSPORT_PLANIFIE_VERSION]);
  return true;
}
/* Migration 54 (20 nov. 2026) : module Bourse des places livré, sa carte passe à « Disponible ». */
const BOURSE_VERSION = 54;
async function migrerBourse(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [BOURSE_VERSION])).rowCount) return false;
  await c.query("UPDATE sh_modules_catalogue SET statut = 'disponible' WHERE code = 'bourse_places' AND statut = 'a_venir'");
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [BOURSE_VERSION]);
  return true;
}
/* Migration 55 (20 nov. 2026) : module Données (listes d'attente) livré, sa carte passe à « Disponible ». */
const DONNEES_VERSION = 55;
async function migrerDonnees(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [DONNEES_VERSION])).rowCount) return false;
  await c.query("UPDATE sh_modules_catalogue SET statut = 'disponible' WHERE code = 'donnees_regionales' AND statut = 'a_venir'");
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [DONNEES_VERSION]);
  return true;
}
/* Migration 56 (20 nov. 2026) : module Mode crise livré, sa carte passe à « Disponible ». */
const CRISE_VERSION = 56;
async function migrerCrise(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [CRISE_VERSION])).rowCount) return false;
  await c.query("UPDATE sh_modules_catalogue SET statut = 'disponible' WHERE code = 'mode_crise' AND statut = 'a_venir'");
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [CRISE_VERSION]);
  return true;
}
/* Migration 57 (20 nov. 2026) : garantie de continuité — exports complets d'un client : archive chiffrée au repos (stockage des documents),
   lien à usage unique d'une heure (empreinte du jeton seulement), journal (qui, quand, taille, empreinte SHA-256). Table neuve. */
const EXPORTS_VERSION = 57;
async function migrerExports(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [EXPORTS_VERSION])).rowCount) return false;
  await c.query(`CREATE TABLE IF NOT EXISTS sh_exports_clients(
    id serial PRIMARY KEY, hopital_id int NOT NULL REFERENCES hopitaux(id), jeton_empreinte text NOT NULL UNIQUE, nom_fichier text NOT NULL,
    stockage_ref text NOT NULL, taille int NOT NULL, sha256 text NOT NULL, tables int NOT NULL, lignes int NOT NULL,
    expire_le timestamptz NOT NULL, telecharge_le timestamptz, cree_par int REFERENCES sh_utilisateurs(id) ON DELETE SET NULL, cree_le timestamptz NOT NULL DEFAULT now())`);
  const owner = (await c.query('SELECT current_user owner')).rows[0].owner; const role = `${owner}_scope`;
  if (/^[a-z][a-z0-9_]{0,50}$/.test(role) && (await c.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role])).rowCount) {
    await c.query(`GRANT SELECT,INSERT,UPDATE ON sh_exports_clients TO "${role}"`);
    await c.query(`GRANT USAGE,SELECT ON SEQUENCE sh_exports_clients_id_seq TO "${role}"`);
  }
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [EXPORTS_VERSION]);
  return true;
}
/* Migration 58 (21 nov. 2026) : derniers modules du cahier — Visites confirmées et Éviter les transferts inutiles « Disponible » ;
   type de client « prestataire de soins à domicile » et profil « Visites » (intervenants). Contrainte élargie, lignes ajoutées. */
const DERNIERS_MODULES_VERSION = 58;
async function migrerDerniersModules(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [DERNIERS_MODULES_VERSION])).rowCount) return false;
  const TE = require('../types-etablissement');
  const types = Object.keys(TE.TYPES).map((t) => `'${t}'`).join(',');
  await c.query(`ALTER TABLE hopitaux DROP CONSTRAINT IF EXISTS hopitaux_type_etablissement_check;
    ALTER TABLE hopitaux ADD CONSTRAINT hopitaux_type_etablissement_check CHECK (type_etablissement IN (${types}));`);
  await c.query("UPDATE sh_modules_catalogue SET statut = 'disponible' WHERE code IN ('visites_confirmees', 'eviter_transferts') AND statut = 'a_venir'");
  const i = TE.MODULES.findIndex((m) => m.code === 'profil_visites'); const m = TE.MODULES[i];
  await c.query(`INSERT INTO sh_modules_catalogue (code, nom, description, dependances, categorie, types, statut, ordre, nom_en, note)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (code) DO NOTHING`, [m.code, m.nom, m.nom, [], m.categorie, m.types, m.statut, i + 1, m.nom_en, null]);
  // Les types de secours ajoutés depuis la migration 45 voient aussi les profils existants
  await c.query("UPDATE sh_modules_catalogue SET types = ARRAY(SELECT DISTINCT unnest(types || $1::text[])) WHERE code IN ('profil_ccs', 'profil_ambulance', 'chrono', 'urgences_direct', 'transferts_suivi', 'transport_planifie') AND NOT types @> $1", [TE.TYPES_SECOURS]);
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [DERNIERS_MODULES_VERSION]);
  return true;
}
/* Migration 59 (22 nov. 2026) : correctif de la 58, qui avait REMPLACÉ les types de six modules au lieu de les compléter
   (Chrono, Urgences en direct, Transferts, Transport n'étaient plus proposés aux hôpitaux ni aux CHSLD dans SH).
   Les types reprennent ceux du code (src/types-etablissement.js), réunis avec ceux déjà en base ; rien d'autre ne change. */
const TYPES_MODULES_VERSION = 59;
async function migrerTypesModules(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [TYPES_MODULES_VERSION])).rowCount) return false;
  const TE = require('../types-etablissement');
  for (const code of ['profil_ccs', 'profil_ambulance', 'chrono', 'urgences_direct', 'transferts_suivi', 'transport_planifie']) {
    const m = TE.MODULES.find((x) => x.code === code); if (!m) continue;
    await c.query('UPDATE sh_modules_catalogue SET types = ARRAY(SELECT DISTINCT unnest(types || $2::text[]) ORDER BY 1) WHERE code = $1', [code, m.types]);
  }
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [TYPES_MODULES_VERSION]);
  return true;
}
/* Migration 60 (22 nov. 2026) : module 🎓 Formation au catalogue SH (optionnel, tous les types d'organisation), carte « Disponible ». */
const FORMATION_VERSION = 60;
async function migrerFormation(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [FORMATION_VERSION])).rowCount) return false;
  const TE = require('../types-etablissement');
  const i = TE.MODULES.findIndex((m) => m.code === 'formation'); const m = TE.MODULES[i];
  await c.query(`INSERT INTO sh_modules_catalogue (code, nom, description, dependances, categorie, types, statut, ordre, nom_en, note)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (code) DO UPDATE SET types = EXCLUDED.types, statut = EXCLUDED.statut`,
  [m.code, m.nom, m.note, [], m.categorie, m.types, m.statut, i + 1, m.nom_en, null]);
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [FORMATION_VERSION]);
  return true;
}
/* Migration 61 (22 nov. 2026) : module 🩺 DSN au catalogue SH (optionnel, hôpitaux et hébergement ; démo et recette seulement côté environnement). */
const DSN_VERSION = 61;
async function migrerDsn(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [DSN_VERSION])).rowCount) return false;
  const TE = require('../types-etablissement');
  const i = TE.MODULES.findIndex((m) => m.code === 'dsn'); const m = TE.MODULES[i];
  await c.query(`INSERT INTO sh_modules_catalogue (code, nom, description, dependances, categorie, types, statut, ordre, nom_en, note)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (code) DO UPDATE SET types = EXCLUDED.types, statut = EXCLUDED.statut`,
  [m.code, m.nom, m.note, [], m.categorie, m.types, m.statut, i + 1, m.nom_en, null]);
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [DSN_VERSION]);
  return true;
}
/* Migration 62 (4 déc. 2026, cahier ultime continuité + addendum Arrimo Network) : six modules ajoutés au catalogue SH pour être
   activés ou coupés établissement par établissement. Lignes ajoutées seulement (ON CONFLICT DO NOTHING) : aucune ligne existante modifiée. */
const CONTINUITE_VERSION = 62;
const MODULES_CONTINUITE = ['parcours_hospitaliers', 'interventions', 'coordination_externe', 'incidents', 'passerelle', 'reseau_coordination'];
async function migrerContinuite(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [CONTINUITE_VERSION])).rowCount) return false;
  const TE = require('../types-etablissement');
  for (const code of MODULES_CONTINUITE) {
    const i = TE.MODULES.findIndex((m) => m.code === code); const m = TE.MODULES[i];
    await c.query(`INSERT INTO sh_modules_catalogue (code, nom, description, dependances, categorie, types, statut, ordre, nom_en, note)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (code) DO NOTHING`,
    [m.code, m.nom, m.note || m.nom, m.dependances || [], m.categorie, m.types, m.statut, i + 1, m.nom_en, m.note || null]);
  }
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [CONTINUITE_VERSION]);
  return true;
}
/* Migration 63 (5 déc. 2026, trajectoires interétablissements) : type de client « mécanisme d'accès à l'hébergement » (contrainte élargie),
   module Trajectoires et profil MAH ajoutés au catalogue. Lignes ajoutées seulement (ON CONFLICT DO NOTHING). */
const TRAJECTOIRES_VERSION = 63;
const MODULES_TRAJECTOIRES = ['trajectoires', 'profil_mah'];
async function migrerTrajectoires(c) {
  if ((await c.query('SELECT 1 FROM sh_migrations WHERE version=$1', [TRAJECTOIRES_VERSION])).rowCount) return false;
  const TE = require('../types-etablissement');
  const types = Object.keys(TE.TYPES).map((t) => `'${t}'`).join(',');
  await c.query(`ALTER TABLE hopitaux DROP CONSTRAINT IF EXISTS hopitaux_type_etablissement_check;
    ALTER TABLE hopitaux ADD CONSTRAINT hopitaux_type_etablissement_check CHECK (type_etablissement IN (${types}));`);
  for (const code of MODULES_TRAJECTOIRES) {
    const i = TE.MODULES.findIndex((m) => m.code === code); const m = TE.MODULES[i];
    await c.query(`INSERT INTO sh_modules_catalogue (code, nom, description, dependances, categorie, types, statut, ordre, nom_en, note)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (code) DO NOTHING`,
    [m.code, m.nom, m.note || m.nom, m.dependances || [], m.categorie, m.types, m.statut, i + 1, m.nom_en, m.note || null]);
  }
  await c.query('INSERT INTO sh_migrations(version) VALUES($1)', [TRAJECTOIRES_VERSION]);
  return true;
}
/* (27 nov. 2026) Chrono universel et DSN hôpitaux seulement : aucune migration du catalogue (la publication refuse toute réécriture
   de lignes existantes) ; SH applique les types du code pour ces deux modules (src/sh/app.js, REGLES_CODE). */
const VERSION_SH = TYPES_AINES_VERSION;
module.exports = { TRAJECTOIRES_VERSION, MODULES_TRAJECTOIRES, migrerTrajectoires, CONTINUITE_VERSION, MODULES_CONTINUITE, migrerContinuite, DSN_VERSION, migrerDsn, FORMATION_VERSION, migrerFormation, TYPES_MODULES_VERSION, migrerTypesModules, DERNIERS_MODULES_VERSION, migrerDerniersModules, EXPORTS_VERSION, migrerExports, CRISE_VERSION, migrerCrise, DONNEES_VERSION, migrerDonnees, BOURSE_VERSION, migrerBourse, TRANSPORT_PLANIFIE_VERSION, migrerTransportPlanifie, TRANSFERTS_VERSION, migrerTransferts, URGENCES_DIRECT_VERSION, migrerUrgencesDirect, CHRONO_VERSION, migrerChrono, MOTEUR_COMMUN_VERSION, MODULES_CHANTIER, migrerMoteurCommun, LIAISON_SECOURS_VERSION, migrerLiaisonSecours, TYPES_ETABLISSEMENT_VERSION, LIAISON_CHSLD_VERSION, PRODUCTIONS_VERSION, TYPES_LOCAUX_VERSION, DEMANDES_SITE_VERSION, VERSION_SH, migrerTypesEtablissement, migrerLiaisonChsld, migrerProductions, migrerTypesLocaux, migrerDemandesSite, migrerTypesAines };
