-- Arrimo : schéma PostgreSQL
-- Hiérarchie : établissement > unité > chambre > lit. Aucune donnée médicale : référence patient seulement.

CREATE TABLE IF NOT EXISTS config_pays (
  id                   serial PRIMARY KEY,
  code                 text NOT NULL UNIQUE,
  nom                  text NOT NULL,
  rayon_km             int  NOT NULL DEFAULT 250 CHECK (rayon_km > 0),
  horizon_h            int  NOT NULL DEFAULT 4   CHECK (horizon_h > 0),
  nettoyage_cible_min  int  NOT NULL DEFAULT 45  CHECK (nettoyage_cible_min > 0),
  reservation_max_min  int  NOT NULL DEFAULT 120 CHECK (reservation_max_min > 0),
  marge_conge_min      int  NOT NULL DEFAULT 60  CHECK (marge_conge_min > 0),
  hors_service_max_h   int  NOT NULL DEFAULT 24  CHECK (hors_service_max_h > 0),
  confirmation_lit_validite_min int NOT NULL DEFAULT 60 CHECK (confirmation_lit_validite_min BETWEEN 5 AND 1440),
  reference_regex      text NOT NULL DEFAULT '^P-[0-9]{5}$',
  reference_exemple    text NOT NULL DEFAULT 'P-00000',
  transport_libelle    text NOT NULL DEFAULT 'Ambulance (M2)',
  fuseau               text NOT NULL DEFAULT 'America/Toronto'
);

CREATE TABLE IF NOT EXISTS types_unite (
  id         serial PRIMARY KEY,
  config_id  int  NOT NULL REFERENCES config_pays(id) ON DELETE CASCADE,
  code       text NOT NULL,
  nom        text NOT NULL,
  ordre      int  NOT NULL DEFAULT 10,
  UNIQUE (config_id, code)
);

CREATE TABLE IF NOT EXISTS etablissements (
  id            serial PRIMARY KEY,
  code          text NOT NULL UNIQUE,
  nom           text NOT NULL,
  ville         text,
  latitude      double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude     double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  config_id     int  NOT NULL REFERENCES config_pays(id),
  partage       text NOT NULL DEFAULT 'agrege' CHECK (partage IN ('complet', 'agrege', 'aucun')),
  module_actif  boolean NOT NULL DEFAULT false,   -- activation gérée depuis SH
  actif         boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS utilisateurs (
  id                 serial PRIMARY KEY,
  email              text NOT NULL UNIQUE,
  nom                text NOT NULL,
  mot_de_passe_hash  text NOT NULL,
  role               text NOT NULL DEFAULT 'coordonnateur' CHECK (role IN ('coordonnateur', 'gestionnaire')),
  actif              boolean NOT NULL DEFAULT true
);
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS invitation_en_attente boolean NOT NULL DEFAULT false;
-- Apparence choisie par l'utilisateur (clair, sombre, automatique selon le système, soleil selon l'établissement)
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS apparence text NOT NULL DEFAULT 'automatique'
  CHECK (apparence IN ('clair', 'sombre', 'automatique', 'soleil'));
-- Langue de l'interface choisie par l'utilisateur (retrouvée à la reconnexion, sur tout appareil) ; NULL = pas encore choisie
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS langue_interface text CHECK (langue_interface IN ('fr', 'en'));
-- Préférences vocales personnelles d'OG : autorisation, langue de conversation (auto = langue de l'interface), lecture automatique
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS preferences_og jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS utilisateur_etablissements (
  utilisateur_id    int NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  etablissement_id  int NOT NULL REFERENCES etablissements(id) ON DELETE CASCADE,
  PRIMARY KEY (utilisateur_id, etablissement_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  token           text PRIMARY KEY,
  utilisateur_id  int NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  expire_le       timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS unites (
  id                serial PRIMARY KEY,
  etablissement_id  int  NOT NULL REFERENCES etablissements(id),
  type_id           int  NOT NULL REFERENCES types_unite(id),
  service_id        int,
  nom               text NOT NULL
);

CREATE TABLE IF NOT EXISTS departements (
  id serial PRIMARY KEY,
  etablissement_id int NOT NULL REFERENCES etablissements(id),
  code text NOT NULL,
  nom text NOT NULL,
  actif boolean NOT NULL DEFAULT true,
  attributs jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(attributs) = 'object'),
  cree_le timestamptz NOT NULL DEFAULT now(),
  modifie_le timestamptz NOT NULL DEFAULT now(),
  UNIQUE(etablissement_id, code)
);
ALTER TABLE unites ADD COLUMN IF NOT EXISTS departement_id int REFERENCES departements(id);
ALTER TABLE unites ADD COLUMN IF NOT EXISTS actif boolean NOT NULL DEFAULT true;
ALTER TABLE unites ADD COLUMN IF NOT EXISTS attributs jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Services hospitaliers distincts des types techniques d'unité.
CREATE TABLE IF NOT EXISTS services (
  id serial PRIMARY KEY,
  etablissement_id int NOT NULL REFERENCES etablissements(id),
  code text NOT NULL,
  nom text NOT NULL,
  departement_id int REFERENCES departements(id),
  actif boolean NOT NULL DEFAULT true,
  attributs jsonb NOT NULL DEFAULT '{}'::jsonb,
  cree_le timestamptz NOT NULL DEFAULT now(),
  UNIQUE(etablissement_id, code)
);
ALTER TABLE unites ADD COLUMN IF NOT EXISTS service_id int;
DO $$ BEGIN
  ALTER TABLE unites ADD CONSTRAINT unites_service_fk FOREIGN KEY(service_id) REFERENCES services(id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS chambres (
  id        serial PRIMARY KEY,
  unite_id  int  NOT NULL REFERENCES unites(id),
  numero    text NOT NULL,
  etage_id int,
  type_chambre text,
  capacite_declaree int CHECK (capacite_declaree IS NULL OR capacite_declaree > 0),
  accessible boolean NOT NULL DEFAULT false,
  attributs jsonb NOT NULL DEFAULT '{}'::jsonb,
  restrictions jsonb NOT NULL DEFAULT '{}'::jsonb,
  statut_operationnel text NOT NULL DEFAULT 'actif' CHECK (statut_operationnel IN ('actif', 'maintenance', 'ferme')),
  actif boolean NOT NULL DEFAULT true,
  UNIQUE (unite_id, numero)
);

CREATE TABLE IF NOT EXISTS etages (
  id serial PRIMARY KEY,
  unite_id int NOT NULL REFERENCES unites(id),
  code text NOT NULL,
  nom text NOT NULL,
  aile text,
  actif boolean NOT NULL DEFAULT true,
  attributs jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(attributs) = 'object'),
  cree_le timestamptz NOT NULL DEFAULT now(),
  modifie_le timestamptz NOT NULL DEFAULT now(),
  UNIQUE(unite_id, code)
);
ALTER TABLE chambres ADD COLUMN IF NOT EXISTS etage_id int REFERENCES etages(id);

CREATE TABLE IF NOT EXISTS transferts (
  id               serial PRIMARY KEY,
  numero           text NOT NULL UNIQUE,
  patient_ref      text NOT NULL,
  origine_id       int  NOT NULL REFERENCES etablissements(id),
  destination_id   int  NOT NULL REFERENCES etablissements(id),
  type_id          int  NOT NULL REFERENCES types_unite(id),
  lit_id           int,
  urgent           boolean NOT NULL DEFAULT false,
  statut           text NOT NULL DEFAULT 'demande'
                   CHECK (statut IN ('demande', 'validee', 'transport', 'en_route', 'recu', 'refuse')),
  distance_km      int,
  transport_info   text,
  motif_refus      text,
  demande_par      int REFERENCES utilisateurs(id),
  date_demande     timestamptz NOT NULL DEFAULT now(),
  date_validation  timestamptz,
  date_depart      timestamptz,
  date_reception   timestamptz,
  CHECK (origine_id <> destination_id)
);
CREATE SEQUENCE IF NOT EXISTS transfert_seq;

CREATE TABLE IF NOT EXISTS lits (
  id                serial PRIMARY KEY,
  chambre_id        int  NOT NULL REFERENCES chambres(id),
  unite_id          int  NOT NULL REFERENCES unites(id),
  type_id           int  NOT NULL REFERENCES types_unite(id),
  etablissement_id  int  NOT NULL REFERENCES etablissements(id),
  code              text NOT NULL,
  categorie         text,
  attributs         jsonb NOT NULL DEFAULT '{}'::jsonb,
  actif             boolean NOT NULL DEFAULT true,
  etat              text NOT NULL DEFAULT 'libre'
                    CHECK (etat IN ('libre', 'reserve', 'occupe', 'nettoyage', 'indispo')),
  patient_ref       text,
  version           int  NOT NULL DEFAULT 1,
  etat_depuis       timestamptz NOT NULL DEFAULT now(),
  disponibilite_confirmee_le timestamptz,
  disponibilite_confirmee_par int REFERENCES utilisateurs(id),
  sortie_prevue     timestamptz,
  transfert_id      int REFERENCES transferts(id),
  blocage_niveau    text CHECK (blocage_niveau IN ('eleve', 'modere', 'faible')),
  blocage_motif     text,
  UNIQUE (chambre_id, code),
  -- un patient seulement sur un lit réservé ou occupé
  CHECK ((etat IN ('reserve', 'occupe')) = (patient_ref IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS lits_etab_etat ON lits (etablissement_id, etat);
CREATE INDEX IF NOT EXISTS lits_type_etat ON lits (type_id, etat);

DO $$ BEGIN
  ALTER TABLE transferts ADD CONSTRAINT transferts_lit_fk FOREIGN KEY (lit_id) REFERENCES lits(id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Journal : qui a changé quoi, quand. Les refus aussi.
CREATE TABLE IF NOT EXISTS journal (
  id                bigserial PRIMARY KEY,
  date              timestamptz NOT NULL DEFAULT now(),
  lit_id            int  REFERENCES lits(id),
  etablissement_id  int  NOT NULL REFERENCES etablissements(id),
  utilisateur_id    int  REFERENCES utilisateurs(id),
  action            text NOT NULL,
  ancien_etat       text,
  nouvel_etat       text,
  detail            text,
  refuse            boolean NOT NULL DEFAULT false,
  transfert_id      int REFERENCES transferts(id)
);
CREATE INDEX IF NOT EXISTS journal_etab_date ON journal (etablissement_id, date DESC);
CREATE INDEX IF NOT EXISTS journal_transfert ON journal (transfert_id);

-- Le journal est immuable, même pour un accès direct à la base
CREATE OR REPLACE FUNCTION journal_immuable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Le journal ne peut pas être modifié ni supprimé';
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS journal_pas_de_modif ON journal;
CREATE TRIGGER journal_pas_de_modif BEFORE UPDATE OR DELETE ON journal
  FOR EACH ROW EXECUTE FUNCTION journal_immuable();
DROP TRIGGER IF EXISTS journal_pas_de_vidage ON journal;
CREATE TRIGGER journal_pas_de_vidage BEFORE TRUNCATE ON journal
  FOR EACH STATEMENT EXECUTE FUNCTION journal_immuable();

CREATE TABLE IF NOT EXISTS notifications (
  id                bigserial PRIMARY KEY,
  etablissement_id  int  NOT NULL REFERENCES etablissements(id),
  transfert_id      int  REFERENCES transferts(id),
  message           text NOT NULL,
  lu                boolean NOT NULL DEFAULT false,
  date              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notif_etab ON notifications (etablissement_id, lu, date DESC);

-- ======================================================================
-- Version 2 : problèmes réels du terrain
-- ======================================================================

-- Rôle entretien (écran Nettoyage seulement) et rôle connecteur (systèmes externes)
ALTER TABLE utilisateurs DROP CONSTRAINT IF EXISTS utilisateurs_role_check;
ALTER TABLE utilisateurs ADD CONSTRAINT utilisateurs_role_check
  CHECK (role IN ('coordonnateur', 'gestionnaire', 'entretien', 'admin_etab', 'equipe_soins', 'paramedic', 'superviseur_secours', 'repartiteur', 'direction_regionale', 'intervenant'));  -- liste complète : le schéma reste rejouable sur des comptes existants

-- Seuils d'alerte et protocoles, par pays
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS seuil_jaune int NOT NULL DEFAULT 85;
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS seuil_orange int NOT NULL DEFAULT 95;
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS seuil_rouge int NOT NULL DEFAULT 100;
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS attente_admission_max_min int NOT NULL DEFAULT 240;
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS cible_nsa_pct int NOT NULL DEFAULT 8;
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS protocoles jsonb NOT NULL DEFAULT '{
  "vert": "Fonctionnement normal.",
  "jaune": "Revoir les congés prévus aujourd’hui et accélérer les nettoyages.",
  "orange": "Réunion de gestion des lits immédiate, confirmer les congés avant midi, préparer des transferts sortants.",
  "rouge": "Plan de débordement : ouvrir les lits de surcapacité, transferts sortants prioritaires, aviser la coordination régionale."
}';

-- Caractéristiques des lits (pour respecter les besoins du patient)
ALTER TABLE lits ADD COLUMN IF NOT EXISTS isolement boolean NOT NULL DEFAULT false;
ALTER TABLE lits ADD COLUMN IF NOT EXISTS pression_negative boolean NOT NULL DEFAULT false;
ALTER TABLE lits ADD COLUMN IF NOT EXISTS ventilation boolean NOT NULL DEFAULT false;
ALTER TABLE lits ADD COLUMN IF NOT EXISTS telemetrie boolean NOT NULL DEFAULT false;
-- Motif d'indisponibilité : voir la capacité perdue faute de personnel
ALTER TABLE lits ADD COLUMN IF NOT EXISTS motif_indispo text
  CHECK (motif_indispo IN ('personnel', 'equipement', 'travaux', 'infection', 'autre'));
-- NSA : patient qui n'a plus besoin de soins aigus et attend une autre ressource
ALTER TABLE lits ADD COLUMN IF NOT EXISTS nsa_depuis timestamptz;
ALTER TABLE lits ADD COLUMN IF NOT EXISTS nsa_orientation text
  CHECK (nsa_orientation IN ('chsld', 'ri', 'readaptation', 'domicile', 'palliatif', 'autre'));
-- Congé : prévu, confirmé, en attente de transport
ALTER TABLE lits ADD COLUMN IF NOT EXISTS conge_statut text CHECK (conge_statut IN ('prevu', 'confirme', 'attente_transport'));
-- Nettoyage : début réel
ALTER TABLE lits ADD COLUMN IF NOT EXISTS nettoyage_debut timestamptz;
ALTER TABLE lits DROP CONSTRAINT IF EXISTS lits_nsa_coherent;
ALTER TABLE lits ADD CONSTRAINT lits_nsa_coherent CHECK (nsa_depuis IS NULL OR etat = 'occupe');

-- File d'admission : patients (souvent à l'urgence) qui attendent un lit dans l'établissement
CREATE TABLE IF NOT EXISTS demandes_admission (
  id                serial PRIMARY KEY,
  etablissement_id  int  NOT NULL REFERENCES etablissements(id),
  provenance        text NOT NULL DEFAULT 'urgence' CHECK (provenance IN ('urgence', 'bloc', 'externe', 'autre')),
  type_id           int  NOT NULL REFERENCES types_unite(id),
  patient_ref       text NOT NULL,
  priorite          text NOT NULL DEFAULT 'p2' CHECK (priorite IN ('p1', 'p2', 'p3')),
  besoin_isolement  boolean NOT NULL DEFAULT false,
  besoin_pression_negative boolean NOT NULL DEFAULT false,
  besoin_ventilation boolean NOT NULL DEFAULT false,
  besoin_telemetrie boolean NOT NULL DEFAULT false,
  statut            text NOT NULL DEFAULT 'attente' CHECK (statut IN ('attente', 'assignee', 'admise', 'annulee', 'transferee')),
  lit_id            int REFERENCES lits(id),
  transfert_id      int REFERENCES transferts(id),
  cree_par          int REFERENCES utilisateurs(id),
  cree_le           timestamptz NOT NULL DEFAULT now(),
  assignee_le       timestamptz,
  terminee_le       timestamptz
);
CREATE INDEX IF NOT EXISTS adm_etab_statut ON demandes_admission (etablissement_id, statut);

-- Besoins du patient et motif de refus classé pour les transferts
ALTER TABLE transferts ADD COLUMN IF NOT EXISTS besoins jsonb NOT NULL DEFAULT '{}';
ALTER TABLE transferts ADD COLUMN IF NOT EXISTS motif_refus_code text
  CHECK (motif_refus_code IN ('pas_de_lit', 'pas_de_personnel', 'plateau_technique', 'autre'));
ALTER TABLE transferts ADD COLUMN IF NOT EXISTS demande_admission_id int REFERENCES demandes_admission(id);

-- Connecteurs : systèmes externes autorisés (hôpital, DSN, coordination régionale) et messages reçus
CREATE TABLE IF NOT EXISTS connecteurs (
  id                serial PRIMARY KEY,
  nom               text NOT NULL,
  cle_hash          text NOT NULL UNIQUE,
  etablissement_id  int REFERENCES etablissements(id),   -- NULL = connecteur réseau (lecture seulement)
  actif             boolean NOT NULL DEFAULT true,
  cree_le           timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS messages_connecteur (
  id             bigserial PRIMARY KEY,
  connecteur_id  int NOT NULL REFERENCES connecteurs(id),
  identifiant    text NOT NULL,          -- identifiant du message chez l'émetteur (idempotence)
  evenement      text NOT NULL,
  statut         text NOT NULL CHECK (statut IN ('applique', 'ignore', 'rejete')),
  detail         text,
  recu_le        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (connecteur_id, identifiant)
);

-- Version 3 : proximité d'abord (paramètres par pays)
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS facteur_route numeric NOT NULL DEFAULT 1.3;      -- route ≈ vol d'oiseau × facteur
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS vitesse_kmh int NOT NULL DEFAULT 70;             -- vitesse moyenne d'une ambulance
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS penalite_orange_km int NOT NULL DEFAULT 25;      -- un hôpital en tension recule
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS penalite_rouge_km int NOT NULL DEFAULT 80;       -- un hôpital débordé recule beaucoup

-- Version 4 : comptes, double authentification, administration
ALTER TABLE utilisateurs DROP CONSTRAINT IF EXISTS utilisateurs_role_check;
ALTER TABLE utilisateurs ADD CONSTRAINT utilisateurs_role_check
  CHECK (role IN ('coordonnateur', 'gestionnaire', 'entretien', 'admin_etab', 'equipe_soins', 'paramedic', 'superviseur_secours', 'repartiteur', 'direction_regionale', 'intervenant'));  -- liste complète : le schéma reste rejouable sur des comptes existants
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS totp_secret text;
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS totp_actif boolean NOT NULL DEFAULT false;
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS totp_dernier_pas bigint NOT NULL DEFAULT 0;
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS mdp_temporaire boolean NOT NULL DEFAULT false;
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS cree_le timestamptz NOT NULL DEFAULT now();
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS derniere_connexion timestamptz;

-- Étape intermédiaire de connexion : mot de passe validé, code de double authentification attendu
CREATE TABLE IF NOT EXISTS connexions_2fa (
  jeton           text PRIMARY KEY,
  utilisateur_id  int NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  essais          int NOT NULL DEFAULT 0,
  expire_le       timestamptz NOT NULL
);

-- Journal des actions d'administration, immuable comme le journal des lits
CREATE TABLE IF NOT EXISTS journal_admin (
  id              bigserial PRIMARY KEY,
  date            timestamptz NOT NULL DEFAULT now(),
  utilisateur_id  int REFERENCES utilisateurs(id),
  etablissement_id int REFERENCES etablissements(id),
  action          text NOT NULL,
  cible           text,
  detail          text
);
DROP TRIGGER IF EXISTS journal_admin_pas_de_modif ON journal_admin;
CREATE TRIGGER journal_admin_pas_de_modif BEFORE UPDATE OR DELETE ON journal_admin
  FOR EACH ROW EXECUTE FUNCTION journal_immuable();

-- Version 5 : interface en français et en anglais
-- Nom anglais des types d'unité (repli sur le nom français)
ALTER TABLE types_unite ADD COLUMN IF NOT EXISTS nom_en text;
UPDATE types_unite SET nom_en = v.nom_en
  FROM (VALUES ('SI', 'Intensive care'), ('MED', 'Medicine'), ('CHIR', 'Surgery'), ('MAT', 'Maternity')) AS v(code, nom_en)
 WHERE types_unite.code = v.code AND types_unite.nom_en IS NULL;
-- Protocoles par niveau d'alerte, en anglais
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS protocoles_en jsonb NOT NULL DEFAULT '{
  "vert": "Normal operations.",
  "jaune": "Review today’s planned discharges and speed up cleaning.",
  "orange": "Immediate bed management meeting, confirm discharges before noon, prepare outgoing transfers.",
  "rouge": "Overcapacity plan: open surge beds, prioritize outgoing transfers, notify regional coordination."
}';
-- Notifications et blocages : code et variables, pour les afficher dans la langue de l'utilisateur
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS vars jsonb;
ALTER TABLE lits ADD COLUMN IF NOT EXISTS blocage_code text;
ALTER TABLE lits ADD COLUMN IF NOT EXISTS blocage_vars jsonb;

-- Démonstration : heure de référence de la situation de départ (recalage des horloges)
CREATE TABLE IF NOT EXISTS demo_etat (
  id         int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  reference  timestamptz NOT NULL DEFAULT now()
);

-- Pagination et temps de réponse : index (date DESC, id DESC) pour les journaux et les transferts
CREATE INDEX IF NOT EXISTS journal_etab_date_id ON journal (etablissement_id, date DESC, id DESC);
DROP INDEX IF EXISTS journal_etab_date;
CREATE INDEX IF NOT EXISTS journal_admin_date_id ON journal_admin (date DESC, id DESC);
CREATE INDEX IF NOT EXISTS transferts_origine ON transferts (origine_id, date_demande DESC);
CREATE INDEX IF NOT EXISTS transferts_destination ON transferts (destination_id, date_demande DESC);
CREATE INDEX IF NOT EXISTS journal_utilisateur_date ON journal (utilisateur_id, date DESC) WHERE utilisateur_id IS NOT NULL;

-- Mot de passe oublié : jeton à usage unique, valable 30 minutes (seule son empreinte est gardée)
CREATE TABLE IF NOT EXISTS jetons_mdp (
  jeton_hash      text PRIMARY KEY,
  utilisateur_id  int NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  type            text NOT NULL DEFAULT 'reinitialisation' CHECK (type IN ('reinitialisation', 'invitation')),
  cree_le         timestamptz NOT NULL DEFAULT now(),
  expire_le       timestamptz NOT NULL,
  utilise_le      timestamptz
);
ALTER TABLE jetons_mdp ADD COLUMN IF NOT EXISTS type text NOT NULL DEFAULT 'reinitialisation';
CREATE INDEX IF NOT EXISTS jetons_mdp_utilisateur ON jetons_mdp (utilisateur_id, cree_le DESC);

-- Aide intégrée : la page « Premiers pas » n'est montrée qu'une fois
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS premiers_pas_vus boolean NOT NULL DEFAULT false;

-- Civières de l'urgence : distinctes des lits. Régulières (au permis) ou de débordement (corridor).
-- Le taux d'occupation compte tous les patients sur civière, rapportés aux civières régulières fonctionnelles : il peut dépasser 100 %.
CREATE TABLE IF NOT EXISTS civieres (
  id                serial PRIMARY KEY,
  etablissement_id  int  NOT NULL REFERENCES etablissements(id),
  unite_id          int REFERENCES unites(id),
  attributs         jsonb NOT NULL DEFAULT '{}'::jsonb,
  actif             boolean NOT NULL DEFAULT true,
  code              text NOT NULL,
  categorie         text NOT NULL DEFAULT 'reguliere' CHECK (categorie IN ('reguliere', 'debordement')),
  etat              text NOT NULL DEFAULT 'libre' CHECK (etat IN ('libre', 'occupee', 'nettoyage', 'indispo')),
  patient_ref       text,
  arrivee_le        timestamptz,            -- arrivée du patient sur civière (suit le patient s'il change de civière)
  version           int  NOT NULL DEFAULT 1,
  etat_depuis       timestamptz NOT NULL DEFAULT now(),
  motif_indispo     text CHECK (motif_indispo IN ('personnel', 'equipement', 'travaux', 'infection', 'autre')),
  UNIQUE (etablissement_id, code),
  CHECK ((etat = 'occupee') = (patient_ref IS NOT NULL)),
  CHECK ((etat = 'occupee') = (arrivee_le IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS civieres_etab_etat ON civieres (etablissement_id, etat);
-- Un patient n'est que sur une civière à la fois
CREATE UNIQUE INDEX IF NOT EXISTS civieres_patient_unique ON civieres (etablissement_id, patient_ref) WHERE etat = 'occupee';
ALTER TABLE journal ADD COLUMN IF NOT EXISTS civiere_id int REFERENCES civieres(id);
CREATE INDEX IF NOT EXISTS journal_civiere ON journal (civiere_id, date) WHERE civiere_id IS NOT NULL;
ALTER TABLE demandes_admission ADD COLUMN IF NOT EXISTS civiere_id int REFERENCES civieres(id);
-- Seuils d'alerte sur le taux d'occupation des civières (%)
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS seuil_civieres_jaune int NOT NULL DEFAULT 90;
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS seuil_civieres_orange int NOT NULL DEFAULT 110;
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS seuil_civieres_rouge int NOT NULL DEFAULT 140;
-- Nettoyage d'une civière : cible plus courte qu'une chambre
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS nettoyage_civiere_cible_min int NOT NULL DEFAULT 15;
-- Une seule demande de lit active par civière
CREATE UNIQUE INDEX IF NOT EXISTS adm_civiere_active ON demandes_admission (civiere_id) WHERE civiere_id IS NOT NULL AND statut IN ('attente', 'assignee');

-- Transfert sans dossier côté receveur : chambre prête, temps de route estimé, heure d'arrivée prévue
ALTER TABLE transferts ADD COLUMN IF NOT EXISTS date_chambre_prete timestamptz;
ALTER TABLE transferts ADD COLUMN IF NOT EXISTS minutes_route int;
ALTER TABLE transferts ADD COLUMN IF NOT EXISTS arrivee_prevue timestamptz;
ALTER TABLE transferts ADD COLUMN IF NOT EXISTS route_actualise_le timestamptz;
ALTER TABLE transferts ADD COLUMN IF NOT EXISTS route_fournisseur text;
ALTER TABLE transferts ADD COLUMN IF NOT EXISTS route_version_donnees text;
ALTER TABLE transferts ADD COLUMN IF NOT EXISTS date_refus timestamptz;
ALTER TABLE transferts ADD COLUMN IF NOT EXISTS service_responsable text;
ALTER TABLE transferts ADD COLUMN IF NOT EXISTS derniere_relance_le timestamptz;
ALTER TABLE transferts ADD COLUMN IF NOT EXISTS nombre_relances int NOT NULL DEFAULT 0;
ALTER TABLE transferts ALTER COLUMN distance_km TYPE numeric(8,1) USING distance_km::numeric;
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS confirmation_lit_validite_min int NOT NULL DEFAULT 60
  CHECK (confirmation_lit_validite_min BETWEEN 5 AND 1440);
ALTER TABLE lits ADD COLUMN IF NOT EXISTS disponibilite_confirmee_le timestamptz;
ALTER TABLE lits ADD COLUMN IF NOT EXISTS disponibilite_confirmee_par int REFERENCES utilisateurs(id);

-- Tableau de bord national : adresse affichée (fictive en démonstration)
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS adresse text;

-- Démonstration : charge visée de chaque hôpital sans compte (simulation douce)
ALTER TABLE demo_etat ADD COLUMN IF NOT EXISTS simulation jsonb NOT NULL DEFAULT '{}';

-- Alerte « disponibilité à côté » : rayon réglable par établissement (km)
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS rayon_alerte_km int NOT NULL DEFAULT 10;
DO $$ BEGIN
  ALTER TABLE etablissements ADD CONSTRAINT etab_rayon_alerte CHECK (rayon_alerte_km BETWEEN 1 AND 200);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS notif_code_cle ON notifications (etablissement_id, code, date DESC) WHERE code IN ('dispo_lit', 'dispo_civiere');

-- Partie C2 : lien propre à chaque hôpital (<sous_domaine>.<hôte de l'environnement>), réglé depuis la console SH
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS sous_domaine text;
CREATE UNIQUE INDEX IF NOT EXISTS etablissements_sous_domaine ON etablissements (sous_domaine) WHERE sous_domaine IS NOT NULL;

-- Intégrité des relations hiérarchiques, y compris l'appartenance au même établissement.
CREATE UNIQUE INDEX IF NOT EXISTS departements_id_etab_unique ON departements(id,etablissement_id);
CREATE UNIQUE INDEX IF NOT EXISTS services_id_etab_unique ON services(id,etablissement_id);
CREATE UNIQUE INDEX IF NOT EXISTS unites_id_etab_unique ON unites(id,etablissement_id);
CREATE UNIQUE INDEX IF NOT EXISTS etages_id_unite_unique ON etages(id,unite_id);
CREATE UNIQUE INDEX IF NOT EXISTS chambres_id_unite_unique ON chambres(id,unite_id);
DO $$ BEGIN
  ALTER TABLE services ADD CONSTRAINT services_dept_etab_fk FOREIGN KEY(departement_id,etablissement_id) REFERENCES departements(id,etablissement_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE unites ADD CONSTRAINT unites_dept_etab_fk FOREIGN KEY(departement_id,etablissement_id) REFERENCES departements(id,etablissement_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE unites ADD CONSTRAINT unites_service_etab_fk FOREIGN KEY(service_id,etablissement_id) REFERENCES services(id,etablissement_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE chambres ADD CONSTRAINT chambres_etage_unite_fk FOREIGN KEY(etage_id,unite_id) REFERENCES etages(id,unite_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE lits ADD CONSTRAINT lits_chambre_unite_fk FOREIGN KEY(chambre_id,unite_id) REFERENCES chambres(id,unite_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE civieres ADD CONSTRAINT civieres_unite_etab_fk FOREIGN KEY(unite_id,etablissement_id) REFERENCES unites(id,etablissement_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ------------------------------------------------------------------
-- Finalisation (démonstration du 27 octobre 2026) : ajouts seulement, rejouables, sans perte de données.
-- ------------------------------------------------------------------
-- Groupes d'âge : un lit pédiatrique ou néonatal n'est jamais proposé pour un adulte, et inversement.
ALTER TABLE types_unite ADD COLUMN IF NOT EXISTS groupe_age text NOT NULL DEFAULT 'adulte';
ALTER TABLE types_unite ADD COLUMN IF NOT EXISTS specialite text;
ALTER TABLE lits ADD COLUMN IF NOT EXISTS groupe_age text NOT NULL DEFAULT 'adulte';
ALTER TABLE demandes_admission ADD COLUMN IF NOT EXISTS groupe_age text NOT NULL DEFAULT 'adulte';
ALTER TABLE transferts ADD COLUMN IF NOT EXISTS groupe_age text NOT NULL DEFAULT 'adulte';
DO $$ BEGIN
  ALTER TABLE types_unite ADD CONSTRAINT types_unite_groupe_age CHECK (groupe_age IN ('adulte', 'pediatrique', 'neonatal', 'tous'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE lits ADD CONSTRAINT lits_groupe_age CHECK (groupe_age IN ('adulte', 'pediatrique', 'neonatal', 'tous'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE demandes_admission ADD CONSTRAINT adm_groupe_age CHECK (groupe_age IN ('adulte', 'pediatrique', 'neonatal'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE transferts ADD CONSTRAINT transferts_groupe_age CHECK (groupe_age IN ('adulte', 'pediatrique', 'neonatal'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Catalogue extensible des spécialités : catégories possibles, activées établissement par établissement (pas une liste imposée).
CREATE TABLE IF NOT EXISTS specialites_catalogue (
  code        text PRIMARY KEY,
  nom         text NOT NULL,
  nom_en      text NOT NULL,
  groupe_age  text NOT NULL CHECK (groupe_age IN ('adulte', 'pediatrique', 'neonatal', 'tous')),
  famille     text NOT NULL,
  ordre       int  NOT NULL DEFAULT 50
);
INSERT INTO specialites_catalogue (code, nom, nom_en, groupe_age, famille, ordre) VALUES
  ('MED', 'Médecine générale', 'General medicine', 'adulte', 'medecine', 10),
  ('CHIR', 'Chirurgie', 'Surgery', 'adulte', 'chirurgie', 11),
  ('SI', 'Soins intensifs adultes', 'Adult intensive care', 'adulte', 'soins_intensifs', 12),
  ('URG', 'Urgences', 'Emergency', 'adulte', 'urgence', 13),
  ('MAT', 'Maternité', 'Maternity', 'adulte', 'maternite', 14),
  ('PED', 'Pédiatrie générale', 'General paediatrics', 'pediatrique', 'medecine', 20),
  ('URG-PED', 'Urgences pédiatriques', 'Paediatric emergency', 'pediatrique', 'urgence', 21),
  ('SIP', 'Soins intensifs pédiatriques', 'Paediatric intensive care', 'pediatrique', 'soins_intensifs', 22),
  ('NEO', 'Néonatologie', 'Neonatology', 'neonatal', 'neonatologie', 23),
  ('SIN', 'Soins intensifs néonataux', 'Neonatal intensive care', 'neonatal', 'soins_intensifs', 24),
  ('CHIR-PED', 'Chirurgie pédiatrique', 'Paediatric surgery', 'pediatrique', 'chirurgie', 25),
  ('CARDIO-PED', 'Cardiologie pédiatrique', 'Paediatric cardiology', 'pediatrique', 'cardiologie', 26),
  ('NEURO-PED', 'Neurologie pédiatrique', 'Paediatric neurology', 'pediatrique', 'neurologie', 27),
  ('HEMONC-PED', 'Hématologie-oncologie pédiatrique', 'Paediatric haematology-oncology', 'pediatrique', 'hemato_onco', 28),
  ('READ', 'Réadaptation', 'Rehabilitation', 'adulte', 'readaptation', 30),
  ('GER', 'Gériatrie', 'Geriatrics', 'adulte', 'geriatrie', 31),
  ('PSY', 'Psychiatrie', 'Psychiatry', 'adulte', 'psychiatrie', 32)
ON CONFLICT (code) DO NOTHING;

-- Modules activés par établissement (vide = tous les modules) et vocation (général, pédiatrique, spécialisé).
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS modules jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS vocation text NOT NULL DEFAULT 'general';
DO $$ BEGIN
  ALTER TABLE etablissements ADD CONSTRAINT etab_vocation CHECK (vocation IN ('general', 'pediatrique', 'specialise'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Civières : autres catégories configurables (isolement, pédiatrique, fauteuil)
ALTER TABLE civieres DROP CONSTRAINT IF EXISTS civieres_categorie_check;
DO $$ BEGIN
  ALTER TABLE civieres ADD CONSTRAINT civieres_categorie_check CHECK (categorie IN ('reguliere', 'debordement', 'isolement', 'pediatrique', 'fauteuil'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Congés : statut reporté en plus ; historique par lit (prévu, confirmé, reporté, annulé, départ réel)
ALTER TABLE lits DROP CONSTRAINT IF EXISTS lits_conge_statut_check;
DO $$ BEGIN
  ALTER TABLE lits ADD CONSTRAINT lits_conge_statut_check CHECK (conge_statut IN ('prevu', 'confirme', 'attente_transport', 'reporte'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE TABLE IF NOT EXISTS conges (
  id                serial PRIMARY KEY,
  lit_id            int  NOT NULL REFERENCES lits(id),
  etablissement_id  int  NOT NULL REFERENCES etablissements(id),
  patient_ref       text NOT NULL,
  sortie_prevue     timestamptz,
  statut            text NOT NULL CHECK (statut IN ('prevu', 'confirme', 'attente_transport', 'reporte', 'annule', 'realise')),
  depart_reel_le    timestamptz,
  source            text NOT NULL DEFAULT 'manuel',
  cree_le           timestamptz NOT NULL DEFAULT now(),
  maj_le            timestamptz NOT NULL DEFAULT now(),
  maj_par           int REFERENCES utilisateurs(id)
);
CREATE INDEX IF NOT EXISTS conges_etab_statut ON conges (etablissement_id, statut, sortie_prevue);
CREATE UNIQUE INDEX IF NOT EXISTS conges_ouvert_unique ON conges (lit_id) WHERE statut IN ('prevu', 'confirme', 'attente_transport', 'reporte');

-- Patients fictifs (démonstration et recette) : identification opérationnelle minimale, jamais dans les vues réseau.
CREATE SEQUENCE IF NOT EXISTS patient_seq START 1000;
CREATE TABLE IF NOT EXISTS patients (
  id                 serial PRIMARY KEY,
  etablissement_id   int  NOT NULL REFERENCES etablissements(id),
  reference          text NOT NULL,
  prenom             text NOT NULL,
  nom                text NOT NULL,
  date_naissance     date NOT NULL,
  reference_locale   text,
  source             text NOT NULL DEFAULT 'manuel' CHECK (source IN ('manuel', 'integration')),
  arrivee_le         timestamptz,
  parcours           text NOT NULL DEFAULT 'enregistre'
                     CHECK (parcours IN ('enregistre', 'urgence', 'attente_lit', 'lit_assigne', 'hospitalise', 'transfere', 'sorti', 'annule')),
  cree_par           int REFERENCES utilisateurs(id),
  cree_le            timestamptz NOT NULL DEFAULT now(),
  modifie_le         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (etablissement_id, reference)
);
CREATE INDEX IF NOT EXISTS patients_rapprochement ON patients (etablissement_id, lower(nom), date_naissance);
CREATE UNIQUE INDEX IF NOT EXISTS patients_ref_locale ON patients (etablissement_id, reference_locale) WHERE reference_locale IS NOT NULL;
ALTER TABLE demandes_admission ADD COLUMN IF NOT EXISTS patient_id int REFERENCES patients(id);

-- Passages des patients fictifs (démonstration et recette) : historique administratif seulement, aucune donnée clinique
-- ni texte libre. Un passage n'est jamais supprimé ; sa clôture est tracée (qui, quand).
CREATE SEQUENCE IF NOT EXISTS passage_seq START 1000;
CREATE TABLE IF NOT EXISTS patient_passages (
  id                serial PRIMARY KEY,
  patient_id        int  NOT NULL REFERENCES patients(id),
  etablissement_id  int  NOT NULL REFERENCES etablissements(id),
  reference         text NOT NULL UNIQUE,
  type              text NOT NULL CHECK (type IN ('urgence', 'consultation', 'admission')),
  arrivee_le        timestamptz NOT NULL,
  sortie_le         timestamptz,
  resultat          text NOT NULL DEFAULT 'en_cours' CHECK (resultat IN ('en_cours', 'hospitalise', 'transfere', 'sorti', 'annule')),
  cree_par          int REFERENCES utilisateurs(id),
  cree_le           timestamptz NOT NULL DEFAULT now(),
  cloture_par       int REFERENCES utilisateurs(id),
  cloture_le        timestamptz,
  CHECK (sortie_le IS NULL OR sortie_le >= arrivee_le)
);
CREATE INDEX IF NOT EXISTS patient_passages_patient ON patient_passages (patient_id, arrivee_le DESC);

-- Synchronisation des admissions : un lit n'est assigné qu'à une demande ; un patient n'a qu'une demande active.
-- Créés seulement si les données existantes le permettent (jamais d'échec de mise à jour sur des données anciennes).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM demandes_admission WHERE statut = 'assignee' AND lit_id IS NOT NULL GROUP BY lit_id HAVING count(*) > 1) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS adm_lit_assigne_unique ON demandes_admission (lit_id) WHERE statut = 'assignee';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM demandes_admission WHERE statut IN ('attente', 'assignee') GROUP BY etablissement_id, patient_ref HAVING count(*) > 1) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS adm_patient_actif_unique ON demandes_admission (etablissement_id, patient_ref) WHERE statut IN ('attente', 'assignee');
  END IF;
END $$;

-- Contrôles périodiques : heure réelle de la dernière exécution et de la dernière donnée lue
CREATE TABLE IF NOT EXISTS controles (
  nom          text PRIMARY KEY,
  execute_le   timestamptz NOT NULL DEFAULT now(),
  duree_ms     int,
  resultat     jsonb NOT NULL DEFAULT '{}'::jsonb
);

-- Priorités configurables : aucune validation ni habilitation déduite de l'existant.
CREATE TABLE IF NOT EXISTS admission_referentiels (
  etablissement_id int PRIMARY KEY REFERENCES etablissements(id),
  revision int NOT NULL CHECK (revision > 0),
  categories jsonb NOT NULL CHECK (jsonb_typeof(categories) = 'array'),
  approuve_par int NOT NULL REFERENCES utilisateurs(id),
  approuve_le timestamptz NOT NULL DEFAULT now(),
  motif text NOT NULL
);
CREATE TABLE IF NOT EXISTS admission_habilitations (
  etablissement_id int NOT NULL REFERENCES etablissements(id),
  utilisateur_id int NOT NULL REFERENCES utilisateurs(id),
  active boolean NOT NULL DEFAULT false,
  accordee_par int NOT NULL REFERENCES utilisateurs(id),
  modifie_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (etablissement_id, utilisateur_id)
);
ALTER TABLE admission_habilitations ADD COLUMN IF NOT EXISTS version int NOT NULL DEFAULT 1;
ALTER TABLE demandes_admission ADD COLUMN IF NOT EXISTS priorite_code text;
ALTER TABLE demandes_admission ADD COLUMN IF NOT EXISTS priorite_libelle text;
ALTER TABLE demandes_admission ADD COLUMN IF NOT EXISTS priorite_rang int;
ALTER TABLE demandes_admission ADD COLUMN IF NOT EXISTS priorite_revision int;
ALTER TABLE demandes_admission ADD COLUMN IF NOT EXISTS priorite_validee_par int REFERENCES utilisateurs(id);
ALTER TABLE demandes_admission ADD COLUMN IF NOT EXISTS priorite_validee_le timestamptz;
ALTER TABLE demandes_admission ADD COLUMN IF NOT EXISTS priorite_motif text;
ALTER TABLE demandes_admission ADD COLUMN IF NOT EXISTS priorite_version int NOT NULL DEFAULT 0;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'demandes_admission'::regclass AND conname = 'admission_priorite_complete') THEN
    ALTER TABLE demandes_admission ADD CONSTRAINT admission_priorite_complete CHECK (
      (priorite_code IS NULL AND priorite_libelle IS NULL AND priorite_rang IS NULL AND priorite_revision IS NULL
        AND priorite_validee_par IS NULL AND priorite_validee_le IS NULL AND priorite_motif IS NULL)
      OR (priorite_code IS NOT NULL AND priorite_libelle IS NOT NULL AND priorite_rang > 0 AND priorite_revision > 0
        AND priorite_rang IS NOT NULL AND priorite_revision IS NOT NULL
        AND priorite_validee_par IS NOT NULL AND priorite_validee_le IS NOT NULL AND priorite_motif IS NOT NULL)
    );
  END IF;
END $$;

-- Simulation explicite : désactivée par défaut, sans données injectées.
CREATE TABLE IF NOT EXISTS connecteurs_simulation_config (
  connecteur_id int PRIMARY KEY REFERENCES connecteurs(id),
  actif boolean NOT NULL DEFAULT false,
  configure_par int NOT NULL REFERENCES utilisateurs(id),
  configure_le timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS connecteurs_correspondances (
  connecteur_id int NOT NULL REFERENCES connecteurs(id),
  genre text NOT NULL CHECK (genre IN ('patient','lit','civiere','type_unite','demande','transfert','etablissement')),
  reference_externe text NOT NULL,
  valeur_locale text NOT NULL,
  cree_par int NOT NULL REFERENCES utilisateurs(id),
  cree_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (connecteur_id, genre, reference_externe)
);
CREATE TABLE IF NOT EXISTS connecteurs_simulation_flux (
  connecteur_id int NOT NULL REFERENCES connecteurs(id),
  flux text NOT NULL,
  derniere_sequence bigint NOT NULL DEFAULT 0 CHECK (derniere_sequence >= 0),
  derniere_date_source timestamptz,
  PRIMARY KEY (connecteur_id, flux)
);
CREATE TABLE IF NOT EXISTS connecteurs_simulation_evenements (
  connecteur_id int NOT NULL REFERENCES connecteurs(id),
  identifiant text NOT NULL,
  flux text NOT NULL,
  sequence bigint NOT NULL CHECK (sequence > 0),
  empreinte text NOT NULL,
  evenement text NOT NULL,
  donnees jsonb NOT NULL,
  acteur_id int NOT NULL REFERENCES utilisateurs(id),
  date_source timestamptz NOT NULL,
  recu_le timestamptz NOT NULL DEFAULT now(),
  dernier_essai_le timestamptz NOT NULL DEFAULT now(),
  tentatives int NOT NULL DEFAULT 1,
  traite_le timestamptz,
  statut text NOT NULL CHECK (statut IN ('applique','en_attente','conflit','rejete')),
  detail text,
  resultat jsonb,
  PRIMARY KEY (connecteur_id, identifiant)
);
CREATE UNIQUE INDEX IF NOT EXISTS simulation_sequence_appliquee_unique
  ON connecteurs_simulation_evenements(connecteur_id, flux, sequence) WHERE statut = 'applique';

-- OG par établissement : licence transmise par SH et réglages de l'administrateur hospitalier.
-- Sans ligne, OG garde son fonctionnement historique (assistant texte seul).
CREATE TABLE IF NOT EXISTS og_configurations (
  etablissement_id int PRIMARY KEY REFERENCES etablissements(id) ON DELETE CASCADE,
  licence          jsonb NOT NULL DEFAULT '{}'::jsonb,
  licence_le       timestamptz,
  reglages         jsonb NOT NULL DEFAULT '{}'::jsonb,
  modifie_par      int REFERENCES utilisateurs(id),
  modifie_le       timestamptz NOT NULL DEFAULT now()
);

-- Actions supervisées d'OG : préparation, confirmation explicite par un utilisateur habilité, exécution par l'API
-- métier existante, résultat vérifiable. Aucune identité patient n'y est stockée (référence seulement).
CREATE TABLE IF NOT EXISTS og_actions (
  id               uuid PRIMARY KEY,
  etablissement_id int NOT NULL REFERENCES etablissements(id) ON DELETE CASCADE,
  utilisateur_id   int NOT NULL REFERENCES utilisateurs(id),
  outil            text NOT NULL,
  niveau           int NOT NULL CHECK (niveau BETWEEN 0 AND 3),
  entree           jsonb NOT NULL,
  idempotence      text NOT NULL,
  etat             text NOT NULL DEFAULT 'preparee' CHECK (etat IN ('preparee', 'executee', 'annulee', 'echouee')),
  resultat         jsonb,
  confirme_par     int REFERENCES utilisateurs(id),
  cree_le          timestamptz NOT NULL DEFAULT now(),
  expire_le        timestamptz NOT NULL,
  termine_le       timestamptz,
  UNIQUE (utilisateur_id, idempotence)
);

-- =====================================================================================================
-- Types d'établissement et produit CHSLD (31 oct. 2026)
-- Un seul socle : l'établissement porte un type ; les modules et l'interface dépendent du type.
-- Les CHSLD ont leur propre configuration (unités d'hébergement, références R-00000) : les vues de capacité
-- hospitalières, qui filtrent par configuration, ne les mélangent jamais aux lits d'hôpital.
-- Identités de résidents et de proches : fictives, en démonstration et en recette seulement (même règle que patients).
-- Aucune donnée clinique : besoins d'accessibilité et équipements seulement, sous forme de codes opérationnels.
-- =====================================================================================================
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS type_etablissement text NOT NULL DEFAULT 'hopital';
DO $$ BEGIN
  ALTER TABLE etablissements ADD CONSTRAINT etab_type_etablissement
    CHECK (type_etablissement IN ('hopital', 'chsld', 'maison_aines', 'rpa', 'ressource_intermediaire'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- Nom du type propre au pays (choisi dans SH) : affichage seulement ; le comportement suit toujours type_etablissement
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS type_libelle text CHECK (type_libelle IS NULL OR char_length(type_libelle) BETWEEN 2 AND 80);
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS type_libelle_en text CHECK (type_libelle_en IS NULL OR char_length(type_libelle_en) BETWEEN 2 AND 80);
-- Code du type local choisi dans SH (rpa, ri, rtf, maison_aines…) : nom court affiché à la place de « CHSLD » ; le comportement suit type_etablissement
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS type_local_code text CHECK (type_local_code IS NULL OR type_local_code ~ '^[a-z][a-z0-9_]{1,39}$');
-- Profil pays d'origine quand la configuration de l'établissement en dérive (CHSLD : configuration « <profil>-CHSLD »)
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS profil_config_id int REFERENCES config_pays(id);
-- Politique de conservation de la place pendant une hospitalisation (jours ; NULL = conservée jusqu'au retour ou à la sortie)
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS conservation_place_jours int CHECK (conservation_place_jours IS NULL OR conservation_place_jours BETWEEN 1 AND 365);

ALTER TABLE utilisateurs DROP CONSTRAINT IF EXISTS utilisateurs_role_check;
ALTER TABLE utilisateurs ADD CONSTRAINT utilisateurs_role_check
  CHECK (role IN ('coordonnateur', 'gestionnaire', 'entretien', 'admin_etab', 'equipe_soins', 'paramedic', 'superviseur_secours', 'repartiteur', 'direction_regionale', 'intervenant'));

CREATE SEQUENCE IF NOT EXISTS resident_seq;
CREATE TABLE IF NOT EXISTS residents (
  id                 serial PRIMARY KEY,
  etablissement_id   int  NOT NULL REFERENCES etablissements(id),
  reference          text NOT NULL,                       -- identifiant interne stable (R-00000), distinct des identifiants officiels
  prenom             text NOT NULL,
  nom                text NOT NULL,
  nom_usage          text,
  date_naissance     date NOT NULL,
  dossier_officiel   text,                                -- identifiant de dossier autorisé (saisi, jamais déduit)
  langue             text NOT NULL DEFAULT 'fr' CHECK (langue IN ('fr', 'en', 'autre')),
  telephone          text,
  courriel           text,
  adresse_precedente text,
  statut             text NOT NULL DEFAULT 'preadmission'
                     CHECK (statut IN ('preadmission', 'present', 'hospitalise', 'absent', 'transfert_en_cours', 'transfere', 'sorti')),
  lit_id             int REFERENCES lits(id),
  arrivee_prevue     date,
  admis_le           timestamptz,
  responsable_accueil int REFERENCES utilisateurs(id),
  accessibilite      text[] NOT NULL DEFAULT '{}',        -- codes opérationnels : fauteuil, deambulateur, leve_personne, lit_electrique, malentendant, malvoyant
  etapes_accueil     jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(etapes_accueil) = 'object'),
  version            int  NOT NULL DEFAULT 1,
  cree_par           int REFERENCES utilisateurs(id),
  cree_le            timestamptz NOT NULL DEFAULT now(),
  modifie_le         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (etablissement_id, reference)
);
CREATE UNIQUE INDEX IF NOT EXISTS residents_lit_actif ON residents (lit_id) WHERE lit_id IS NOT NULL AND statut NOT IN ('sorti', 'transfere');
CREATE INDEX IF NOT EXISTS residents_nom ON residents (etablissement_id, lower(nom), lower(prenom));

CREATE TABLE IF NOT EXISTS resident_contacts (
  id                 serial PRIMARY KEY,
  resident_id        int  NOT NULL REFERENCES residents(id),
  prenom             text NOT NULL,
  nom                text NOT NULL,
  relation           text NOT NULL CHECK (relation IN ('fille', 'fils', 'conjoint', 'soeur', 'frere', 'parent', 'petit_enfant', 'ami', 'voisin', 'tuteur', 'autre')),
  telephone          text,
  courriel           text,
  adresse            text,
  rang               int  NOT NULL DEFAULT 1 CHECK (rang BETWEEN 1 AND 20),
  principal          boolean NOT NULL DEFAULT false,
  -- Rôles distincts : être à prévenir n'autorise pas à consulter le dossier.
  contact_urgence    boolean NOT NULL DEFAULT true,
  proche_aidant      boolean NOT NULL DEFAULT false,
  representant_legal boolean NOT NULL DEFAULT false,
  representant_verifie_le timestamptz,                    -- document de représentation vérifié par une personne habilitée
  representant_verifie_par int REFERENCES utilisateurs(id),
  -- Catégories d'informations que ce proche peut recevoir (accordées individuellement, révocables)
  autorisations      text[] NOT NULL DEFAULT '{}',        -- administratif, hebergement, rendez_vous, mouvements
  disponibilites     text,
  langue             text NOT NULL DEFAULT 'fr' CHECK (langue IN ('fr', 'en', 'autre')),
  actif              boolean NOT NULL DEFAULT true,
  version            int  NOT NULL DEFAULT 1,
  cree_le            timestamptz NOT NULL DEFAULT now(),
  modifie_le         timestamptz NOT NULL DEFAULT now(),
  CHECK (telephone IS NOT NULL OR courriel IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS resident_contacts_resident ON resident_contacts (resident_id) WHERE actif;

CREATE TABLE IF NOT EXISTS resident_mouvements (
  id                 bigserial PRIMARY KEY,
  resident_id        int  NOT NULL REFERENCES residents(id),
  etablissement_id   int  NOT NULL REFERENCES etablissements(id),
  type               text NOT NULL CHECK (type IN ('preadmission', 'admission', 'changement_chambre', 'depart_hopital', 'hospitalisation_confirmee',
                       'retour_prevu', 'retour', 'transfert_prepare', 'transfert_sortant', 'transfert_entrant', 'absence', 'fin_absence', 'sortie', 'annulation', 'modification')),
  de_lit_id          int REFERENCES lits(id),
  vers_lit_id        int REFERENCES lits(id),
  autre_etablissement_id int REFERENCES etablissements(id),
  coordination_id    int,
  detail             text,
  date               timestamptz NOT NULL DEFAULT now(),
  par                int REFERENCES utilisateurs(id)
);
CREATE INDEX IF NOT EXISTS resident_mouvements_resident ON resident_mouvements (resident_id, date);

-- Demandes d'hébergement reçues par les circuits autorisés : suivi administratif seulement (aucun classement clinique).
CREATE SEQUENCE IF NOT EXISTS demande_hebergement_seq;
CREATE TABLE IF NOT EXISTS demandes_hebergement (
  id                 serial PRIMARY KEY,
  etablissement_id   int  NOT NULL REFERENCES etablissements(id),
  numero             text NOT NULL UNIQUE,
  provenance         text NOT NULL CHECK (provenance IN ('mecanisme_acces', 'hopital', 'autre_chsld', 'domicile')),
  reference_externe  text,                                -- numéro donné par le mécanisme d'accès (saisi)
  resident_id        int REFERENCES residents(id),
  prenom             text,
  nom                text,
  date_naissance     date,
  type_id            int REFERENCES types_unite(id),
  arrivee_souhaitee  date,
  statut             text NOT NULL DEFAULT 'recue'
                     CHECK (statut IN ('recue', 'documents_manquants', 'en_verification', 'place_proposee', 'acceptee', 'admise', 'refusee', 'annulee')),
  documents          jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(documents) = 'array'),
  lit_propose_id     int REFERENCES lits(id),
  version            int  NOT NULL DEFAULT 1,
  cree_par           int REFERENCES utilisateurs(id),
  cree_le            timestamptz NOT NULL DEFAULT now(),
  modifie_le         timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS demande_hebergement_etapes (
  id                 bigserial PRIMARY KEY,
  demande_id         int  NOT NULL REFERENCES demandes_hebergement(id),
  statut             text NOT NULL,
  detail             text,
  par                int REFERENCES utilisateurs(id),
  date               timestamptz NOT NULL DEFAULT now()
);
-- Sortie d'un patient NSA de l'hôpital vers un CHSLD (16 nov. 2026) : hôpital d'origine, son lit, départ confirmé par l'hôpital
ALTER TABLE demandes_hebergement ADD COLUMN IF NOT EXISTS hopital_id int REFERENCES etablissements(id);
ALTER TABLE demandes_hebergement ADD COLUMN IF NOT EXISTS hopital_lit_id int REFERENCES lits(id);
ALTER TABLE demandes_hebergement ADD COLUMN IF NOT EXISTS depart_hopital_le timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS demandes_hebergement_lit_hopital_ouvert ON demandes_hebergement (hopital_lit_id, reference_externe)
  WHERE hopital_lit_id IS NOT NULL AND statut NOT IN ('admise', 'refusee', 'annulee');
CREATE INDEX IF NOT EXISTS demandes_hebergement_hopital ON demandes_hebergement (hopital_id) WHERE hopital_id IS NOT NULL;

-- Coordination entre établissements : hospitalisation d'un résident, retour de l'hôpital, transfert inter-CHSLD.
-- Les autres établissements ne voient que la référence du résident (jamais son nom), comme les vues réseau.
CREATE SEQUENCE IF NOT EXISTS coordination_seq;
CREATE TABLE IF NOT EXISTS coordinations (
  id                 serial PRIMARY KEY,
  numero             text NOT NULL UNIQUE,
  type               text NOT NULL CHECK (type IN ('hospitalisation', 'retour', 'transfert_chsld')),
  resident_id        int  NOT NULL REFERENCES residents(id),
  resident_ref       text NOT NULL,
  origine_id         int  NOT NULL REFERENCES etablissements(id),
  destination_id     int  NOT NULL REFERENCES etablissements(id),
  statut             text NOT NULL DEFAULT 'preparee'
                     CHECK (statut IN ('preparee', 'envoyee', 'acceptee', 'en_cours', 'recue', 'refusee', 'annulee', 'expiree')),
  lit_id             int REFERENCES lits(id),          -- place réservée à destination (transfert inter-CHSLD) ou place conservée (retour)
  retour_prevu_le    timestamptz,
  motif_admin        text,
  incident           text CHECK (incident IN ('retour_retarde', 'chambre_indisponible', 'informations_manquantes', 'changement_hopital', 'hospitalisation_prolongee')),
  liee_id            int REFERENCES coordinations(id),  -- retour lié à l'hospitalisation
  expire_le          timestamptz,
  version            int  NOT NULL DEFAULT 1,
  cree_par           int REFERENCES utilisateurs(id),
  cree_le            timestamptz NOT NULL DEFAULT now(),
  modifie_le         timestamptz NOT NULL DEFAULT now(),
  CHECK (origine_id <> destination_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS coordinations_ouverte_resident ON coordinations (resident_id, type)
  WHERE statut IN ('preparee', 'envoyee', 'acceptee', 'en_cours');
-- Liaison CHSLD (module hospitalier) : même moteur de coordination, étapes confirmées côté hôpital.
-- Chaque horodatage est la preuve d'une confirmation humaine ; aucun statut ne change automatiquement.
ALTER TABLE coordinations ADD COLUMN IF NOT EXISTS recue_hopital_le timestamptz;     -- demande vue et accusée par l'hôpital
ALTER TABLE coordinations ADD COLUMN IF NOT EXISTS acceptee_le timestamptz;          -- demande acceptée par l'hôpital
ALTER TABLE coordinations ADD COLUMN IF NOT EXISTS arrivee_le timestamptz;           -- arrivée physique confirmée par l'hôpital
ALTER TABLE coordinations ADD COLUMN IF NOT EXISTS orientation text;                 -- décision humaine : admission ou urgence
ALTER TABLE coordinations ADD COLUMN IF NOT EXISTS orientation_le timestamptz;
ALTER TABLE coordinations ADD COLUMN IF NOT EXISTS patient_ref_hopital text;         -- référence de l'épisode hospitalier (format de l'hôpital)
ALTER TABLE coordinations ADD COLUMN IF NOT EXISTS demande_admission_id int REFERENCES demandes_admission(id);
ALTER TABLE coordinations ADD COLUMN IF NOT EXISTS cloturee_le timestamptz;          -- parcours clos (retour reçu par le CHSLD)
ALTER TABLE coordinations ADD COLUMN IF NOT EXISTS cle_idempotence text;             -- renvoi après coupure réseau : jamais de doublon
CREATE UNIQUE INDEX IF NOT EXISTS coordinations_idempotence ON coordinations (origine_id, cle_idempotence) WHERE cle_idempotence IS NOT NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'coordinations'::regclass AND conname = 'coordinations_orientation_check') THEN
    ALTER TABLE coordinations ADD CONSTRAINT coordinations_orientation_check CHECK (orientation IN ('admission', 'urgence'));
  END IF;
END $$;
ALTER TABLE coordinations DROP CONSTRAINT IF EXISTS coordinations_incident_check;
ALTER TABLE coordinations ADD CONSTRAINT coordinations_incident_check
  CHECK (incident IN ('retour_retarde', 'chambre_indisponible', 'informations_manquantes', 'changement_hopital', 'hospitalisation_prolongee', 'arrivee_retardee', 'arrivee_anticipee'));
CREATE TABLE IF NOT EXISTS coordination_etapes (
  id                 bigserial PRIMARY KEY,
  coordination_id    int  NOT NULL REFERENCES coordinations(id),
  statut             text NOT NULL,
  etablissement_id   int REFERENCES etablissements(id),
  detail             text,
  par                int REFERENCES utilisateurs(id),
  date               timestamptz NOT NULL DEFAULT now()
);

-- Tâches et transmissions administratives (entretien, préparation de chambre, documents, relances)
CREATE TABLE IF NOT EXISTS taches_etab (
  id                 serial PRIMARY KEY,
  etablissement_id   int  NOT NULL REFERENCES etablissements(id),
  type               text NOT NULL CHECK (type IN ('entretien', 'preparation_chambre', 'administratif', 'transmission', 'relance')),
  titre              text NOT NULL,
  detail             text,
  lit_id             int REFERENCES lits(id),
  resident_id        int REFERENCES residents(id),
  assigne_role       text CHECK (assigne_role IN ('coordonnateur', 'entretien', 'admin_etab', 'equipe_soins')),
  statut             text NOT NULL DEFAULT 'a_faire' CHECK (statut IN ('a_faire', 'en_cours', 'faite', 'annulee')),
  echeance           timestamptz,
  version            int  NOT NULL DEFAULT 1,
  cree_par           int REFERENCES utilisateurs(id),
  cree_le            timestamptz NOT NULL DEFAULT now(),
  fait_par           int REFERENCES utilisateurs(id),
  fait_le            timestamptz
);
CREATE INDEX IF NOT EXISTS taches_etab_ouvertes ON taches_etab (etablissement_id, statut) WHERE statut IN ('a_faire', 'en_cours');

-- Communications avec les proches, côté personnel : journal des appels, rappels demandés, échanges planifiés.
-- Aucun contenu clinique ; le sujet est administratif. Rien n'est envoyé en clair par courriel ou SMS.
CREATE TABLE IF NOT EXISTS communications_proches (
  id                 serial PRIMARY KEY,
  resident_id        int  NOT NULL REFERENCES residents(id),
  contact_id         int  NOT NULL REFERENCES resident_contacts(id),
  type               text NOT NULL CHECK (type IN ('appel', 'message', 'rappel_demande', 'rendez_vous')),
  sens               text NOT NULL DEFAULT 'sortant' CHECK (sens IN ('sortant', 'entrant')),
  categorie          text NOT NULL CHECK (categorie IN ('administratif', 'hebergement', 'rendez_vous', 'mouvements')),
  sujet              text NOT NULL,
  statut             text NOT NULL DEFAULT 'a_faire' CHECK (statut IN ('a_faire', 'fait', 'annule')),
  prevu_le           timestamptz,
  fait_le            timestamptz,
  par                int REFERENCES utilisateurs(id),
  cree_le            timestamptz NOT NULL DEFAULT now()
);

-- Portail des proches (phase pilote, démonstration et recette seulement) : accès individuel sur invitation, révocable,
-- limité dans le temps ; aucune chambre, localisation ni donnée clinique ; messagerie dans l'application seulement.
CREATE TABLE IF NOT EXISTS proches_acces (
  id                 serial PRIMARY KEY,
  contact_id         int  NOT NULL REFERENCES resident_contacts(id),
  resident_id        int  NOT NULL REFERENCES residents(id),
  etablissement_id   int  NOT NULL REFERENCES etablissements(id),
  courriel           text NOT NULL,
  invitation_hash    text,                                 -- empreinte du jeton d'invitation (jamais le jeton)
  invitation_expire_le timestamptz,
  mot_de_passe_hash  text,
  actif              boolean NOT NULL DEFAULT false,      -- vrai après l'acceptation de l'invitation
  expire_le          timestamptz,                         -- fin d'accès décidée par l'établissement (facultative)
  revoque_le         timestamptz,
  revoque_par        int REFERENCES utilisateurs(id),
  echecs             int NOT NULL DEFAULT 0,
  bloque_jusqu_au    timestamptz,
  derniere_connexion timestamptz,
  cree_par           int REFERENCES utilisateurs(id),
  cree_le            timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS proches_acces_contact_ouvert ON proches_acces (contact_id) WHERE revoque_le IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS proches_acces_courriel_ouvert ON proches_acces (lower(courriel)) WHERE revoque_le IS NULL;
CREATE TABLE IF NOT EXISTS proches_sessions (
  jeton_hash         text PRIMARY KEY,
  acces_id           int  NOT NULL REFERENCES proches_acces(id),
  expire_le          timestamptz NOT NULL,
  cree_le            timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS messages_proches (
  id                 bigserial PRIMARY KEY,
  resident_id        int  NOT NULL REFERENCES residents(id),
  contact_id         int  NOT NULL REFERENCES resident_contacts(id),
  sens               text NOT NULL CHECK (sens IN ('proche', 'etablissement')),
  categorie          text NOT NULL CHECK (categorie IN ('administratif', 'hebergement', 'rendez_vous', 'mouvements')),
  texte              text NOT NULL CHECK (length(texte) BETWEEN 1 AND 2000),
  par                int REFERENCES utilisateurs(id),
  lu_le              timestamptz,
  cree_le            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_proches_fil ON messages_proches (resident_id, contact_id, cree_le);

-- Entretien indépendant de l'occupation (CHSLD) : une place conservée pendant une hospitalisation peut être nettoyée
-- sans jamais changer d'attribution ni devenir disponible. NULL = propre (aucun entretien en attente).
ALTER TABLE lits ADD COLUMN IF NOT EXISTS entretien_statut text;
ALTER TABLE lits ADD COLUMN IF NOT EXISTS entretien_le timestamptz;
ALTER TABLE lits ADD COLUMN IF NOT EXISTS entretien_par int REFERENCES utilisateurs(id);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'lits'::regclass AND conname = 'lits_entretien_statut_check') THEN
    ALTER TABLE lits ADD CONSTRAINT lits_entretien_statut_check CHECK (entretien_statut IN ('propre', 'a_nettoyer', 'en_cours', 'termine'));
  END IF;
END $$;
-- Recherche par référence normalisée (ERA117A, era-117a, R00001) : index sur les codes sans tiret ni espace
CREATE INDEX IF NOT EXISTS lits_code_normalise ON lits (etablissement_id, upper(regexp_replace(code, '[^A-Za-z0-9]', '', 'g')));
CREATE INDEX IF NOT EXISTS residents_reference_normalisee ON residents (etablissement_id, upper(regexp_replace(reference, '[^A-Za-z0-9]', '', 'g')));

-- Parcours CHSLD ↔ hôpital complet : préparation du départ, orientation avec emplacement réel, retour en étapes distinctes.
-- Degré d'urgence déclaré : information transmise, jamais une priorité clinique. Aucune donnée clinique dans ces colonnes.
ALTER TABLE coordinations ADD COLUMN IF NOT EXISTS urgence_declaree text;
ALTER TABLE coordinations ADD COLUMN IF NOT EXISTS service_souhaite_id int REFERENCES types_unite(id);
ALTER TABLE coordinations ADD COLUMN IF NOT EXISTS service_retenu_id int REFERENCES types_unite(id);
ALTER TABLE coordinations ADD COLUMN IF NOT EXISTS infos_operationnelles jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE coordinations ADD COLUMN IF NOT EXISTS civiere_id int REFERENCES civieres(id);
ALTER TABLE coordinations ADD COLUMN IF NOT EXISTS chambre_verifiee_le timestamptz;
ALTER TABLE coordinations ADD COLUMN IF NOT EXISTS transport_le timestamptz;
ALTER TABLE coordinations ADD COLUMN IF NOT EXISTS reintegree_le timestamptz;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'coordinations'::regclass AND conname = 'coordinations_urgence_declaree_check') THEN
    ALTER TABLE coordinations ADD CONSTRAINT coordinations_urgence_declaree_check CHECK (urgence_declaree IN ('courante', 'prioritaire', 'immediate'));
  END IF;
END $$;
ALTER TABLE coordinations DROP CONSTRAINT IF EXISTS coordinations_incident_check;
ALTER TABLE coordinations ADD CONSTRAINT coordinations_incident_check
  CHECK (incident IN ('retour_retarde', 'chambre_indisponible', 'informations_manquantes', 'changement_hopital', 'hospitalisation_prolongee', 'arrivee_retardee', 'arrivee_anticipee'));
-- Une référence hospitalière ne sert qu'à un seul parcours ouvert dans un hôpital (aucune double admission)
CREATE UNIQUE INDEX IF NOT EXISTS coordinations_patient_ref_ouvert ON coordinations (destination_id, patient_ref_hopital)
  WHERE patient_ref_hopital IS NOT NULL AND cloturee_le IS NULL;
-- Résident arrivé au CHSLD, réintégration à confirmer : sa place reste conservée jusqu'à la réintégration
ALTER TABLE residents DROP CONSTRAINT IF EXISTS residents_statut_check;
ALTER TABLE residents ADD CONSTRAINT residents_statut_check
  CHECK (statut IN ('preadmission', 'present', 'hospitalise', 'retour_a_reintegrer', 'absent', 'transfert_en_cours', 'transfere', 'sorti'));
ALTER TABLE resident_mouvements DROP CONSTRAINT IF EXISTS resident_mouvements_type_check;
ALTER TABLE resident_mouvements ADD CONSTRAINT resident_mouvements_type_check
  CHECK (type IN ('preadmission', 'admission', 'changement_chambre', 'depart_hopital', 'hospitalisation_confirmee',
    'retour_prevu', 'retour', 'reintegration', 'transfert_prepare', 'transfert_sortant', 'transfert_entrant', 'absence', 'fin_absence', 'sortie', 'annulation', 'modification'));

-- Transfert d'un résident hospitalisé vers un autre hôpital (cahier du 6 nov. 2026) : identifiant et historique propres.
-- À l'arrivée, l'hospitalisation d'origine est close sans être écrasée, et une nouvelle s'ouvre dans l'hôpital d'accueil.
ALTER TABLE coordinations DROP CONSTRAINT IF EXISTS coordinations_type_check;
ALTER TABLE coordinations ADD CONSTRAINT coordinations_type_check CHECK (type IN ('hospitalisation', 'retour', 'transfert_chsld', 'transfert_hopital'));

-- Nettoyage selon les précautions (avenant du 6 nov. 2026). Données opérationnelles : aucun diagnostic, aucune référence de patient.
ALTER TABLE chambres ADD COLUMN IF NOT EXISTS precautions text[] NOT NULL DEFAULT '{}';
ALTER TABLE chambres ADD COLUMN IF NOT EXISTS precautions_version int NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS chambre_precautions_historique (
  id serial PRIMARY KEY, chambre_id int NOT NULL REFERENCES chambres(id), etablissement_id int NOT NULL REFERENCES etablissements(id),
  precautions text[] NOT NULL, par int REFERENCES utilisateurs(id), le timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS nettoyage_protocoles (
  id serial PRIMARY KEY, etablissement_id int NOT NULL REFERENCES etablissements(id), nom text NOT NULL,
  type_intervention text NOT NULL CHECK (type_intervention IN ('courant', 'terminal')),
  precautions text[] NOT NULL DEFAULT '{}', formations text[] NOT NULL DEFAULT '{}', epi text[] NOT NULL DEFAULT '{}', instructions text,
  controle_requis boolean NOT NULL DEFAULT true, delai_min int NOT NULL DEFAULT 0 CHECK (delai_min BETWEEN 0 AND 1440),
  valide_par int REFERENCES utilisateurs(id), valide_le timestamptz, actif boolean NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS agent_formations (
  etablissement_id int NOT NULL REFERENCES etablissements(id), utilisateur_id int NOT NULL REFERENCES utilisateurs(id), formation text NOT NULL,
  expire_le timestamptz NOT NULL, accordee_par int REFERENCES utilisateurs(id), accordee_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (etablissement_id, utilisateur_id, formation));
CREATE TABLE IF NOT EXISTS etablissement_epi (
  etablissement_id int NOT NULL REFERENCES etablissements(id), epi text NOT NULL, disponible boolean NOT NULL DEFAULT false,
  modifie_par int REFERENCES utilisateurs(id), modifie_le timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (etablissement_id, epi));
CREATE TABLE IF NOT EXISTS nettoyage_interventions (
  id serial PRIMARY KEY, etablissement_id int NOT NULL REFERENCES etablissements(id), lit_id int NOT NULL REFERENCES lits(id), chambre_id int NOT NULL REFERENCES chambres(id),
  protocole_id int NOT NULL REFERENCES nettoyage_protocoles(id), precautions text[] NOT NULL, precautions_version int NOT NULL,
  statut text NOT NULL CHECK (statut IN ('en_cours', 'controle_requis', 'validee', 'annulee')), agent_id int NOT NULL REFERENCES utilisateurs(id),
  debut_le timestamptz NOT NULL DEFAULT now(), fin_le timestamptz, controle_par int REFERENCES utilisateurs(id), controle_le timestamptz, version int NOT NULL DEFAULT 1);
CREATE UNIQUE INDEX IF NOT EXISTS nettoyage_intervention_ouverte ON nettoyage_interventions (lit_id) WHERE statut IN ('en_cours', 'controle_requis');

-- Pathologies et symptômes FICTIFS, en démonstration seulement (décision du 6 nov. 2026) : refus du serveur ailleurs.
CREATE TABLE IF NOT EXISTS evaluations_fictives (
  id serial PRIMARY KEY, etablissement_id int NOT NULL REFERENCES etablissements(id), reference text NOT NULL,
  pathologies text, symptomes text, besoins text, precautions text[] NOT NULL DEFAULT '{}', contraintes_hebergement text, equipements text,
  statut text NOT NULL DEFAULT 'a_valider' CHECK (statut IN ('a_valider', 'validee')), auteur int REFERENCES utilisateurs(id), cree_le timestamptz NOT NULL DEFAULT now(),
  valide_par int REFERENCES utilisateurs(id), valide_le timestamptz);
CREATE INDEX IF NOT EXISTS evaluations_fictives_ref ON evaluations_fictives (etablissement_id, reference);
CREATE TABLE IF NOT EXISTS evaluations_fictives_acces (
  id serial PRIMARY KEY, evaluation_id int NOT NULL REFERENCES evaluations_fictives(id), utilisateur_id int REFERENCES utilisateurs(id), action text NOT NULL, le timestamptz NOT NULL DEFAULT now());
ALTER TABLE coordinations ADD COLUMN IF NOT EXISTS evaluation_transmise_id int REFERENCES evaluations_fictives(id);

-- Numérisation : événements saisis ou importés après vérification humaine
CREATE TABLE IF NOT EXISTS evenements_saisis (
  id serial PRIMARY KEY, etablissement_id int NOT NULL REFERENCES etablissements(id),
  type text NOT NULL CHECK (type IN ('demande_transfert', 'admission_retour', 'absence', 'communication', 'confirmation', 'tache_preparation', 'information')),
  reference text, contenu text NOT NULL, source text NOT NULL CHECK (source IN ('saisie', 'import')), statut text NOT NULL DEFAULT 'ouvert' CHECK (statut IN ('ouvert', 'traite', 'annule')),
  auteur int REFERENCES utilisateurs(id), cree_le timestamptz NOT NULL DEFAULT now(), version int NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS evenements_saisis_historique (
  id serial PRIMARY KEY, evenement_id int NOT NULL REFERENCES evenements_saisis(id), statut text NOT NULL, par int REFERENCES utilisateurs(id), le timestamptz NOT NULL DEFAULT now());
-- Portail des proches : visites et activités
CREATE TABLE IF NOT EXISTS demandes_visite (
  id serial PRIMARY KEY, etablissement_id int NOT NULL REFERENCES etablissements(id), resident_id int NOT NULL REFERENCES residents(id), contact_id int NOT NULL REFERENCES resident_contacts(id),
  souhaitee_le timestamptz NOT NULL, statut text NOT NULL DEFAULT 'demandee' CHECK (statut IN ('demandee', 'acceptee', 'refusee', 'annulee')),
  traite_par int REFERENCES utilisateurs(id), traite_le timestamptz, cree_le timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS activites_etab (
  id serial PRIMARY KEY, etablissement_id int NOT NULL REFERENCES etablissements(id), titre text NOT NULL, description text, debut_le timestamptz NOT NULL,
  publie_par int REFERENCES utilisateurs(id), actif boolean NOT NULL DEFAULT true, cree_le timestamptz NOT NULL DEFAULT now());
-- Fonctions cliniques fictives : jamais actives d'office, activées établissement par établissement, en démo seulement
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS clinique_fictive boolean NOT NULL DEFAULT false;

-- Notifications du portail : aucune donnée sur le parcours, seulement l'accès à prévenir et l'adresse de poussée de son téléphone
CREATE TABLE IF NOT EXISTS proches_abonnements_push (
  id serial PRIMARY KEY, acces_id int NOT NULL REFERENCES proches_acces(id) ON DELETE CASCADE, endpoint text NOT NULL UNIQUE, cree_le timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS proches_notifications_attente (
  acces_id int PRIMARY KEY REFERENCES proches_acces(id) ON DELETE CASCADE, cree_le timestamptz NOT NULL DEFAULT now());

-- Coordination Famille (cahier du 8 nov. 2026) : demandes en tâches, confirmations, créneaux de visite, journal de vie, réglages
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS famille_config jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE taches_etab DROP CONSTRAINT IF EXISTS taches_etab_type_check;
ALTER TABLE taches_etab ADD CONSTRAINT taches_etab_type_check CHECK (type IN ('entretien', 'preparation_chambre', 'administratif', 'transmission', 'relance', 'demande_famille', 'suivi', 'intervention'));
CREATE TABLE IF NOT EXISTS demandes_famille (
  id serial PRIMARY KEY, etablissement_id int NOT NULL REFERENCES etablissements(id), resident_id int NOT NULL REFERENCES residents(id), contact_id int NOT NULL REFERENCES resident_contacts(id),
  categorie text NOT NULL CHECK (categorie IN ('vetements', 'lunettes', 'effets_personnels', 'objet_oublie', 'rencontre', 'administratif', 'autre')), texte text NOT NULL,
  statut text NOT NULL CHECK (statut IN ('nouvelle', 'recue', 'attribuee', 'en_cours', 'attente_information', 'attente_proche', 'resolue', 'refusee', 'annulee', 'cloturee')),
  reponse text, note_interne text, tache_id int REFERENCES taches_etab(id), echeance timestamptz, relances int NOT NULL DEFAULT 0, derniere_relance_le timestamptz,
  cree_le timestamptz NOT NULL DEFAULT now(), modifie_le timestamptz NOT NULL DEFAULT now(), resolue_le timestamptz, version int NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS demandes_famille_historique (
  id serial PRIMARY KEY, demande_id int NOT NULL REFERENCES demandes_famille(id), statut text NOT NULL, par_utilisateur int REFERENCES utilisateurs(id), note text, le timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS confirmations_famille (
  id serial PRIMARY KEY, etablissement_id int NOT NULL REFERENCES etablissements(id), resident_id int NOT NULL REFERENCES residents(id), contact_id int NOT NULL REFERENCES resident_contacts(id),
  sujet text NOT NULL, explication text, echeance timestamptz, statut text NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente', 'confirmee', 'indisponible', 'precisions')),
  reponse text, vue_le timestamptz, repondu_le timestamptz, cree_par int REFERENCES utilisateurs(id), cree_le timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS visites_creneaux (
  id serial PRIMARY KEY, etablissement_id int NOT NULL REFERENCES etablissements(id), debut timestamptz NOT NULL, fin timestamptz NOT NULL, capacite int NOT NULL CHECK (capacite BETWEEN 1 AND 50),
  actif boolean NOT NULL DEFAULT true, cree_par int REFERENCES utilisateurs(id), cree_le timestamptz NOT NULL DEFAULT now());
ALTER TABLE demandes_visite ADD COLUMN IF NOT EXISTS creneau_id int REFERENCES visites_creneaux(id);
ALTER TABLE demandes_visite ADD COLUMN IF NOT EXISTS participants int NOT NULL DEFAULT 1;
CREATE TABLE IF NOT EXISTS journal_vie (
  id serial PRIMARY KEY, etablissement_id int NOT NULL REFERENCES etablissements(id), resident_id int REFERENCES residents(id), titre text NOT NULL, texte text NOT NULL,
  statut text NOT NULL DEFAULT 'brouillon' CHECK (statut IN ('brouillon', 'publie', 'retire')), auteur int REFERENCES utilisateurs(id), valide_par int REFERENCES utilisateurs(id),
  publie_le timestamptz, cree_le timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS proches_notifications_journal (
  id serial PRIMARY KEY, acces_id int NOT NULL REFERENCES proches_acces(id) ON DELETE CASCADE, statut text NOT NULL CHECK (statut IN ('envoyee', 'echec', 'adresse_retiree')), code int, le timestamptz NOT NULL DEFAULT now());
ALTER TABLE proches_acces ADD COLUMN IF NOT EXISTS notif_preferences jsonb NOT NULL DEFAULT '{}'::jsonb;
-- Un même proche peut suivre plusieurs résidents : un accès ouvert par courriel ET par résident
DROP INDEX IF EXISTS proches_acces_courriel_ouvert;
CREATE UNIQUE INDEX IF NOT EXISTS proches_acces_courriel_resident_ouvert ON proches_acces (lower(courriel), resident_id) WHERE revoque_le IS NULL;

-- ---------------------------------------------------------------- Arrimo Famille : comptes créés par les proches (10 nov. 2026)
-- Un compte ne donne accès à aucune information. Chaque lien avec un résident (proches_acces) est validé par l'établissement.
CREATE TABLE IF NOT EXISTS proches_comptes (
  id                   serial PRIMARY KEY,
  courriel             text NOT NULL,
  mot_de_passe_hash    text,
  confirme_le          timestamptz,
  confirmation_hash    text,                                -- empreinte du jeton de confirmation (jamais le jeton)
  confirmation_expire_le timestamptz,
  reinit_hash          text,
  reinit_expire_le     timestamptz,
  envois               int NOT NULL DEFAULT 0,              -- courriels envoyés dans la fenêtre en cours (limite)
  envois_depuis        timestamptz,
  echecs               int NOT NULL DEFAULT 0,
  bloque_jusqu_au      timestamptz,
  essais_code          int NOT NULL DEFAULT 0,              -- codes de rattachement erronés dans la fenêtre en cours
  essais_code_depuis   timestamptz,
  avis_accepte_le      timestamptz,
  derniere_connexion   timestamptz,
  supprime_le          timestamptz,
  cree_le              timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS proches_comptes_courriel ON proches_comptes (lower(courriel)) WHERE supprime_le IS NULL;
CREATE TABLE IF NOT EXISTS proches_comptes_sessions (
  jeton_hash           text PRIMARY KEY,
  compte_id            int NOT NULL REFERENCES proches_comptes(id),
  expire_le            timestamptz NOT NULL,
  cree_le              timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE proches_acces ADD COLUMN IF NOT EXISTS compte_id int REFERENCES proches_comptes(id);
CREATE INDEX IF NOT EXISTS proches_acces_compte ON proches_acces (compte_id) WHERE revoque_le IS NULL;
CREATE TABLE IF NOT EXISTS proches_codes_rattachement (
  id                   serial PRIMARY KEY,
  resident_id          int NOT NULL REFERENCES residents(id),
  etablissement_id     int NOT NULL REFERENCES etablissements(id),
  code_hash            text NOT NULL,                       -- empreinte seulement ; le code est remis une fois
  expire_le            timestamptz NOT NULL,
  utilise_le           timestamptz,
  cree_par             int REFERENCES utilisateurs(id),
  cree_le              timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS proches_codes_rattachement_code ON proches_codes_rattachement (etablissement_id, code_hash);
CREATE TABLE IF NOT EXISTS proches_demandes_rattachement (
  id                   serial PRIMARY KEY,
  compte_id            int NOT NULL REFERENCES proches_comptes(id),
  etablissement_id     int NOT NULL REFERENCES etablissements(id),
  proche_prenom        text NOT NULL,
  proche_nom           text NOT NULL,
  proche_telephone     text,
  resident_prenom      text NOT NULL,
  resident_nom         text NOT NULL,
  lien                 text NOT NULL CHECK (lien IN ('fille', 'fils', 'conjoint', 'soeur', 'frere', 'parent', 'petit_enfant', 'ami', 'voisin', 'tuteur', 'autre')),
  representant_legal   boolean NOT NULL DEFAULT false,
  code_id              int REFERENCES proches_codes_rattachement(id),   -- code valide fourni ; jamais révélé au proche
  consentement_declare_le timestamptz NOT NULL,
  statut               text NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente', 'acceptee', 'refusee', 'retiree', 'expiree')),
  traite_par           int REFERENCES utilisateurs(id),
  traite_le            timestamptz,
  acces_id             int REFERENCES proches_acces(id),
  cree_le              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS proches_demandes_rattachement_file ON proches_demandes_rattachement (etablissement_id, statut, cree_le);
CREATE INDEX IF NOT EXISTS proches_demandes_rattachement_compte ON proches_demandes_rattachement (compte_id, cree_le);
CREATE TABLE IF NOT EXISTS proches_consentements (
  id                   serial PRIMARY KEY,
  acces_id             int NOT NULL REFERENCES proches_acces(id),
  demande_id           int REFERENCES proches_demandes_rattachement(id),
  resident_id          int NOT NULL REFERENCES residents(id),
  etablissement_id     int NOT NULL REFERENCES etablissements(id),
  type                 text NOT NULL CHECK (type IN ('resident', 'representant_legal', 'mandataire', 'tuteur', 'curateur')),
  donne_par            text NOT NULL,
  donne_le             date NOT NULL,
  verification         text NOT NULL CHECK (verification IN ('rappel_telephonique', 'piece_identite', 'code_remis', 'autre')),
  verification_precision text,
  enregistre_par       int REFERENCES utilisateurs(id),
  cree_le              timestamptz NOT NULL DEFAULT now()
);

-- Profils de pays créés depuis SH (11 nov. 2026) : pays ISO du profil et langues ; la correspondance ARRIMO_PROFILS_PAYS reste lue en secours
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS pays_code char(2) CHECK (pays_code IS NULL OR pays_code ~ '^[A-Z]{2}$');
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS langues text[];
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS version_sh int;

-- ======================================================================
-- Arrimo Préhospitalier, phase 1 (12 nov. 2026) : organisations de secours, unités, préalertes
-- Décisions de Moustafa (docs/AUDIT_PREHOSPITALIER_2026-11-12.md, section 14) : organisations à part (ni lits ni places),
-- aucune identité ni motif libre (catégorie en liste fermée), moteurs de transfert séparés (simple lien).
-- ======================================================================
CREATE TABLE IF NOT EXISTS organisations_secours (
  id         serial PRIMARY KEY,
  code       text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9-]{2,20}$'),
  nom        text NOT NULL,
  type       text NOT NULL CHECK (type IN ('ambulancier', 'ccs')),   -- entreprise ambulancière ou centre de communication santé
  config_id  int  NOT NULL REFERENCES config_pays(id),               -- région : profil du pays (périmètre d'un CCS)
  actif      boolean NOT NULL DEFAULT true,
  cree_le    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS utilisateur_organisations (
  utilisateur_id   int NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  organisation_id  int NOT NULL REFERENCES organisations_secours(id) ON DELETE CASCADE,
  PRIMARY KEY (utilisateur_id, organisation_id)
);
CREATE TABLE IF NOT EXISTS unites_secours (
  id               serial PRIMARY KEY,
  organisation_id  int  NOT NULL REFERENCES organisations_secours(id),
  numero           text NOT NULL,          -- numéro d'unité
  plaque           text,
  actif            boolean NOT NULL DEFAULT true,
  UNIQUE (organisation_id, numero)
);
-- Positions : seulement si l'équipe l'autorise ; conservées 24 h (purge dans src/server.js)
CREATE TABLE IF NOT EXISTS positions_unites (
  id             bigserial PRIMARY KEY,
  unite_id       int NOT NULL REFERENCES unites_secours(id) ON DELETE CASCADE,
  latitude       double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude      double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  precision_m    int CHECK (precision_m IS NULL OR precision_m >= 0),
  enregistree_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS positions_unite_date ON positions_unites (unite_id, enregistree_le DESC);

CREATE SEQUENCE IF NOT EXISTS prealerte_seq;
CREATE TABLE IF NOT EXISTS prealertes (
  id                    serial PRIMARY KEY,
  numero                text NOT NULL UNIQUE,     -- PA-000001 : identifiant temporaire d'intervention, jamais une identité
  organisation_id       int  NOT NULL REFERENCES organisations_secours(id),
  unite_id              int  NOT NULL REFERENCES unites_secours(id),
  destination_id        int  NOT NULL REFERENCES etablissements(id),
  statut                text NOT NULL DEFAULT 'envoyee' CHECK (statut IN ('envoyee', 'recue', 'consultee', 'prise_en_compte', 'preparation',
                          'preparation_terminee', 'arrivee', 'cloturee', 'annulee', 'remplacee')),
  priorite              text NOT NULL CHECK (priorite IN ('immediate', 'urgente', 'non_urgente')),   -- déclarée par le professionnel
  categorie             text NOT NULL,            -- liste fermée (src/prealertes.js), jamais de texte libre
  equipage              int[] NOT NULL DEFAULT '{}',
  heure_prevue          timestamptz,
  recue_le              timestamptz,              -- confirmation technique : l'écran de l'hôpital l'a reçue
  consultee_le          timestamptz,              -- fiche ouverte par une personne de l'hôpital
  prise_en_compte_le    timestamptz,              -- confirmation humaine explicite
  prise_en_compte_par   int REFERENCES utilisateurs(id),
  preparation_le        timestamptz,
  preparation_terminee_le timestamptz,
  arrivee_signalee_le   timestamptz,              -- signalée par l'ambulance
  arrivee_confirmee_le  timestamptz,              -- l'hôpital a confirmé que c'est le bon véhicule
  remise_le             timestamptz,
  cloturee_le           timestamptz,
  remplace_id           int REFERENCES prealertes(id),   -- changement de destination : l'ancienne est conservée
  transfert_id          int REFERENCES transferts(id),   -- lien facultatif vers un transfert existant
  coordination_id       int REFERENCES coordinations(id),
  cle_idempotence       text,
  version               int  NOT NULL DEFAULT 1,
  cree_par              int  REFERENCES utilisateurs(id),
  cree_le               timestamptz NOT NULL DEFAULT now(),
  modifie_le            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organisation_id, cle_idempotence)
);
-- Une seule préalerte ouverte par unité
CREATE UNIQUE INDEX IF NOT EXISTS prealertes_unite_ouverte ON prealertes (unite_id)
  WHERE statut NOT IN ('cloturee', 'annulee', 'remplacee');
CREATE INDEX IF NOT EXISTS prealertes_destination ON prealertes (destination_id, statut);

-- Historique des préalertes : immuable, comme le journal
CREATE TABLE IF NOT EXISTS prealerte_evenements (
  id              bigserial PRIMARY KEY,
  prealerte_id    int  NOT NULL REFERENCES prealertes(id),
  type            text NOT NULL,
  detail          jsonb NOT NULL DEFAULT '{}'::jsonb,
  utilisateur_id  int  REFERENCES utilisateurs(id),
  cree_le         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS prealerte_evenements_pa ON prealerte_evenements (prealerte_id, id);
DROP TRIGGER IF EXISTS prealerte_evenements_pas_de_modif ON prealerte_evenements;
CREATE TRIGGER prealerte_evenements_pas_de_modif BEFORE UPDATE OR DELETE ON prealerte_evenements
  FOR EACH ROW EXECUTE FUNCTION journal_immuable();
DROP TRIGGER IF EXISTS prealerte_evenements_pas_de_vidage ON prealerte_evenements;
CREATE TRIGGER prealerte_evenements_pas_de_vidage BEFORE TRUNCATE ON prealerte_evenements
  FOR EACH STATEMENT EXECUTE FUNCTION journal_immuable();

-- Préhospitalier, phase 4 (12 nov. 2026) : proposition de service par OG, validée par l'hôpital (cahier, section 2.2)
-- La règle vient de l'établissement : services.attributs.categories_secours (liste de catégories) et services.attributs.secours_defaut.
ALTER TABLE prealertes ADD COLUMN IF NOT EXISTS service_propose_id int REFERENCES services(id);
ALTER TABLE prealertes ADD COLUMN IF NOT EXISTS service_justification jsonb;
ALTER TABLE prealertes ADD COLUMN IF NOT EXISTS service_statut text CHECK (service_statut IN ('a_confirmer', 'confirme', 'modifie', 'refuse', 'sans_proposition'));
ALTER TABLE prealertes ADD COLUMN IF NOT EXISTS service_confirme_id int REFERENCES services(id);
ALTER TABLE prealertes ADD COLUMN IF NOT EXISTS service_confirme_par int REFERENCES utilisateurs(id);
ALTER TABLE prealertes ADD COLUMN IF NOT EXISTS service_confirme_le timestamptz;

-- Préhospitalier, phase 5 (12 nov. 2026) : statut déclaré de l'urgence (cahier, section 9), avec source, auteur et heure.
-- Une déclaration plus ancienne que le seuil n'est jamais présentée comme actuelle (seuil initial 15 min, à valider avec les établissements).
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS urgence_statut_declare text CHECK (urgence_statut_declare IN ('ouvert', 'capacite_limitee', 'saturation', 'delestage'));
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS urgence_statut_le timestamptz;
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS urgence_statut_par int REFERENCES utilisateurs(id);
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS disponibilite_fraicheur_min int NOT NULL DEFAULT 15 CHECK (disponibilite_fraicheur_min BETWEEN 1 AND 240);

-- Liaison Établissements (cahier 3, 12 nov. 2026) : demandes de transport d'un établissement (CHSLD, RPA, RI, RTF) ou d'un hôpital
-- vers une entreprise ambulancière, rattachées à une coordination existante (hospitalisation ou retour). Parcours distinct des préalertes.
-- L'ambulance ne voit que la référence du résident (R-00000), les lieux et les informations de transport (listes fermées).
CREATE SEQUENCE IF NOT EXISTS transport_demande_seq;
CREATE TABLE IF NOT EXISTS demandes_transport (
  id                serial PRIMARY KEY,
  numero            text NOT NULL UNIQUE,                 -- DT-000001
  coordination_id   int  NOT NULL REFERENCES coordinations(id),
  organisation_id   int  NOT NULL REFERENCES organisations_secours(id),
  unite_id          int  REFERENCES unites_secours(id),
  origine_id        int  NOT NULL REFERENCES etablissements(id),
  destination_id    int  NOT NULL REFERENCES etablissements(id),
  resident_ref      text NOT NULL,
  heure_souhaitee   timestamptz,
  infos             jsonb NOT NULL DEFAULT '{}'::jsonb,   -- accessibilité, accompagnateur, langue (listes fermées de la coordination)
  statut            text NOT NULL DEFAULT 'demandee' CHECK (statut IN ('demandee', 'acceptee', 'refusee', 'en_route', 'pris_en_charge', 'arrivee', 'annulee')),
  acceptee_le       timestamptz, en_route_le timestamptz, pris_en_charge_le timestamptz, arrivee_le timestamptz,
  motif_refus       text CHECK (motif_refus IN ('aucune_unite', 'hors_territoire', 'autre')),
  cle_idempotence   text,
  version           int  NOT NULL DEFAULT 1,
  cree_par          int  REFERENCES utilisateurs(id),
  cree_le           timestamptz NOT NULL DEFAULT now(),
  modifie_le        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (origine_id, cle_idempotence)
);
CREATE UNIQUE INDEX IF NOT EXISTS demandes_transport_ouverte ON demandes_transport (coordination_id) WHERE statut IN ('demandee', 'acceptee', 'en_route', 'pris_en_charge');
CREATE TABLE IF NOT EXISTS demande_transport_evenements (
  id             bigserial PRIMARY KEY,
  demande_id     int  NOT NULL REFERENCES demandes_transport(id),
  type           text NOT NULL,
  detail         jsonb NOT NULL DEFAULT '{}'::jsonb,
  utilisateur_id int  REFERENCES utilisateurs(id),
  cree_le        timestamptz NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS demande_transport_evenements_pas_de_modif ON demande_transport_evenements;
CREATE TRIGGER demande_transport_evenements_pas_de_modif BEFORE UPDATE OR DELETE ON demande_transport_evenements
  FOR EACH ROW EXECUTE FUNCTION journal_immuable();
DROP TRIGGER IF EXISTS demande_transport_evenements_pas_de_vidage ON demande_transport_evenements;
CREATE TRIGGER demande_transport_evenements_pas_de_vidage BEFORE TRUNCATE ON demande_transport_evenements
  FOR EACH STATEMENT EXECUTE FUNCTION journal_immuable();

-- Arrimo Connect (12 nov. 2026, cahier 2, section 11) : systèmes externes des organisations de secours (répartition des CCS,
-- systèmes ambulanciers). Clé montrée une seule fois (empreinte stockée) ; secret de signature HMAC chiffré au repos.
CREATE TABLE IF NOT EXISTS connecteurs_secours (
  id                    serial PRIMARY KEY,
  organisation_id       int  NOT NULL REFERENCES organisations_secours(id),
  nom                   text NOT NULL,
  cle_hash              text NOT NULL UNIQUE,
  secret                text NOT NULL,
  actif                 boolean NOT NULL DEFAULT true,
  cree_le               timestamptz NOT NULL DEFAULT now(),
  derniere_utilisation  timestamptz
);
ALTER TABLE prealertes ADD COLUMN IF NOT EXISTS mission_externe text;          -- identifiant de mission du système partenaire, si fourni
ALTER TABLE prealertes ADD COLUMN IF NOT EXISTS connecteur_id int REFERENCES connecteurs_secours(id);

-- Scénario D (décision de Moustafa, 12 nov. 2026) : correspondance avec un dossier par un système hospitalier SIMULÉ,
-- en démonstration seulement, parmi les fiches fictives (src/patients.js). Identité visible par l'hôpital seulement ;
-- jamais dans le journal, les notifications, ni pour l'ambulance ou le CCS.
ALTER TABLE prealertes ADD COLUMN IF NOT EXISTS correspondance_statut text CHECK (correspondance_statut IN ('confirmee', 'incertaine', 'aucune'));
ALTER TABLE prealertes ADD COLUMN IF NOT EXISTS correspondance_patient_id int REFERENCES patients(id);
ALTER TABLE prealertes ADD COLUMN IF NOT EXISTS correspondance_candidats int[];
ALTER TABLE prealertes ADD COLUMN IF NOT EXISTS correspondance_le timestamptz;
ALTER TABLE prealertes ADD COLUMN IF NOT EXISTS correspondance_par int REFERENCES utilisateurs(id);

-- Organisations de secours (décision de Moustafa, 12 nov. 2026) : un seul modèle ; le TYPE dit ce qu'est l'organisation,
-- les PROFILS activés (depuis SH) disent ce qu'elle fait dans Arrimo : CCS (répartition, vue régionale) et/ou Ambulance (unités, préalertes).
-- Urgences-santé : les deux profils sur la même organisation. Mêmes écrans, même API (Arrimo Connect v1).
ALTER TABLE organisations_secours DROP CONSTRAINT IF EXISTS organisations_secours_type_check;
ALTER TABLE organisations_secours ADD CONSTRAINT organisations_secours_type_check
  CHECK (type IN ('ccs', 'ambulancier', 'urgences_sante', 'premiers_repondants', 'transport_adapte', 'prestataire', 'mah'));
ALTER TABLE organisations_secours ADD COLUMN IF NOT EXISTS profils text[];
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'organisations_secours_profils_check') THEN
    ALTER TABLE organisations_secours ADD CONSTRAINT organisations_secours_profils_check CHECK (profils <@ ARRAY['ccs', 'ambulance', 'visites', 'mah']::text[]);
  END IF;
END $$;
-- Organisations créées avant les profils (profils NULL seulement) : profil déduit du type. Un profil retiré par un administrateur
-- ('{}') n'est jamais réactivé par une reprise du schéma.
UPDATE organisations_secours SET profils = CASE type WHEN 'ccs' THEN ARRAY['ccs'] WHEN 'ambulancier' THEN ARRAY['ambulance'] WHEN 'urgences_sante' THEN ARRAY['ccs', 'ambulance'] ELSE ARRAY[]::text[] END
  WHERE profils IS NULL;
ALTER TABLE organisations_secours ALTER COLUMN profils SET DEFAULT '{}';
ALTER TABLE organisations_secours ALTER COLUMN profils SET NOT NULL;

-- Remise des secrets (exigence permanente de Moustafa, 12 nov. 2026) : clés et secrets de connexion générés sur le serveur et
-- jamais affichés (administration, SH, journal) ; remis une seule fois par un lien à usage unique, valable 24 h, envoyé au contact
-- technique du client. Contenu chiffré au repos, effacé dès qu'il est récupéré ou expiré.
CREATE TABLE IF NOT EXISTS remises_secrets (
  id             serial PRIMARY KEY,
  genre          text NOT NULL CHECK (genre IN ('connect', 'adt')),
  ref_id         int  NOT NULL,
  jeton_hash     text NOT NULL UNIQUE,
  contenu        text,                     -- chiffré ; NULL une fois récupéré ou expiré
  destinataire   text NOT NULL,
  envoyee        boolean NOT NULL DEFAULT false,
  expire_le      timestamptz NOT NULL,
  recupere_le    timestamptz,
  cree_par       int REFERENCES utilisateurs(id),
  cree_le        timestamptz NOT NULL DEFAULT now()
);

-- Démo et terrain : une préalerte peut prolonger une demande de transport (résident d'un établissement) ; simple lien, parcours distincts
ALTER TABLE prealertes ADD COLUMN IF NOT EXISTS demande_transport_id int REFERENCES demandes_transport(id);

-- Connexions des logiciels externes, client par client (exigence permanente de Moustafa, 12 nov. 2026) : activées depuis SH,
-- droits limités aux données du client, désactivables, journalisées ; secrets remis au contact technique, jamais affichés.
-- Aucun port ouvert : tout passe par HTTPS (443). Portées d'un connecteur d'établissement : adt (JSON), hl7v2 (messages bruts), fhir (lecture R4).
ALTER TABLE connecteurs ADD COLUMN IF NOT EXISTS portees text[] NOT NULL DEFAULT ARRAY['adt'];
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'connecteurs_portees_check') THEN
    ALTER TABLE connecteurs ADD CONSTRAINT connecteurs_portees_check CHECK (portees <@ ARRAY['adt', 'hl7v2', 'fhir', 'mah']::text[]);
  END IF;
END $$;
-- Webhooks sortants signés (HMAC-SHA256) : file d'envoi, nouvelles tentatives, abandon visible en supervision (file d'échec)
CREATE TABLE IF NOT EXISTS webhooks (
  id                serial PRIMARY KEY,
  etablissement_id  int REFERENCES etablissements(id),
  organisation_id   int REFERENCES organisations_secours(id),
  nom               text NOT NULL,
  url               text NOT NULL,
  secret            text NOT NULL,                 -- chiffré au repos, remis une seule fois
  evenements        text[] NOT NULL,
  actif             boolean NOT NULL DEFAULT true,
  cree_le           timestamptz NOT NULL DEFAULT now(),
  CHECK ((etablissement_id IS NULL) <> (organisation_id IS NULL))
);
CREATE TABLE IF NOT EXISTS webhook_livraisons (
  id               bigserial PRIMARY KEY,
  webhook_id       int NOT NULL REFERENCES webhooks(id),
  evenement        text NOT NULL,
  charge           jsonb NOT NULL,
  statut           text NOT NULL DEFAULT 'a_envoyer' CHECK (statut IN ('a_envoyer', 'envoyee', 'abandonnee')),
  tentatives       int NOT NULL DEFAULT 0,
  prochain_essai   timestamptz NOT NULL DEFAULT now(),
  derniere_erreur  text,
  cree_le          timestamptz NOT NULL DEFAULT now(),
  envoyee_le       timestamptz
);
CREATE INDEX IF NOT EXISTS webhook_livraisons_dues ON webhook_livraisons (prochain_essai) WHERE statut = 'a_envoyer';
ALTER TABLE remises_secrets DROP CONSTRAINT IF EXISTS remises_secrets_genre_check;
ALTER TABLE remises_secrets ADD CONSTRAINT remises_secrets_genre_check CHECK (genre IN ('connect', 'adt', 'webhook'));

-- État des véhicules (décision de Moustafa, 13 nov. 2026) : le CCS voit l'état de ses ambulances, sans attribution ni répartition
-- dans Arrimo. L'équipage le change en un geste ; il passe seul à « Transport vers l'hôpital » à l'envoi d'une préalerte et à
-- « À l'hôpital » à l'arrivée confirmée par l'hôpital. Nouvelles tables seulement : aucune table existante n'est modifiée.
CREATE TABLE IF NOT EXISTS etats_vehicules (
  unite_id        int PRIMARY KEY REFERENCES unites_secours(id) ON DELETE CASCADE,
  etat            text NOT NULL CHECK (etat IN ('disponible', 'en_route', 'sur_place', 'transport_hopital', 'a_l_hopital', 'hors_service')),
  destination_id  int REFERENCES etablissements(id),
  source          text NOT NULL DEFAULT 'equipage' CHECK (source IN ('equipage', 'prealerte', 'arrivee_confirmee')),
  version         int NOT NULL DEFAULT 1,
  modifie_par     int REFERENCES utilisateurs(id),
  modifie_le      timestamptz NOT NULL DEFAULT now()
);
-- Historique des états : immuable, comme le journal
CREATE TABLE IF NOT EXISTS etat_vehicule_evenements (
  id              bigserial PRIMARY KEY,
  unite_id        int NOT NULL REFERENCES unites_secours(id),
  etat            text NOT NULL,
  destination_id  int REFERENCES etablissements(id),
  source          text NOT NULL,
  utilisateur_id  int REFERENCES utilisateurs(id),
  cree_le         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS etat_vehicule_evenements_unite ON etat_vehicule_evenements (unite_id, id);
-- 16 nov. 2026 : l'état suit aussi les étapes du transport et revient à « Disponible » à la remise (rejouable)
ALTER TABLE etats_vehicules DROP CONSTRAINT IF EXISTS etats_vehicules_source_check;
ALTER TABLE etats_vehicules ADD CONSTRAINT etats_vehicules_source_check
  CHECK (source IN ('equipage', 'prealerte', 'arrivee_confirmee', 'transport', 'transport_termine', 'remise', 'mission_ccs'));
-- Mission proposée par le CCS (16 nov. 2026) : « Arrimo transmet, le CCS décide » ; l'équipage accepte ou refuse.
-- Lieu = adresse ou repère, jamais un nom ; aucune donnée clinique (priorité et catégorie en listes fermées).
CREATE SEQUENCE IF NOT EXISTS mission_ccs_seq;
CREATE TABLE IF NOT EXISTS missions_ccs (
  id                  serial PRIMARY KEY,
  numero              text NOT NULL UNIQUE,
  unite_id            int  NOT NULL REFERENCES unites_secours(id),
  organisation_ccs_id int  REFERENCES organisations_secours(id),
  lieu                text NOT NULL CHECK (length(lieu) BETWEEN 1 AND 120),
  priorite            text NOT NULL CHECK (priorite IN ('immediate', 'urgente', 'non_urgente')),
  categorie           text NOT NULL,
  statut              text NOT NULL DEFAULT 'proposee' CHECK (statut IN ('proposee', 'acceptee', 'refusee', 'sur_place', 'terminee', 'annulee')),
  motif_refus         text CHECK (motif_refus IN ('deja_en_mission', 'hors_secteur', 'equipage_indisponible', 'autre')),
  version             int  NOT NULL DEFAULT 1,
  cree_par            int  REFERENCES utilisateurs(id),
  cree_le             timestamptz NOT NULL DEFAULT now(),
  modifie_le          timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS missions_ccs_une_ouverte ON missions_ccs (unite_id) WHERE statut IN ('proposee', 'acceptee', 'sur_place');
CREATE TABLE IF NOT EXISTS mission_ccs_evenements (
  id             bigserial PRIMARY KEY,
  mission_id     int  NOT NULL REFERENCES missions_ccs(id),
  statut         text NOT NULL,
  detail         text,
  utilisateur_id int  REFERENCES utilisateurs(id),
  cree_le        timestamptz NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS mission_ccs_evenements_pas_de_modif ON mission_ccs_evenements;
CREATE TRIGGER mission_ccs_evenements_pas_de_modif BEFORE UPDATE OR DELETE ON mission_ccs_evenements
  FOR EACH ROW EXECUTE FUNCTION journal_immuable();
DROP TRIGGER IF EXISTS etat_vehicule_evenements_pas_de_modif ON etat_vehicule_evenements;
CREATE TRIGGER etat_vehicule_evenements_pas_de_modif BEFORE UPDATE OR DELETE ON etat_vehicule_evenements
  FOR EACH ROW EXECUTE FUNCTION journal_immuable();
DROP TRIGGER IF EXISTS etat_vehicule_evenements_pas_de_vidage ON etat_vehicule_evenements;
CREATE TRIGGER etat_vehicule_evenements_pas_de_vidage BEFORE TRUNCATE ON etat_vehicule_evenements
  FOR EACH STATEMENT EXECUTE FUNCTION journal_immuable();

-- Demande de transport d'un établissement d'hébergement (13 nov. 2026) : type d'urgence (liste fermée des préalertes) et hôpital
-- souhaité, à titre d'information seulement. La destination reste décidée par l'équipage et les protocoles : Arrimo informe.
CREATE TABLE IF NOT EXISTS demande_transport_preferences (
  demande_id          int PRIMARY KEY REFERENCES demandes_transport(id),
  categorie           text CHECK (categorie IS NULL OR categorie IN ('medicale', 'traumatologie', 'cardiaque', 'neurologique', 'respiratoire',
                        'pediatrique', 'obstetrique', 'sante_mentale', 'autre')),
  hopital_prefere_id  int REFERENCES etablissements(id),
  cree_le             timestamptz NOT NULL DEFAULT now()
);

-- Heure d'arrivée calculée (13 nov. 2026) : recalculée par le routeur (OSRM) à chaque position transmise par l'équipage
-- (changement d'état, préalerte, « Actualiser », environ chaque minute pendant le transport). Positions conservées 24 h.
CREATE TABLE IF NOT EXISTS eta_prealertes (
  prealerte_id  int PRIMARY KEY REFERENCES prealertes(id),
  minutes       int CHECK (minutes IS NULL OR minutes >= 0),
  distance_km   numeric(7,1) CHECK (distance_km IS NULL OR distance_km >= 0),
  source        text NOT NULL CHECK (source IN ('osrm', 'vol_oiseau')),
  position_le   timestamptz NOT NULL,
  calcule_le    timestamptz NOT NULL DEFAULT now()
);

-- Parcours final du préhospitalier (décision de Moustafa, 13 nov. 2026) : demande de réservation de civière, confirmation rapide
-- de l'hôpital qui ne bloque JAMAIS un transport, civière réservée, arrivée sur la civière réservée. Nouvelles tables seulement.
-- Confirmation rapide : 60 s par défaut (ARRIMO_SECOURS_DELAI_REPONSE_S) ; sans réponse = acceptée ; priorité immédiate = hôpital averti, aucune attente.
CREATE TABLE IF NOT EXISTS prealerte_confirmations (
  prealerte_id      int PRIMARY KEY REFERENCES prealertes(id),
  statut            text NOT NULL CHECK (statut IN ('en_attente', 'acceptee', 'reorientee', 'sans_reponse', 'avertie')),
  delai_s           int  NOT NULL CHECK (delai_s BETWEEN 0 AND 600),
  echeance          timestamptz NOT NULL,
  motif             text CHECK (motif IS NULL OR motif IN ('delestage', 'scanner_indisponible', 'service_ferme', 'autre')),
  repondu_le        timestamptz,
  repondu_par       int REFERENCES utilisateurs(id),
  delai_reponse_s   int,
  cree_le           timestamptz NOT NULL DEFAULT now()
);
-- Civière réservée pour une préalerte : la civière reste « libre » dans son état, mais ne peut être donnée à un autre patient
-- (refus dans src/regles.js) et n'est plus comptée comme libre. Installation du patient à l'arrivée, puis admission en lit.
CREATE TABLE IF NOT EXISTS reservations_civieres (
  prealerte_id   int PRIMARY KEY REFERENCES prealertes(id),
  etablissement_id int NOT NULL REFERENCES etablissements(id),
  civiere_id     int REFERENCES civieres(id),
  statut         text NOT NULL CHECK (statut IN ('reservee', 'sans_civiere', 'installee', 'liberee')),
  reservee_le    timestamptz NOT NULL DEFAULT now(),
  installee_le   timestamptz,
  liberee_le     timestamptz,
  version        int NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS reservations_civiere_active ON reservations_civieres (civiere_id) WHERE statut = 'reservee';
-- Profil minimal transmis à l'hôpital (démonstration seulement, décision du 6 nov. 2026) : listes fermées, jamais de nom ni de texte libre ;
-- jamais dans le journal, les notifications, ni pour l'entretien.
CREATE TABLE IF NOT EXISTS prealerte_profils (
  prealerte_id  int PRIMARY KEY REFERENCES prealertes(id),
  tranche_age   text CHECK (tranche_age IS NULL OR tranche_age IN ('0-17', '18-39', '40-64', '65-79', '80+')),
  sexe          text CHECK (sexe IS NULL OR sexe IN ('F', 'M', 'X')),
  signes        text[] NOT NULL DEFAULT '{}',
  cree_le       timestamptz NOT NULL DEFAULT now()
);

-- =====================================================================================================
-- Parcours NSA vers l'hébergement, lot A (17 nov. 2026, cahier docs/cahier-nsa-hebergement.md)
-- Épisode NSA par patient : date de début saisie par l'équipe, orientation élargie, place transitoire, historique.
-- Besoins en catégories fermées (aucun diagnostic, aucun texte libre clinique) : jamais dans le journal ni les notifications.
-- lits.nsa_depuis / lits.nsa_orientation restent l'état courant (vues, indicateurs) ; l'épisode suit, par déclencheur.
-- =====================================================================================================
-- Orientation élargie : « chsld » reste le code du CHSLD public (aucune donnée à convertir)
ALTER TABLE lits DROP CONSTRAINT IF EXISTS lits_nsa_orientation_check;
ALTER TABLE lits ADD CONSTRAINT lits_nsa_orientation_check CHECK (nsa_orientation IN ('chsld', 'chsld_prive_conventionne', 'chsld_prive', 'ri', 'rtf', 'rpa',
  'maison_aines', 'domicile', 'readaptation', 'palliatif', 'autre'));

CREATE TABLE IF NOT EXISTS nsa_episodes (
  id                 serial PRIMARY KEY,
  etablissement_id   int  NOT NULL REFERENCES etablissements(id),
  lit_id             int  NOT NULL REFERENCES lits(id),
  patient_ref        text,
  debut_le           timestamptz NOT NULL,
  orientation        text,
  transitoire        boolean NOT NULL DEFAULT false,   -- l'équipe accepte une place transitoire en attendant la place permanente
  statut             text NOT NULL DEFAULT 'actif' CHECK (statut IN ('actif', 'retire', 'parti')),
  declare_par        int REFERENCES utilisateurs(id),
  fin_le             timestamptz,
  version            int  NOT NULL DEFAULT 1,
  cree_le            timestamptz NOT NULL DEFAULT now(),
  modifie_le         timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS nsa_episodes_lit_actif ON nsa_episodes (lit_id) WHERE statut = 'actif';
CREATE INDEX IF NOT EXISTS nsa_episodes_etab ON nsa_episodes (etablissement_id, statut);

-- Historique des orientations décidées par l'équipe (qui, quand) ; codes seulement
CREATE TABLE IF NOT EXISTS nsa_orientations (
  id                 bigserial PRIMARY KEY,
  episode_id         int  NOT NULL REFERENCES nsa_episodes(id),
  orientation        text,
  transitoire        boolean NOT NULL DEFAULT false,
  par                int REFERENCES utilisateurs(id),
  le                 timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nsa_orientations_episode ON nsa_orientations (episode_id, le);

-- Besoins en catégories (Loi 25 : renseignements de santé minimaux, inscrits à l'EFVP) ; accès : équipe et coordination de l'hôpital
CREATE TABLE IF NOT EXISTS nsa_besoins (
  episode_id         int PRIMARY KEY REFERENCES nsa_episodes(id),
  codes              text[] NOT NULL DEFAULT '{}' CHECK (codes <@ ARRAY['marchette', 'fauteuil', 'leve_personne', 'unite_securisee', 'oxygene', 'soins_particuliers']::text[]),
  chambre_sexe       text NOT NULL DEFAULT 'indifferent' CHECK (chambre_sexe IN ('indifferent', 'F', 'M')),
  langue             text CHECK (langue IS NULL OR langue IN ('fr', 'en', 'autre')),
  municipalite_famille text CHECK (municipalite_famille IS NULL OR char_length(municipalite_famille) BETWEEN 2 AND 80),
  preferences        int[] NOT NULL DEFAULT '{}' CHECK (cardinality(preferences) <= 3),
  version            int  NOT NULL DEFAULT 1,
  modifie_par        int REFERENCES utilisateurs(id),
  modifie_le         timestamptz NOT NULL DEFAULT now()
);

-- L'épisode suit le lit : ouvert quand le lit devient NSA, synchronisé (début, orientation), fermé quand le statut est retiré
-- (« retire ») ou que le patient quitte le lit (« parti », via regles.js). Couvre aussi les scripts de démonstration.
CREATE OR REPLACE FUNCTION nsa_episode_suivre() RETURNS trigger AS $$
BEGIN
  IF NEW.nsa_depuis IS NOT NULL THEN
    UPDATE nsa_episodes SET debut_le = NEW.nsa_depuis, orientation = NEW.nsa_orientation, patient_ref = NEW.patient_ref, modifie_le = now()
     WHERE lit_id = NEW.id AND statut = 'actif'
       AND (debut_le, orientation, patient_ref) IS DISTINCT FROM (NEW.nsa_depuis, NEW.nsa_orientation, NEW.patient_ref);
    IF NOT EXISTS (SELECT 1 FROM nsa_episodes WHERE lit_id = NEW.id AND statut = 'actif') THEN
      INSERT INTO nsa_episodes (etablissement_id, lit_id, patient_ref, debut_le, orientation) VALUES (NEW.etablissement_id, NEW.id, NEW.patient_ref, NEW.nsa_depuis, NEW.nsa_orientation);
    END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.nsa_depuis IS NOT NULL THEN
    UPDATE nsa_episodes SET statut = CASE WHEN NEW.etat = 'occupe' THEN 'retire' ELSE 'parti' END, fin_le = now(), version = version + 1, modifie_le = now()
     WHERE lit_id = NEW.id AND statut = 'actif';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS lits_nsa_episode ON lits;
CREATE TRIGGER lits_nsa_episode AFTER INSERT OR UPDATE OF nsa_depuis, nsa_orientation, patient_ref, etat ON lits
  FOR EACH ROW EXECUTE FUNCTION nsa_episode_suivre();
-- Reprise des lits déjà NSA (rejouable : seulement ceux sans épisode actif)
INSERT INTO nsa_episodes (etablissement_id, lit_id, patient_ref, debut_le, orientation)
SELECT l.etablissement_id, l.id, l.patient_ref, l.nsa_depuis, l.nsa_orientation FROM lits l
 WHERE l.nsa_depuis IS NOT NULL AND NOT EXISTS (SELECT 1 FROM nsa_episodes e WHERE e.lit_id = l.id AND e.statut = 'actif');

-- =====================================================================================================
-- Parcours NSA vers l'hébergement, lot B (17 nov. 2026) : capacités déclarées par les ressources, places à venir,
-- poids du classement réglables par établissement. Arrimo propose des places compatibles et explique pourquoi ; l'équipe choisit.
-- Aucune donnée de patient dans ces tables.
-- =====================================================================================================
CREATE TABLE IF NOT EXISTS ressource_profils (
  etablissement_id   int PRIMARY KEY REFERENCES etablissements(id),
  statut_ressource   text NOT NULL DEFAULT 'public' CHECK (statut_ressource IN ('public', 'conventionne', 'prive')),
  circuit            text NOT NULL DEFAULT 'mecanisme_acces' CHECK (circuit IN ('mecanisme_acces', 'direct')),
  capacites          text[] NOT NULL DEFAULT '{}' CHECK (capacites <@ ARRAY['marchette', 'fauteuil', 'leve_personne', 'unite_securisee', 'oxygene', 'soins_particuliers']::text[]),
  sexes              text NOT NULL DEFAULT 'mixte' CHECK (sexes IN ('mixte', 'F', 'M')),
  langues            text[] NOT NULL DEFAULT '{fr}' CHECK (langues <@ ARRAY['fr', 'en', 'autre']::text[]),
  delai_admission_jours int NOT NULL DEFAULT 0 CHECK (delai_admission_jours BETWEEN 0 AND 90),
  accepte_transitoire boolean NOT NULL DEFAULT false,
  version            int NOT NULL DEFAULT 1,
  modifie_par        int REFERENCES utilisateurs(id),
  modifie_le         timestamptz NOT NULL DEFAULT now()
);

-- Places qui vont se libérer (départ prévu), déclarées par la ressource ; sans identité ni motif clinique.
-- Ignorées automatiquement le lendemain de la date prévue si elles n'ont pas été mises à jour.
CREATE TABLE IF NOT EXISTS places_a_venir (
  id                 serial PRIMARY KEY,
  etablissement_id   int NOT NULL REFERENCES etablissements(id),
  lit_id             int REFERENCES lits(id),
  date_prevue        date NOT NULL,
  certitude          text NOT NULL DEFAULT 'probable' CHECK (certitude IN ('confirmee', 'probable')),
  statut             text NOT NULL DEFAULT 'ouverte' CHECK (statut IN ('ouverte', 'liberee', 'annulee')),
  version            int NOT NULL DEFAULT 1,
  cree_par           int REFERENCES utilisateurs(id),
  cree_le            timestamptz NOT NULL DEFAULT now(),
  modifie_le         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS places_a_venir_etab ON places_a_venir (etablissement_id, statut, date_prevue);

-- Poids du classement des places (total 100, contrôlé), par établissement demandeur ; absent = barème par défaut
CREATE TABLE IF NOT EXISTS nsa_poids (
  etablissement_id   int PRIMARY KEY REFERENCES etablissements(id),
  preference         int NOT NULL CHECK (preference BETWEEN 0 AND 100),
  proximite          int NOT NULL CHECK (proximite BETWEEN 0 AND 100),
  delai              int NOT NULL CHECK (delai BETWEEN 0 AND 100),
  langue             int NOT NULL CHECK (langue BETWEEN 0 AND 100),
  reactivite         int NOT NULL CHECK (reactivite BETWEEN 0 AND 100),
  penalite_refus     int NOT NULL DEFAULT 10 CHECK (penalite_refus BETWEEN 0 AND 50),
  horizon_jours      int NOT NULL DEFAULT 14 CHECK (horizon_jours BETWEEN 1 AND 60),
  version            int NOT NULL DEFAULT 1,
  modifie_par        int REFERENCES utilisateurs(id),
  modifie_le         timestamptz NOT NULL DEFAULT now(),
  CHECK (preference + proximite + delai + langue + reactivite = 100)
);

-- =====================================================================================================
-- Parcours NSA vers l'hébergement, lots C et D (17 nov. 2026) : boucle complète d'une demande venue d'un hôpital.
-- La ressource répond (délai mesuré à partir des étapes) ou refuse avec un motif fermé (jamais de texte libre clinique) ; l'hôpital confirme la place
-- avec l'usager ou la famille et organise le départ (date, heure, transport, documents, famille avisée) ; le lit passe « à libérer ».
-- =====================================================================================================
ALTER TABLE demandes_hebergement ADD COLUMN IF NOT EXISTS motif_refus_code text;
DO $$ BEGIN
  ALTER TABLE demandes_hebergement ADD CONSTRAINT demandes_hebergement_motif_refus CHECK (motif_refus_code IS NULL OR motif_refus_code IN
    ('capacite_insuffisante', 'besoin_non_couvert', 'place_plus_disponible', 'dossier_incomplet', 'choix_usager', 'autre'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE demandes_hebergement ADD COLUMN IF NOT EXISTS transitoire boolean NOT NULL DEFAULT false;
ALTER TABLE demandes_hebergement ADD COLUMN IF NOT EXISTS acceptation_equipe_le timestamptz;   -- place confirmée par l'équipe avec l'usager ou la famille
ALTER TABLE demandes_hebergement ADD COLUMN IF NOT EXISTS acceptation_equipe_par int REFERENCES utilisateurs(id);
ALTER TABLE demandes_hebergement ADD COLUMN IF NOT EXISTS depart_prevu_le timestamptz;
ALTER TABLE demandes_hebergement ADD COLUMN IF NOT EXISTS transport_mode text;
DO $$ BEGIN
  ALTER TABLE demandes_hebergement ADD CONSTRAINT demandes_hebergement_transport_mode CHECK (transport_mode IS NULL OR transport_mode IN ('ambulance', 'transport_adapte', 'famille', 'autre'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE demandes_hebergement ADD COLUMN IF NOT EXISTS documents_transmis text[] NOT NULL DEFAULT '{}';
ALTER TABLE demandes_hebergement ADD COLUMN IF NOT EXISTS famille_avisee_le timestamptz;

-- Moteur commun, lot 0 (19 nov. 2026) : identique à db/migrations/20261119-moteur-commun.sql
-- B.1 Régions (code pays-région, ex. CA-QC-06), groupes de ressources, directions régionales
CREATE TABLE IF NOT EXISTS regions (
  id        serial PRIMARY KEY,
  code      text NOT NULL UNIQUE CHECK (code ~ '^[A-Z]{2}(-[A-Z0-9]{1,6}){1,3}$'),
  nom       text NOT NULL,
  nom_en    text NOT NULL,
  pays      text NOT NULL CHECK (pays ~ '^[A-Z]{2}$')
);
INSERT INTO regions (code, nom, nom_en, pays) VALUES
  ('CA-QC-01', 'Bas-Saint-Laurent', 'Bas-Saint-Laurent', 'CA'), ('CA-QC-02', 'Saguenay–Lac-Saint-Jean', 'Saguenay–Lac-Saint-Jean', 'CA'),
  ('CA-QC-03', 'Capitale-Nationale', 'Capitale-Nationale', 'CA'), ('CA-QC-04', 'Mauricie et Centre-du-Québec', 'Mauricie and Centre-du-Québec', 'CA'),
  ('CA-QC-05', 'Estrie', 'Estrie', 'CA'), ('CA-QC-06', 'Montréal', 'Montréal', 'CA'), ('CA-QC-07', 'Outaouais', 'Outaouais', 'CA'),
  ('CA-QC-08', 'Abitibi-Témiscamingue', 'Abitibi-Témiscamingue', 'CA'), ('CA-QC-09', 'Côte-Nord', 'Côte-Nord', 'CA'),
  ('CA-QC-10', 'Nord-du-Québec', 'Nord-du-Québec', 'CA'), ('CA-QC-11', 'Gaspésie–Îles-de-la-Madeleine', 'Gaspésie–Îles-de-la-Madeleine', 'CA'),
  ('CA-QC-12', 'Chaudière-Appalaches', 'Chaudière-Appalaches', 'CA'), ('CA-QC-13', 'Laval', 'Laval', 'CA'), ('CA-QC-14', 'Lanaudière', 'Lanaudière', 'CA'),
  ('CA-QC-15', 'Laurentides', 'Laurentides', 'CA'), ('CA-QC-16', 'Montérégie', 'Montérégie', 'CA'), ('CA-QC-17', 'Nunavik', 'Nunavik', 'CA'),
  ('CA-QC-18', 'Terres-Cries-de-la-Baie-James', 'Eeyou Istchee James Bay (Cree territory)', 'CA')
ON CONFLICT (code) DO NOTHING;
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS region_id int REFERENCES regions(id);
ALTER TABLE organisations_secours ADD COLUMN IF NOT EXISTS region_id int REFERENCES regions(id);
CREATE TABLE IF NOT EXISTS groupes_ressources (
  id         serial PRIMARY KEY,
  code       text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9-]{2,20}$'),
  nom        text NOT NULL,
  region_id  int REFERENCES regions(id),
  cree_le    timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS groupe_id int REFERENCES groupes_ressources(id);
-- Ressources sans chambres saisies (HAD, santé mentale) : capacité déclarée en nombre
ALTER TABLE ressource_profils ADD COLUMN IF NOT EXISTS places_declarees int CHECK (places_declarees IS NULL OR places_declarees BETWEEN 0 AND 5000);
ALTER TABLE ressource_profils ADD COLUMN IF NOT EXISTS places_libres_declarees int CHECK (places_libres_declarees IS NULL OR places_libres_declarees >= 0);
CREATE TABLE IF NOT EXISTS directions_regionales (
  id         serial PRIMARY KEY,
  code       text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9-]{2,20}$'),
  nom        text NOT NULL,
  region_id  int NOT NULL REFERENCES regions(id),
  actif      boolean NOT NULL DEFAULT true,
  cree_le    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS utilisateur_directions (
  utilisateur_id  int NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  direction_id    int NOT NULL REFERENCES directions_regionales(id) ON DELETE CASCADE,
  PRIMARY KEY (utilisateur_id, direction_id)
);
ALTER TABLE utilisateurs DROP CONSTRAINT IF EXISTS utilisateurs_role_check;
ALTER TABLE utilisateurs ADD CONSTRAINT utilisateurs_role_check
  CHECK (role IN ('coordonnateur', 'gestionnaire', 'entretien', 'admin_etab', 'equipe_soins', 'paramedic', 'superviseur_secours', 'repartiteur', 'direction_regionale', 'intervenant'));
-- Langue de l'établissement (notifications et courriels quand le destinataire n'a pas choisi)
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS langue text NOT NULL DEFAULT 'fr' CHECK (langue IN ('fr', 'en'));

-- B.4 Transport : type de véhicule, transporteurs adaptés et prestataires, états « en préparation » et « désinfection »
ALTER TABLE organisations_secours DROP CONSTRAINT IF EXISTS organisations_secours_type_check;
ALTER TABLE organisations_secours ADD CONSTRAINT organisations_secours_type_check
  CHECK (type IN ('ccs', 'ambulancier', 'urgences_sante', 'premiers_repondants', 'transport_adapte', 'prestataire', 'mah'));
ALTER TABLE unites_secours ADD COLUMN IF NOT EXISTS type_vehicule text NOT NULL DEFAULT 'ambulance'
  CHECK (type_vehicule IN ('ambulance', 'avion', 'transport_adapte', 'autre'));
ALTER TABLE etats_vehicules DROP CONSTRAINT IF EXISTS etats_vehicules_etat_check;
ALTER TABLE etats_vehicules ADD CONSTRAINT etats_vehicules_etat_check
  CHECK (etat IN ('disponible', 'en_route', 'sur_place', 'transport_hopital', 'a_l_hopital', 'hors_service', 'en_preparation', 'desinfection'));

-- B.2 Transferts : motif de refus fermé déjà en place (transferts.motif_refus_code, codes pas_de_lit, pas_de_personnel, plateau_technique, autre)

-- B.5 Horloge : une ligne par heure marquée, immuable ; une correction est une nouvelle ligne (auteur + motif fermé)
CREATE TABLE IF NOT EXISTS horodatages (
  id                bigserial PRIMARY KEY,
  objet             text NOT NULL CHECK (objet IN ('prealerte', 'transfert', 'demande_transport', 'demande_hebergement', 'mission_ccs', 'passage_chrono', 'coordination')),
  objet_id          int  NOT NULL,
  etape             text NOT NULL CHECK (etape IN ('H11', 'H12', 'H13', 'H14', 'H15', 'demande', 'decision', 'depart', 'arrivee', 'prise_en_charge', 'remise', 'reception')),
  heure             timestamptz NOT NULL,       -- heure de l'événement (position, clic), pas de la réception
  source            text NOT NULL CHECK (source IN ('position', 'clic', 'connecteur', 'correction', 'systeme')),
  auteur_id         int REFERENCES utilisateurs(id),
  motif_correction  text CHECK (motif_correction IS NULL OR motif_correction IN ('oubli', 'erreur_saisie', 'position_imprecise', 'panne_reseau', 'autre')),
  remplace_id       bigint REFERENCES horodatages(id),
  heure_detectee    timestamptz,                -- heure détectée par la position, gardée à côté d'une heure saisie (contrôle des écarts)
  enregistre_le     timestamptz NOT NULL DEFAULT now(),
  CHECK ((source = 'correction') = (motif_correction IS NOT NULL)),
  CHECK (source <> 'correction' OR auteur_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS horodatages_objet ON horodatages (objet, objet_id, etape, id DESC);
DROP TRIGGER IF EXISTS horodatages_pas_de_modif ON horodatages;
CREATE TRIGGER horodatages_pas_de_modif BEFORE UPDATE OR DELETE ON horodatages FOR EACH ROW EXECUTE FUNCTION journal_immuable();
DROP TRIGGER IF EXISTS horodatages_pas_de_vidage ON horodatages;
CREATE TRIGGER horodatages_pas_de_vidage BEFORE TRUNCATE ON horodatages FOR EACH STATEMENT EXECUTE FUNCTION journal_immuable();
CREATE OR REPLACE VIEW v_horodatages_courants AS
  SELECT DISTINCT ON (objet, objet_id, etape) * FROM horodatages ORDER BY objet, objet_id, etape, id DESC;

-- B.2 Demandes : délai de réponse attendu par circuit (réglable), vue de lecture commune des 5 circuits (aucune fusion)
CREATE TABLE IF NOT EXISTS delais_reponse (
  circuit   text PRIMARY KEY CHECK (circuit IN ('transfert', 'transfert_urgent', 'hebergement', 'transport', 'prealerte', 'mission_ccs')),
  minutes   int NOT NULL CHECK (minutes BETWEEN 1 AND 20160)
);
INSERT INTO delais_reponse VALUES ('transfert', 120), ('transfert_urgent', 30), ('hebergement', 4320), ('transport', 60), ('prealerte', 10), ('mission_ccs', 5)
ON CONFLICT (circuit) DO NOTHING;
CREATE OR REPLACE VIEW v_demandes AS
SELECT x.*, x.cree_le + make_interval(mins => d.minutes) AS echeance_le FROM (
  SELECT 'transfert'::text AS circuit, t.id, t.numero, 'etablissement'::text AS demandeur_type, t.origine_id AS demandeur_id,
    'etablissement'::text AS destinataire_type, t.destination_id AS destinataire_id, t.statut AS statut_source,
    CASE t.statut WHEN 'demande' THEN 'en_attente' WHEN 'validee' THEN 'acceptee' WHEN 'recu' THEN 'terminee' WHEN 'refuse' THEN 'refusee' ELSE 'en_cours' END AS statut,
    t.motif_refus_code AS motif, t.date_demande AS cree_le, COALESCE(t.date_validation, t.date_refus) AS repondue_le,
    CASE WHEN t.urgent THEN 'transfert_urgent' ELSE 'transfert' END AS cle_delai
  FROM transferts t
  UNION ALL
  SELECT 'hebergement', h.id, h.numero, CASE WHEN h.hopital_id IS NULL THEN NULL ELSE 'etablissement' END, h.hopital_id, 'etablissement', h.etablissement_id, h.statut,
    CASE WHEN h.statut IN ('recue', 'documents_manquants', 'en_verification') THEN 'en_attente' WHEN h.statut IN ('place_proposee', 'acceptee') THEN 'acceptee'
         WHEN h.statut = 'admise' THEN 'terminee' WHEN h.statut = 'refusee' THEN 'refusee' ELSE 'annulee' END,
    h.motif_refus_code, h.cree_le,
    (SELECT min(e.date) FROM demande_hebergement_etapes e WHERE e.demande_id = h.id AND e.statut IN ('place_proposee', 'acceptee', 'refusee', 'documents_manquants')),
    'hebergement'
  FROM demandes_hebergement h
  UNION ALL
  SELECT 'transport', d.id, d.numero, 'etablissement', d.origine_id, 'organisation', d.organisation_id, d.statut,
    CASE d.statut WHEN 'demandee' THEN 'en_attente' WHEN 'acceptee' THEN 'acceptee' WHEN 'arrivee' THEN 'terminee' WHEN 'refusee' THEN 'refusee' WHEN 'annulee' THEN 'annulee' ELSE 'en_cours' END,
    d.motif_refus, d.cree_le,
    COALESCE(d.acceptee_le, (SELECT min(e.cree_le) FROM demande_transport_evenements e WHERE e.demande_id = d.id AND e.type = 'refusee')), 'transport'
  FROM demandes_transport d
  UNION ALL
  SELECT 'prealerte', p.id, p.numero, 'organisation', p.organisation_id, 'etablissement', p.destination_id, p.statut,
    CASE WHEN p.statut IN ('envoyee', 'recue', 'consultee') THEN 'en_attente' WHEN p.statut IN ('prise_en_compte', 'preparation', 'preparation_terminee') THEN 'acceptee'
         WHEN p.statut = 'arrivee' THEN 'en_cours' WHEN p.statut = 'cloturee' THEN 'terminee' ELSE 'annulee' END,
    NULL, p.cree_le, p.prise_en_compte_le, 'prealerte'
  FROM prealertes p
  UNION ALL
  SELECT 'mission_ccs', m.id, m.numero, 'organisation', m.organisation_ccs_id, 'organisation', u.organisation_id, m.statut,
    CASE m.statut WHEN 'proposee' THEN 'en_attente' WHEN 'acceptee' THEN 'acceptee' WHEN 'sur_place' THEN 'en_cours' WHEN 'terminee' THEN 'terminee' WHEN 'refusee' THEN 'refusee' ELSE 'annulee' END,
    m.motif_refus, m.cree_le,
    (SELECT min(e.cree_le) FROM mission_ccs_evenements e WHERE e.mission_id = m.id AND e.statut IN ('acceptee', 'refusee')), 'mission_ccs'
  FROM missions_ccs m JOIN unites_secours u ON u.id = m.unite_id
) x JOIN delais_reponse d ON d.circuit = x.cle_delai;

-- B.3 Mouvements : vue de lecture commune (transferts, hébergements admis, coordinations, transports)
CREATE OR REPLACE VIEW v_mouvements AS
  SELECT 'transfert'::text AS circuit, t.id, t.numero, t.patient_ref AS reference, t.origine_id, t.destination_id, t.statut,
    t.date_depart AS depart_le, t.date_reception AS arrivee_le FROM transferts t WHERE t.statut IN ('transport', 'en_route', 'recu')
  UNION ALL
  SELECT 'hebergement', h.id, h.numero, h.reference_externe, h.hopital_id, h.etablissement_id, h.statut, h.depart_hopital_le, h.modifie_le
    FROM demandes_hebergement h WHERE h.statut = 'admise'
  UNION ALL
  SELECT 'coordination', c.id, c.numero, c.resident_ref, c.origine_id, c.destination_id, c.statut, NULL::timestamptz, NULL::timestamptz
    FROM coordinations c WHERE c.statut IN ('en_cours', 'recue')
  UNION ALL
  SELECT 'transport', d.id, d.numero, d.resident_ref, d.origine_id, d.destination_id, d.statut, d.pris_en_charge_le, d.arrivee_le
    FROM demandes_transport d WHERE d.statut IN ('en_route', 'pris_en_charge', 'arrivee');

-- Chrono (19 nov. 2026) : identique à db/migrations/20261119-chrono.sql
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS zone_rayon_m int NOT NULL DEFAULT 200 CHECK (zone_rayon_m BETWEEN 50 AND 2000);
-- Cibles du profil de pays (définitions officielles du guide du MSSS pour le Québec ; autre pays = autres cibles)
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS chrono_cible_porte_min int NOT NULL DEFAULT 20 CHECK (chrono_cible_porte_min BETWEEN 1 AND 240);
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS chrono_cible_sortie_min int NOT NULL DEFAULT 25 CHECK (chrono_cible_sortie_min BETWEEN 1 AND 240);
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS chrono_cible_total_min int NOT NULL DEFAULT 45 CHECK (chrono_cible_total_min BETWEEN 1 AND 480);
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS chrono_orange_min int NOT NULL DEFAULT 15 CHECK (chrono_orange_min BETWEEN 1 AND 240);
CREATE SEQUENCE IF NOT EXISTS passage_chrono_seq;
CREATE TABLE IF NOT EXISTS passages_chrono (
  id                    serial PRIMARY KEY,
  numero                text NOT NULL UNIQUE,             -- CH-000001 ; numéro d'unité seulement, jamais une identité
  etablissement_id      int  NOT NULL REFERENCES etablissements(id),
  unite_id              int  NOT NULL REFERENCES unites_secours(id),
  organisation_id       int  NOT NULL REFERENCES organisations_secours(id),
  prealerte_id          int  REFERENCES prealertes(id),   -- absent : ambulance arrivée sans préalerte
  statut                text NOT NULL DEFAULT 'detecte' CHECK (statut IN ('detecte', 'a_la_porte', 'termine', 'abandonne')),
  source                text NOT NULL CHECK (source IN ('position', 'clic', 'connecteur')),
  premiere_position_le  timestamptz,                      -- 1re position dans la zone, en attente d'une 2e pour confirmer H11
  version               int  NOT NULL DEFAULT 1,
  cree_le               timestamptz NOT NULL DEFAULT now(),
  modifie_le            timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS passages_chrono_un_ouvert ON passages_chrono (unite_id) WHERE statut IN ('detecte', 'a_la_porte');
CREATE INDEX IF NOT EXISTS passages_chrono_etab ON passages_chrono (etablissement_id, statut, cree_le);
CREATE INDEX IF NOT EXISTS passages_chrono_org ON passages_chrono (organisation_id, cree_le);
-- Heure de la position (téléphone), distincte de l'heure de réception
ALTER TABLE positions_unites ADD COLUMN IF NOT EXISTS position_le timestamptz;

-- Urgences en direct (20 nov. 2026) : identique à db/migrations/20261120-urgences-direct.sql
DO $$ DECLARE n text; BEGIN
  SELECT conname INTO n FROM pg_constraint WHERE conrelid = 'etablissements'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%urgence_statut_declare%';
  IF n IS NOT NULL AND n <> 'etablissements_urgence_statut_v2' THEN EXECUTE format('ALTER TABLE etablissements DROP CONSTRAINT %I', n); END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'etablissements_urgence_statut_v2') THEN
    ALTER TABLE etablissements ADD CONSTRAINT etablissements_urgence_statut_v2 CHECK (urgence_statut_declare IN ('ouvert', 'capacite_limitee', 'saturation', 'delestage', 'fermee_temporairement'));
  END IF;
END $$;
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS reouverture_prevue_le timestamptz;
CREATE TABLE IF NOT EXISTS fermetures_urgence (
  id                serial PRIMARY KEY,
  etablissement_id  int  NOT NULL REFERENCES etablissements(id),
  debut_le          timestamptz NOT NULL,
  fin_prevue_le     timestamptz NOT NULL,
  services          text[] NOT NULL CHECK (cardinality(services) > 0 AND services <@ ARRAY['toute_urgence', 'pediatrie', 'obstetrique', 'imagerie', 'sante_mentale', 'traumatologie']::text[]),
  statut            text NOT NULL DEFAULT 'planifiee' CHECK (statut IN ('planifiee', 'en_cours', 'terminee', 'annulee')),
  rappel_le         timestamptz,                    -- rappel envoyé 1 h avant le début
  version           int  NOT NULL DEFAULT 1,
  cree_par          int  REFERENCES utilisateurs(id),
  cree_le           timestamptz NOT NULL DEFAULT now(),
  modifie_le        timestamptz NOT NULL DEFAULT now(),
  CHECK (fin_prevue_le > debut_le)
);
CREATE INDEX IF NOT EXISTS fermetures_urgence_etab ON fermetures_urgence (etablissement_id, statut, debut_le);
-- Avis envoyés (annonce, rappel, début, fin) : qui a été prévenu, quand ; immuable comme le journal
CREATE TABLE IF NOT EXISTS fermeture_avis (
  id                 bigserial PRIMARY KEY,
  fermeture_id       int  NOT NULL REFERENCES fermetures_urgence(id),
  type               text NOT NULL CHECK (type IN ('annonce', 'rappel', 'debut', 'fin', 'annulation')),
  destinataire_type  text NOT NULL CHECK (destinataire_type IN ('etablissement', 'organisation')),
  destinataire_id    int  NOT NULL,
  cree_le            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fermeture_avis_f ON fermeture_avis (fermeture_id);
DROP TRIGGER IF EXISTS fermeture_avis_pas_de_modif ON fermeture_avis;
CREATE TRIGGER fermeture_avis_pas_de_modif BEFORE UPDATE OR DELETE ON fermeture_avis FOR EACH ROW EXECUTE FUNCTION journal_immuable();
-- Profil de pays : numéro d'urgence vitale, nombre d'urgences voisines prévenues, autres options affichées au public
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS numero_urgence text NOT NULL DEFAULT '911' CHECK (numero_urgence ~ '^[0-9]{2,4}$');
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS voisins_avises int NOT NULL DEFAULT 3 CHECK (voisins_avises BETWEEN 0 AND 20);
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS options_publiques jsonb NOT NULL DEFAULT
  '[{"code":"811","fr":"Info-Santé 811 : une infirmière au téléphone, jour et nuit","en":"Info-Santé 811: a nurse on the phone, day and night"},
    {"code":"clinique","fr":"Clinique ou GMF : consultation sans rendez-vous","en":"Clinic or family medicine group: walk-in visit"},
    {"code":"pharmacie","fr":"Pharmacien : conseils et certains traitements","en":"Pharmacist: advice and some treatments"}]'::jsonb;

-- Transferts (20 nov. 2026) : identique à db/migrations/20261120-transferts.sql
ALTER TABLE transferts ADD COLUMN IF NOT EXISTS stable_retour_le timestamptz;
ALTER TABLE transferts ADD COLUMN IF NOT EXISTS stable_retour_par int REFERENCES utilisateurs(id);
CREATE TABLE IF NOT EXISTS rapatriements (
  id                 serial PRIMARY KEY,
  transfert_id       int  NOT NULL REFERENCES transferts(id),          -- transfert d'origine (aller)
  propose_vers_id    int  NOT NULL REFERENCES etablissements(id),      -- hôpital proposé dans la région d'origine
  statut             text NOT NULL DEFAULT 'propose' CHECK (statut IN ('propose', 'accepte', 'refuse', 'annule')),
  motif_refus        text CHECK (motif_refus IS NULL OR motif_refus IN ('pas_stable', 'famille_refuse', 'pas_de_lit', 'autre')),
  retour_transfert_id int REFERENCES transferts(id),                   -- transfert de retour créé à l'acceptation
  decide_par         int  REFERENCES utilisateurs(id),
  decide_le          timestamptz,
  cree_le            timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS rapatriements_un_ouvert ON rapatriements (transfert_id) WHERE statut = 'propose';
INSERT INTO delais_reponse VALUES ('transfert', 120) ON CONFLICT (circuit) DO NOTHING;

-- Transport non urgent (20 nov. 2026) : identique à db/migrations/20261120-transport-planifie.sql
ALTER TABLE demandes_transport ALTER COLUMN coordination_id DROP NOT NULL;
ALTER TABLE demandes_transport ALTER COLUMN destination_id DROP NOT NULL;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS destination_libelle text CHECK (destination_libelle IS NULL OR length(destination_libelle) BETWEEN 2 AND 120);
DO $$ BEGIN
  ALTER TABLE demandes_transport ADD CONSTRAINT demandes_transport_destination CHECK (destination_id IS NOT NULL OR destination_libelle IS NOT NULL);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS motif_transport text CHECK (motif_transport IS NULL OR motif_transport IN ('retour_domicile', 'transfert_stable', 'depart_nsa', 'retour_chsld'));
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS type_vehicule text CHECK (type_vehicule IS NULL OR type_vehicule IN ('ambulance', 'transport_adapte', 'autre'));
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS plage_debut timestamptz;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS plage_fin timestamptz;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS plage_confirmee_debut timestamptz;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS plage_confirmee_fin timestamptz;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS lit_id int REFERENCES lits(id);
DO $$ BEGIN
  ALTER TABLE demandes_transport ADD CONSTRAINT demandes_transport_plage CHECK ((plage_debut IS NULL) = (plage_fin IS NULL) AND (plage_fin IS NULL OR plage_fin > plage_debut));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS demandes_transport_lit_ouvert ON demandes_transport (lit_id) WHERE lit_id IS NOT NULL AND statut IN ('demandee', 'acceptee', 'en_route', 'pris_en_charge');

-- Bourse des places (20 nov. 2026) : identique à db/migrations/20261120-bourse.sql
CREATE TABLE IF NOT EXISTS bourse_invitations (
  id                serial PRIMARY KEY,
  jeton_empreinte   text NOT NULL UNIQUE,
  courriel          text NOT NULL CHECK (courriel ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  nom               text NOT NULL CHECK (char_length(nom) BETWEEN 2 AND 120),
  organisation      text NOT NULL CHECK (char_length(organisation) BETWEEN 2 AND 120),
  etablissement_id  int  NOT NULL REFERENCES etablissements(id),   -- établissement qui invite (périmètre : son profil de pays)
  expire_le         timestamptz NOT NULL,
  revoque_le        timestamptz,
  derniere_utilisation_le timestamptz,
  cree_par          int  REFERENCES utilisateurs(id),
  cree_le           timestamptz NOT NULL DEFAULT now(),
  CHECK (expire_le <= cree_le + interval '7 days')
);
ALTER TABLE demandes_hebergement ADD COLUMN IF NOT EXISTS invitation_id int REFERENCES bourse_invitations(id);
DO $$ DECLARE n text; BEGIN
  SELECT conname INTO n FROM pg_constraint WHERE conrelid = 'demandes_hebergement'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%provenance%' AND conname <> 'demandes_hebergement_provenance_v2';
  IF n IS NOT NULL THEN EXECUTE format('ALTER TABLE demandes_hebergement DROP CONSTRAINT %I', n); END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'demandes_hebergement_provenance_v2') THEN
    ALTER TABLE demandes_hebergement ADD CONSTRAINT demandes_hebergement_provenance_v2 CHECK (provenance IN ('mecanisme_acces', 'hopital', 'autre_chsld', 'domicile', 'invite'));
  END IF;
END $$;

-- Mode crise (20 nov. 2026) : identique à db/migrations/20261120-crise.sql
CREATE SEQUENCE IF NOT EXISTS evacuation_seq;
CREATE TABLE IF NOT EXISTS evacuations (
  id                serial PRIMARY KEY,
  numero            text NOT NULL UNIQUE,
  etablissement_id  int  NOT NULL REFERENCES etablissements(id),
  motif             text NOT NULL CHECK (motif IN ('incendie', 'inondation', 'panne_electrique', 'panne_chauffage', 'contamination', 'autre')),
  statut            text NOT NULL DEFAULT 'active' CHECK (statut IN ('active', 'levee')),
  declenchee_par    int  REFERENCES utilisateurs(id),
  declencheur_role  text NOT NULL,
  debut_le          timestamptz NOT NULL DEFAULT now(),
  levee_le          timestamptz,
  levee_par         int  REFERENCES utilisateurs(id),
  version           int  NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS evacuations_une_active ON evacuations (etablissement_id) WHERE statut = 'active';
CREATE TABLE IF NOT EXISTS evacuation_residents (
  id                serial PRIMARY KEY,
  evacuation_id     int  NOT NULL REFERENCES evacuations(id),
  resident_id       int  NOT NULL REFERENCES residents(id),
  resident_ref      text NOT NULL,
  destination_id    int  REFERENCES etablissements(id),
  lit_id            int  REFERENCES lits(id),
  statut            text NOT NULL DEFAULT 'a_placer' CHECK (statut IN ('a_placer', 'confirme', 'parti', 'arrive', 'retour_planifie', 'revenu')),
  transport_mode    text CHECK (transport_mode IS NULL OR transport_mode IN ('ambulance', 'transport_adapte', 'famille', 'autre')),
  confirme_le       timestamptz, depart_le timestamptz, arrivee_le timestamptz, retour_prevu_le timestamptz, revenu_le timestamptz, famille_avisee_le timestamptz,
  version           int  NOT NULL DEFAULT 1,
  UNIQUE (evacuation_id, resident_id)
);

-- Derniers modules (21 nov. 2026) : identique à db/migrations/20261121-derniers-modules.sql
-- Rôle « intervenant » (prestataire de soins à domicile, CLSC) : ses visites seulement
ALTER TABLE utilisateurs DROP CONSTRAINT IF EXISTS utilisateurs_role_check;
ALTER TABLE utilisateurs ADD CONSTRAINT utilisateurs_role_check
  CHECK (role IN ('coordonnateur', 'gestionnaire', 'entretien', 'admin_etab', 'equipe_soins', 'paramedic', 'superviseur_secours', 'repartiteur', 'direction_regionale', 'intervenant'));
-- Profil « visites » des organisations prestataires (même modèle que les organisations de secours)
ALTER TABLE organisations_secours DROP CONSTRAINT IF EXISTS organisations_secours_profils_check;
ALTER TABLE organisations_secours ADD CONSTRAINT organisations_secours_profils_check CHECK (profils <@ ARRAY['ccs', 'ambulance', 'visites', 'mah']::text[]);
-- L'Horloge suit aussi les visites
ALTER TABLE horodatages DROP CONSTRAINT IF EXISTS horodatages_objet_check;
ALTER TABLE horodatages ADD CONSTRAINT horodatages_objet_check CHECK (objet IN ('prealerte', 'transfert', 'demande_transport', 'demande_hebergement', 'mission_ccs', 'passage_chrono', 'coordination', 'visite', 'dsn_transition'));  -- liste complète : rejouer le schéma ne doit jamais retirer une valeur ajoutée plus loin

-- Visites confirmées : visites prévues du CLSC ou d'un prestataire chez les résidents d'une résidence (RPA, CHSLD…).
-- Type de visite = catégorie de service (jamais un diagnostic) ; arrivée et départ au clic ou par la position autour de la résidence
-- (pendant la plage seulement, avec consentement, position jamais conservée) ; visite manquée signalée ; soins donnés par la résidence à la place.
CREATE SEQUENCE IF NOT EXISTS visite_seq;
CREATE TABLE IF NOT EXISTS visites (
  id                 serial PRIMARY KEY,
  numero             text NOT NULL UNIQUE,
  etablissement_id   int  NOT NULL REFERENCES etablissements(id),
  resident_id        int  NOT NULL REFERENCES residents(id),
  resident_ref       text NOT NULL,
  prestataire_id     int  NOT NULL REFERENCES organisations_secours(id),
  type_visite        text NOT NULL CHECK (type_visite IN ('aide_hygiene', 'soins_infirmiers', 'medication', 'readaptation', 'autre')),
  debut_prevu        timestamptz NOT NULL,
  fin_prevue         timestamptz NOT NULL,
  serie              text,                               -- même série = récurrence créée ensemble
  statut             text NOT NULL DEFAULT 'prevue' CHECK (statut IN ('prevue', 'en_cours', 'terminee', 'manquee', 'annulee')),
  intervenant_id     int  REFERENCES utilisateurs(id),
  soin_rpa           text CHECK (soin_rpa IS NULL OR soin_rpa IN ('aide_hygiene', 'soins_infirmiers', 'medication', 'readaptation', 'autre')),
  soin_rpa_par       int  REFERENCES utilisateurs(id),
  version            int  NOT NULL DEFAULT 1,
  cree_par           int  REFERENCES utilisateurs(id),
  cree_le            timestamptz NOT NULL DEFAULT now(),
  modifie_le         timestamptz NOT NULL DEFAULT now(),
  CHECK (fin_prevue > debut_prevu)
);
CREATE INDEX IF NOT EXISTS visites_etab ON visites (etablissement_id, debut_prevu);
CREATE INDEX IF NOT EXISTS visites_prestataire ON visites (prestataire_id, debut_prevu);
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS visites_rayon_m int NOT NULL DEFAULT 150 CHECK (visites_rayon_m BETWEEN 30 AND 1000);

-- Éviter les transferts inutiles : la liste de vérification et les alternatives viennent DE L'ÉTABLISSEMENT (son protocole) ;
-- Arrimo n'affiche aucune recommandation clinique et ne bloque jamais l'appel ; il compte les transferts évités et ceux faits.
CREATE TABLE IF NOT EXISTS eviter_listes (
  etablissement_id   int PRIMARY KEY REFERENCES etablissements(id),
  verifications      jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(verifications) = 'array'),
  alternatives       jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(alternatives) = 'array'),
  version            int NOT NULL DEFAULT 1,
  modifie_par        int REFERENCES utilisateurs(id),
  modifie_le         timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS eviter_decisions (
  id                 serial PRIMARY KEY,
  etablissement_id   int NOT NULL REFERENCES etablissements(id),
  resident_ref       text,
  decision           text NOT NULL CHECK (decision IN ('transfert_evite', 'transfert_fait')),
  alternative        text CHECK (alternative IS NULL OR alternative IN ('medecin_garde', 'infirmiere_praticienne', 'info_sante', 'soutien_domicile', 'telesoins', 'autre')),
  cree_par           int REFERENCES utilisateurs(id),
  cree_le            timestamptz NOT NULL DEFAULT now(),
  CHECK ((decision = 'transfert_evite') = (alternative IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS eviter_decisions_etab ON eviter_decisions (etablissement_id, cree_le);

-- Lecteur du fichier horaire des urgences du MSSS (Données Québec, licence CC-BY 4.0, source citée) : occupation seulement,
-- jamais un état « fermé » déduit ; correspondance installation MSSS → établissement Arrimo pour ne pas doubler une urgence.
CREATE TABLE IF NOT EXISTS urgences_publiques_msss (
  no_permis          text PRIMARY KEY,
  etablissement      text,
  installation       text NOT NULL,
  region             text,
  civieres_fonctionnelles int,
  civieres_occupees  int,
  plus_24h           int,
  plus_48h           int,
  extraction         text,
  mise_a_jour        text,
  lu_le              timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS correspondances_urgences_publiques (
  no_permis          text PRIMARY KEY,
  etablissement_id   int NOT NULL REFERENCES etablissements(id)
);
CREATE TABLE IF NOT EXISTS lectures_msss (
  id                 serial PRIMARY KEY,
  lu_le              timestamptz NOT NULL DEFAULT now(),
  statut             text NOT NULL CHECK (statut IN ('ok', 'echec')),
  lignes             int,
  detail             text
);

-- Module Formation (22 nov. 2026) : identique à db/migrations/20261122-formation.sql
ALTER TABLE organisations_secours ADD COLUMN IF NOT EXISTS formation boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS formation_choix (
  utilisateur_id  int  NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  parcours        text NOT NULL CHECK (parcours ~ '^[a-z_]{2,30}$'),
  choisi_le       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (utilisateur_id, parcours)
);
CREATE TABLE IF NOT EXISTS formation_progression (
  utilisateur_id  int  NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  capsule         text NOT NULL CHECK (capsule ~ '^[A-Z]{1,2}[0-9]{1,2}$'),
  vu_le           timestamptz,
  pratique_le     timestamptz,
  reussi_le       timestamptz,
  meilleur_score  int CHECK (meilleur_score BETWEEN 0 AND 100),
  essais          int NOT NULL DEFAULT 0,
  quiz_debut_le   timestamptz,                -- début du test, pour le chronométrer côté serveur
  quiz_reussi_le  timestamptz,                -- mini-test réussi
  exercice_etat   jsonb,                      -- exercice guidé en cours : étape, erreurs (état tenu par le serveur)
  maj_le          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (utilisateur_id, capsule)
);
CREATE TABLE IF NOT EXISTS formation_essais (
  id              bigserial PRIMARY KEY,
  utilisateur_id  int  NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  capsule         text NOT NULL,
  genre           text NOT NULL CHECK (genre IN ('quiz', 'exercice')),
  score           int  NOT NULL CHECK (score BETWEEN 0 AND 100),
  reussi          boolean NOT NULL,
  duree_ms        int,
  details         jsonb NOT NULL DEFAULT '{}'::jsonb,
  cree_le         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS formation_essais_utilisateur ON formation_essais (utilisateur_id, capsule, cree_le);
ALTER TABLE formation_progression ADD COLUMN IF NOT EXISTS quiz_reussi_le timestamptz;
ALTER TABLE formation_progression ADD COLUMN IF NOT EXISTS exercice_etat jsonb;
-- Lot 5 (22 nov. 2026) : attestations, superutilisateurs par établissement, satisfaction en fin de parcours
CREATE SEQUENCE IF NOT EXISTS formation_attestation_seq;
CREATE TABLE IF NOT EXISTS formation_attestations (
  id              serial PRIMARY KEY,
  numero          text NOT NULL UNIQUE,                 -- AT-000001
  utilisateur_id  int  NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  parcours        text NOT NULL,
  emise_le        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (utilisateur_id, parcours)
);
CREATE TABLE IF NOT EXISTS formation_superutilisateurs (
  etablissement_id int NOT NULL REFERENCES etablissements(id) ON DELETE CASCADE,
  utilisateur_id   int NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  designe_par      int REFERENCES utilisateurs(id),
  designe_le       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (etablissement_id, utilisateur_id)
);
CREATE TABLE IF NOT EXISTS formation_satisfaction (
  utilisateur_id  int  NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  parcours        text NOT NULL,
  note            int  NOT NULL CHECK (note BETWEEN 1 AND 5),
  commentaire     text CHECK (commentaire IS NULL OR length(commentaire) <= 500),
  cree_le         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (utilisateur_id, parcours)
);

-- Connecteur DSN (22 nov. 2026) : identique à db/migrations/20261122-dsn.sql
CREATE TABLE IF NOT EXISTS connecteur_correspondances (
  connecteur_id  int  NOT NULL REFERENCES connecteurs(id) ON DELETE CASCADE,
  genre          text NOT NULL CHECK (genre IN ('lit', 'civiere')),
  code_externe   text NOT NULL CHECK (length(code_externe) BETWEEN 1 AND 60),
  code_arrimo    text NOT NULL CHECK (length(code_arrimo) BETWEEN 1 AND 60),
  modifie_le     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (connecteur_id, genre, code_externe)
);

-- Correctifs de l’audit du 20 nov. 2026 : identique à db/migrations/20261121-correctifs.sql
-- COR-001 : transport préparé automatiquement au départ programmé (statut « a_valider »), transmis après validation humaine ;
-- une seule demande active par demande d'hébergement.
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS demande_hebergement_id int REFERENCES demandes_hebergement(id);
ALTER TABLE demandes_transport DROP CONSTRAINT IF EXISTS demandes_transport_statut_check;
ALTER TABLE demandes_transport ADD CONSTRAINT demandes_transport_statut_check CHECK (statut IN ('a_valider', 'demandee', 'acceptee', 'refusee', 'en_route', 'pris_en_charge', 'arrivee', 'annulee'));
CREATE UNIQUE INDEX IF NOT EXISTS demandes_transport_hebergement_ouverte ON demandes_transport (demande_hebergement_id)
  WHERE demande_hebergement_id IS NOT NULL AND statut IN ('a_valider', 'demandee', 'acceptee', 'en_route', 'pris_en_charge');
DROP INDEX IF EXISTS demandes_transport_lit_ouvert;
CREATE UNIQUE INDEX IF NOT EXISTS demandes_transport_lit_ouvert ON demandes_transport (lit_id) WHERE lit_id IS NOT NULL AND statut IN ('a_valider', 'demandee', 'acceptee', 'en_route', 'pris_en_charge');
-- COR-003 : mode crise — déclaration complète, simulation isolée, accueil confirmé, alertes aux secours compétents
ALTER TABLE evacuations ADD COLUMN IF NOT EXISTS simulation boolean NOT NULL DEFAULT false;
ALTER TABLE evacuations ADD COLUMN IF NOT EXISTS gravite text CHECK (gravite IS NULL OR gravite IN ('moderee', 'elevee', 'critique'));
ALTER TABLE evacuations ADD COLUMN IF NOT EXISTS unites_touchees text CHECK (unites_touchees IS NULL OR length(unites_touchees) <= 300);
ALTER TABLE evacuations ADD COLUMN IF NOT EXISTS point_rassemblement text CHECK (point_rassemblement IS NULL OR length(point_rassemblement) <= 200);
DROP INDEX IF EXISTS evacuations_une_active;
CREATE UNIQUE INDEX IF NOT EXISTS evacuations_une_active ON evacuations (etablissement_id, simulation) WHERE statut = 'active';
ALTER TABLE evacuation_residents DROP CONSTRAINT IF EXISTS evacuation_residents_statut_check;
ALTER TABLE evacuation_residents ADD CONSTRAINT evacuation_residents_statut_check CHECK (statut IN ('a_placer', 'confirme', 'parti', 'arrive', 'accueilli', 'retour_planifie', 'revenu'));
ALTER TABLE evacuation_residents ADD COLUMN IF NOT EXISTS accueilli_le timestamptz;
CREATE TABLE IF NOT EXISTS crise_alertes (
  id               serial PRIMARY KEY,
  evacuation_id    int  NOT NULL REFERENCES evacuations(id),
  organisation_id  int  NOT NULL REFERENCES organisations_secours(id),
  role             text NOT NULL CHECK (role IN ('coordination', 'transport')),
  statut           text NOT NULL DEFAULT 'envoyee' CHECK (statut IN ('envoyee', 'recue', 'acceptee', 'vehicule_affecte', 'refusee', 'escaladee', 'cloturee')),
  simulation       boolean NOT NULL DEFAULT false,
  unite_id         int  REFERENCES unites_secours(id),
  eta_min          int  CHECK (eta_min IS NULL OR eta_min BETWEEN 0 AND 600),
  envoyee_le       timestamptz NOT NULL DEFAULT now(),
  recue_le         timestamptz, acceptee_le timestamptz, affectee_le timestamptz, escaladee_le timestamptz,
  par              int  REFERENCES utilisateurs(id),
  version          int  NOT NULL DEFAULT 1,
  UNIQUE (evacuation_id, organisation_id)
);
-- DSN international (22 nov. 2026) : identique à db/migrations/20261122-dsn-clinique.sql
CREATE TABLE IF NOT EXISTS dsn_habilitations (
  etablissement_id int NOT NULL REFERENCES etablissements(id) ON DELETE CASCADE,
  utilisateur_id   int NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  fonction         text NOT NULL CHECK (fonction IN ('admission', 'infirmier', 'medecin', 'sortie', 'auditeur')),
  accorde_par      int REFERENCES utilisateurs(id),
  accorde_le       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (etablissement_id, utilisateur_id, fonction)
);
CREATE TABLE IF NOT EXISTS dsn_identifiants (
  id          serial PRIMARY KEY,
  patient_id  int  NOT NULL REFERENCES patients(id),
  systeme     text NOT NULL CHECK (length(systeme) BETWEEN 2 AND 60),
  valeur      text NOT NULL CHECK (length(valeur) BETWEEN 1 AND 60),
  cree_le     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (systeme, valeur)
);
CREATE SEQUENCE IF NOT EXISTS dsn_numero_seq START 1000;
-- Éléments cliniques : une seule table typée, versionnée (remplace_id), jamais supprimée
CREATE TABLE IF NOT EXISTS dsn_elements (
  id               serial PRIMARY KEY,
  numero           text NOT NULL UNIQUE,                       -- DSN-001000
  patient_id       int  NOT NULL REFERENCES patients(id),
  etablissement_id int  NOT NULL REFERENCES etablissements(id),
  genre            text NOT NULL CHECK (genre IN ('allergie', 'antecedent', 'rencontre', 'note', 'observation', 'diagnostic', 'prescription', 'examen', 'sejour')),
  rencontre_id     int  REFERENCES dsn_elements(id),
  donnees          jsonb NOT NULL,                              -- champs du genre (validés par src/dsn/clinique.js)
  statut           text NOT NULL,
  version          int  NOT NULL DEFAULT 1,
  remplace_id      int  REFERENCES dsn_elements(id),            -- amendement : nouvelle version, l'ancienne reste lisible
  remplace_par     int  REFERENCES dsn_elements(id),
  auteur_id        int  NOT NULL REFERENCES utilisateurs(id),
  signe_par        int  REFERENCES utilisateurs(id),
  signe_le         timestamptz,
  motif            text CHECK (motif IS NULL OR length(motif) <= 300),
  source           text NOT NULL DEFAULT 'saisie' CHECK (source IN ('saisie', 'transition', 'integration', 'demo')),
  cree_le          timestamptz NOT NULL DEFAULT now(),
  modifie_le       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dsn_elements_patient ON dsn_elements (patient_id, genre, cree_le DESC);
CREATE TABLE IF NOT EXISTS dsn_documents (
  id               serial PRIMARY KEY,
  numero           text NOT NULL UNIQUE,
  patient_id       int  NOT NULL REFERENCES patients(id),
  etablissement_id int  NOT NULL REFERENCES etablissements(id),
  type_doc         text NOT NULL CHECK (type_doc IN ('rapport', 'resultat', 'imagerie', 'lettre', 'consentement', 'autre')),
  titre            text NOT NULL CHECK (length(titre) BETWEEN 2 AND 160),
  mime             text NOT NULL CHECK (mime IN ('application/pdf', 'image/png', 'image/jpeg')),
  taille           int  NOT NULL CHECK (taille BETWEEN 1 AND 5242880),
  sha256           text NOT NULL,
  contenu          bytea NOT NULL,
  version          int  NOT NULL DEFAULT 1,
  remplace_id      int  REFERENCES dsn_documents(id),
  statut           text NOT NULL DEFAULT 'actif' CHECK (statut IN ('actif', 'remplace', 'annule')),
  auteur_id        int  NOT NULL REFERENCES utilisateurs(id),
  cree_le          timestamptz NOT NULL DEFAULT now()
);
-- Paquet de transition : contenu CHOISI et validé par un professionnel, figé (instantané) ; seul ce paquet est visible à la destination
CREATE TABLE IF NOT EXISTS dsn_transitions (
  id                 serial PRIMARY KEY,
  numero             text NOT NULL UNIQUE,                     -- TRX-001000
  patient_id         int  NOT NULL REFERENCES patients(id),
  etablissement_id   int  NOT NULL REFERENCES etablissements(id),
  destination_id     int  NOT NULL REFERENCES etablissements(id),
  sejour_id          int  REFERENCES dsn_elements(id),
  contenu            jsonb NOT NULL DEFAULT '{}'::jsonb,
  elements           int[] NOT NULL DEFAULT '{}',
  statut             text NOT NULL DEFAULT 'brouillon' CHECK (statut IN ('brouillon', 'valide', 'envoye', 'accepte', 'refuse', 'recu', 'annule')),
  valide_par         int REFERENCES utilisateurs(id), valide_le timestamptz,
  envoye_le          timestamptz,
  decision_par       int REFERENCES utilisateurs(id), decision_le timestamptz, motif_refus text,
  recu_par           int REFERENCES utilisateurs(id), recu_le timestamptz,
  arrivee_prevue_le  timestamptz,
  demande_transport_id int REFERENCES demandes_transport(id),
  version            int NOT NULL DEFAULT 1,
  cree_par           int NOT NULL REFERENCES utilisateurs(id),
  cree_le            timestamptz NOT NULL DEFAULT now()
);
-- Journal d'accès au dossier : immuable, sans contenu clinique
CREATE TABLE IF NOT EXISTS dsn_acces (
  id               bigserial PRIMARY KEY,
  utilisateur_id   int  NOT NULL REFERENCES utilisateurs(id),
  patient_id       int  REFERENCES patients(id),
  etablissement_id int  REFERENCES etablissements(id),
  action           text NOT NULL CHECK (action IN ('lecture', 'ecriture', 'signature', 'export', 'partage', 'urgence', 'reception', 'refus')),
  objet            text,
  justification    text CHECK (justification IS NULL OR length(justification) <= 300),
  cree_le          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dsn_acces_patient ON dsn_acces (patient_id, cree_le DESC);
CREATE OR REPLACE FUNCTION dsn_acces_immuable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'dsn_acces est immuable'; END $$;
DROP TRIGGER IF EXISTS dsn_acces_pas_de_modif ON dsn_acces;
CREATE TRIGGER dsn_acces_pas_de_modif BEFORE UPDATE OR DELETE ON dsn_acces FOR EACH ROW EXECUTE FUNCTION dsn_acces_immuable();
-- Accès d'urgence (bris de glace) : justification, 4 h, journalisé
CREATE TABLE IF NOT EXISTS dsn_acces_urgence (
  id               serial PRIMARY KEY,
  utilisateur_id   int  NOT NULL REFERENCES utilisateurs(id),
  patient_id       int  NOT NULL REFERENCES patients(id),
  justification    text NOT NULL CHECK (length(justification) BETWEEN 10 AND 300),
  expire_le        timestamptz NOT NULL,
  cree_le          timestamptz NOT NULL DEFAULT now()
);
-- Horloge : la transition est un objet du parcours (Sillage, Vigilance)
ALTER TABLE horodatages DROP CONSTRAINT IF EXISTS horodatages_objet_check;
ALTER TABLE horodatages ADD CONSTRAINT horodatages_objet_check CHECK (objet IN ('prealerte', 'transfert', 'demande_transport', 'demande_hebergement', 'mission_ccs', 'passage_chrono', 'coordination', 'visite', 'dsn_transition'));
-- =====================================================================================================
-- DSN natif (23 nov. 2026) : synchronisation contrôlée DSN ↔ Lits, Admissions, Transferts, Transport, Sillage. Additive et rejouable.
-- =====================================================================================================
-- Un séjour peut naître d'un autre module (Lits, connecteur) : l'auteur peut être absent (événement système), la source est notée.
ALTER TABLE dsn_elements ALTER COLUMN auteur_id DROP NOT NULL;
-- Liens d'une transition avec les objets opérationnels (idempotence : un seul de chaque, jamais recréé)
ALTER TABLE dsn_transitions ADD COLUMN IF NOT EXISTS dossier_patient_id int REFERENCES patients(id);
ALTER TABLE dsn_transitions ADD COLUMN IF NOT EXISTS demande_hebergement_id int REFERENCES demandes_hebergement(id);
ALTER TABLE dsn_transitions ADD COLUMN IF NOT EXISTS transfert_id int REFERENCES transferts(id);
ALTER TABLE dsn_transitions ADD COLUMN IF NOT EXISTS depart_le timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS dsn_transitions_transport_unique ON dsn_transitions (demande_transport_id) WHERE demande_transport_id IS NOT NULL;
-- Historique des événements du parcours (sans contenu clinique) : auteur (ou système), source, statut, horodatage ; immuable
CREATE TABLE IF NOT EXISTS dsn_evenements (
  id               bigserial PRIMARY KEY,
  patient_id       int  REFERENCES patients(id),
  etablissement_id int  NOT NULL REFERENCES etablissements(id),
  type             text NOT NULL CHECK (length(type) BETWEEN 2 AND 60),
  source           text NOT NULL CHECK (source IN ('dsn', 'lits', 'transferts', 'transport', 'hebergement', 'systeme')),
  objet            text CHECK (objet IS NULL OR length(objet) <= 120),
  statut           text NOT NULL CHECK (length(statut) BETWEEN 2 AND 40),
  auteur_id        int  REFERENCES utilisateurs(id),
  cree_le          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dsn_evenements_patient ON dsn_evenements (patient_id, cree_le DESC);
CREATE OR REPLACE FUNCTION dsn_evenements_immuable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'dsn_evenements est immuable'; END $$;
DROP TRIGGER IF EXISTS dsn_evenements_pas_de_modif ON dsn_evenements;
CREATE TRIGGER dsn_evenements_pas_de_modif BEFORE UPDATE OR DELETE ON dsn_evenements FOR EACH ROW EXECUTE FUNCTION dsn_evenements_immuable();
-- Source d'un élément : aussi « lits » (séjour né d'une admission confirmée dans Lits)
ALTER TABLE dsn_elements DROP CONSTRAINT IF EXISTS dsn_elements_source_check;
ALTER TABLE dsn_elements ADD CONSTRAINT dsn_elements_source_check CHECK (source IN ('saisie', 'transition', 'integration', 'demo', 'lits'));
-- =====================================================================================================
-- Cahier ultime (21 nov. 2026) : préalerte d'arrivée des transports vers l'hébergement, Arrimo Connect (messagerie interne). Additive.
-- =====================================================================================================
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS prealerte_le timestamptz;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS prealerte_eta_min int CHECK (prealerte_eta_min IS NULL OR prealerte_eta_min BETWEEN 0 AND 600);
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS prealerte_eta_le timestamptz;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS prealerte_recue_le timestamptz;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS prealerte_recue_par int REFERENCES utilisateurs(id);
-- Arrimo Connect (addendum du 21 nov. 2026) : messagerie professionnelle interne, limitée à l'établissement
CREATE TABLE IF NOT EXISTS connect_messages (
  id               serial PRIMARY KEY,
  etablissement_id int  NOT NULL REFERENCES etablissements(id),
  fil_id           int  REFERENCES connect_messages(id),
  expediteur_id    int  NOT NULL REFERENCES utilisateurs(id),
  destinataire_id  int  REFERENCES utilisateurs(id),
  boite            text CHECK (boite IS NULL OR boite = 'administration'),
  categorie        text NOT NULL DEFAULT 'message' CHECK (categorie IN ('message', 'materiel', 'technique', 'administratif', 'planning', 'soutien', 'signalement', 'autre')),
  sujet            text CHECK (sujet IS NULL OR length(sujet) <= 120),
  corps            text NOT NULL CHECK (length(corps) BETWEEN 1 AND 4000),
  priorite         text NOT NULL DEFAULT 'normale' CHECK (priorite IN ('normale', 'haute')),
  statut           text CHECK (statut IS NULL OR statut IN ('ouverte', 'en_cours', 'resolue')),
  traite_par       int  REFERENCES utilisateurs(id),
  cree_le          timestamptz NOT NULL DEFAULT now(),
  CHECK ((destinataire_id IS NOT NULL) <> (boite IS NOT NULL) OR fil_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS connect_messages_fil ON connect_messages (COALESCE(fil_id, id), cree_le);
CREATE INDEX IF NOT EXISTS connect_messages_etab ON connect_messages (etablissement_id, cree_le DESC);
CREATE TABLE IF NOT EXISTS connect_lectures (
  message_id     int NOT NULL REFERENCES connect_messages(id),
  utilisateur_id int NOT NULL REFERENCES utilisateurs(id),
  lu_le          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, utilisateur_id)
);
CREATE TABLE IF NOT EXISTS connect_annonces (
  id               serial PRIMARY KEY,
  etablissement_id int  NOT NULL REFERENCES etablissements(id),
  auteur_id        int  NOT NULL REFERENCES utilisateurs(id),
  titre            text NOT NULL CHECK (length(titre) BETWEEN 2 AND 120),
  corps            text NOT NULL CHECK (length(corps) BETWEEN 1 AND 4000),
  roles            text[] NOT NULL DEFAULT '{}',
  cree_le          timestamptz NOT NULL DEFAULT now()
);
-- États complets d'une mission de transport (cahier ultime, 11.3) : étapes horodatées, sans changer les statuts existants
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS sur_place_le timestamptz;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS remis_le timestamptz;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS terminee_le timestamptz;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS incident_le timestamptz;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS incident_motif text CHECK (incident_motif IS NULL OR length(incident_motif) <= 300);
ALTER TABLE taches_etab ADD COLUMN IF NOT EXISTS assigne_a int REFERENCES utilisateurs(id);
ALTER TABLE taches_etab ADD COLUMN IF NOT EXISTS assigne_a int REFERENCES utilisateurs(id);
-- Paramètres propres aux modules (cahier Personnel & Tâches, section 19) : par établissement, distincts des paramètres généraux
CREATE TABLE IF NOT EXISTS parametres_modules (
  etablissement_id int  NOT NULL REFERENCES etablissements(id),
  module           text NOT NULL CHECK (module IN ('taches', 'nettoyage', 'og_voix')),
  valeurs          jsonb NOT NULL DEFAULT '{}'::jsonb,
  maj_par          int REFERENCES utilisateurs(id),
  maj_le           timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (etablissement_id, module)
);
-- OG Voix (4 déc. 2026) : règles de l'établissement ; contrainte élargie sur les bases existantes
ALTER TABLE parametres_modules DROP CONSTRAINT IF EXISTS parametres_modules_module_check;
ALTER TABLE parametres_modules ADD CONSTRAINT parametres_modules_module_check CHECK (module IN ('taches', 'nettoyage', 'og_voix', 'continuite'));
-- Arrimo Connect : conversations de groupe autorisées (membres du même établissement) ; lisibles par les participants seulement
CREATE TABLE IF NOT EXISTS connect_participants (
  fil_id         int NOT NULL REFERENCES connect_messages(id),
  utilisateur_id int NOT NULL REFERENCES utilisateurs(id),
  PRIMARY KEY (fil_id, utilisateur_id)
);
-- Personnel & Tâches : notification de retard envoyée une seule fois par tâche (pas de répétition)
ALTER TABLE taches_etab ADD COLUMN IF NOT EXISTS retard_notifie_le timestamptz;
CREATE TABLE IF NOT EXISTS interventions_ccs_demo (
  id serial PRIMARY KEY,
  organisation_ccs_id int NOT NULL REFERENCES organisations_secours(id),
  scenario text NOT NULL CHECK (scenario IN ('malaise', 'chute')),
  recue_par int NOT NULL REFERENCES utilisateurs(id),
  recue_le timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE missions_ccs ADD COLUMN IF NOT EXISTS intervention_demo_id int REFERENCES interventions_ccs_demo(id);
CREATE INDEX IF NOT EXISTS interventions_ccs_demo_organisation ON interventions_ccs_demo (organisation_ccs_id, id);
CREATE INDEX IF NOT EXISTS missions_ccs_intervention_demo ON missions_ccs (intervention_demo_id, id) WHERE intervention_demo_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS passages_chrono_motifs (
  id bigserial PRIMARY KEY,
  passage_id int NOT NULL REFERENCES passages_chrono(id),
  auteur_id int NOT NULL REFERENCES utilisateurs(id),
  motif text NOT NULL CHECK (motif IN ('civiere', 'personnel', 'chambre', 'dossier', 'saturation', 'nettoyage', 'technique', 'autre', 'triage', 'clinique', 'inconnue')),
  cree_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS passages_chrono_motifs_passage ON passages_chrono_motifs (passage_id, id);
DROP TRIGGER IF EXISTS passages_chrono_motifs_immuables ON passages_chrono_motifs;
CREATE TRIGGER passages_chrono_motifs_immuables BEFORE UPDATE OR DELETE ON passages_chrono_motifs
  FOR EACH ROW EXECUTE FUNCTION journal_immuable();
ALTER TABLE passages_chrono ADD COLUMN IF NOT EXISTS alerte_notifiee_le timestamptz;
ALTER TABLE organisations_secours ADD COLUMN IF NOT EXISTS restreindre_equipages_aux_unites boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS utilisateur_unites_secours (
  utilisateur_id int NOT NULL REFERENCES utilisateurs(id),
  unite_id int NOT NULL REFERENCES unites_secours(id),
  PRIMARY KEY (utilisateur_id, unite_id)
);

-- Chantier coordination, lot 1 (26 nov. 2026) : motifs Chrono élargis, seuils de Vigilance transversale (configurables)
ALTER TABLE passages_chrono_motifs DROP CONSTRAINT IF EXISTS passages_chrono_motifs_motif_check;
ALTER TABLE passages_chrono_motifs ADD CONSTRAINT passages_chrono_motifs_motif_check
  CHECK (motif IN ('civiere', 'personnel', 'chambre', 'dossier', 'saturation', 'nettoyage', 'technique', 'autre', 'triage', 'clinique', 'inconnue'));
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS transport_retard_marge_min int NOT NULL DEFAULT 30 CHECK (transport_retard_marge_min BETWEEN 0 AND 1440);
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS transfert_reponse_max_min int NOT NULL DEFAULT 60 CHECK (transfert_reponse_max_min BETWEEN 5 AND 2880);
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS placement_accepte_max_h int NOT NULL DEFAULT 24 CHECK (placement_accepte_max_h BETWEEN 1 AND 720);
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS connecteur_silence_max_min int NOT NULL DEFAULT 60 CHECK (connecteur_silence_max_min BETWEEN 5 AND 2880);

-- Chantier coordination, lot 2 (26 nov. 2026) : suivi des alertes et grille d'escalade
-- Chantier coordination, lot 2 « Coordonner » (26 nov. 2026) : cycle de vie des alertes de Vigilance.
-- Responsable et remplaçant (grille configurable), échéance, accusé de réception, action engagée (liste fermée),
-- escalade en cas de non-réponse, résolution confirmée par une personne. Un accusé n'est jamais une résolution.
CREATE TABLE IF NOT EXISTS suivis_alertes (
  id                bigserial PRIMARY KEY,
  etablissement_id  int  NOT NULL REFERENCES etablissements(id),
  cle               text NOT NULL,                      -- type:genre:ressource : un seul suivi ouvert par fait
  type              text NOT NULL,
  niveau            text NOT NULL CHECK (niveau IN ('eleve', 'modere', 'faible')),
  titre             text NOT NULL,
  objet             jsonb,
  statut            text NOT NULL DEFAULT 'ouverte' CHECK (statut IN ('ouverte', 'accusee', 'en_action', 'levee', 'resolue')),
  escalade_niveau   int  NOT NULL DEFAULT 0 CHECK (escalade_niveau BETWEEN 0 AND 5),
  responsable_role  text NOT NULL,
  remplacant_role   text,
  assigne_a         int REFERENCES utilisateurs(id),
  echeance          timestamptz NOT NULL,
  accuse_le         timestamptz, accuse_par int REFERENCES utilisateurs(id),
  action_code       text CHECK (action_code IN ('contact_responsable', 'relance_partenaire', 'ressource_mobilisee', 'reaffectation', 'escalade_demandee', 'attente_externe')),
  action_le         timestamptz, action_par int REFERENCES utilisateurs(id),
  levee_le          timestamptz,                         -- le fait n'est plus détecté (pas encore confirmé par une personne)
  resolue_le        timestamptz, resolue_par int REFERENCES utilisateurs(id),
  cree_le           timestamptz NOT NULL DEFAULT now(),
  version           int  NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS suivis_alertes_ouverts ON suivis_alertes (etablissement_id, cle) WHERE statut IN ('ouverte', 'accusee', 'en_action');
CREATE INDEX IF NOT EXISTS suivis_alertes_etab ON suivis_alertes (etablissement_id, cree_le DESC);
CREATE TABLE IF NOT EXISTS suivis_alertes_journal (
  id          bigserial PRIMARY KEY,
  suivi_id    bigint NOT NULL REFERENCES suivis_alertes(id),
  action      text NOT NULL,
  auteur_id   int REFERENCES utilisateurs(id),
  detail      jsonb NOT NULL DEFAULT '{}'::jsonb,
  cree_le     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS suivis_alertes_journal_suivi ON suivis_alertes_journal (suivi_id, id);
DROP TRIGGER IF EXISTS suivis_alertes_journal_immuable ON suivis_alertes_journal;
CREATE TRIGGER suivis_alertes_journal_immuable BEFORE UPDATE OR DELETE ON suivis_alertes_journal
  FOR EACH ROW EXECUTE FUNCTION journal_immuable();
-- Grille d'escalade par établissement (à défaut : grille proposée par le cahier nº 2, §5, dans src/suivi-alertes.js)
CREATE TABLE IF NOT EXISTS escalades_regles (
  etablissement_id int  NOT NULL REFERENCES etablissements(id),
  type             text NOT NULL,
  niveau           int  NOT NULL CHECK (niveau BETWEEN 0 AND 5),
  role             text NOT NULL CHECK (role IN ('coordonnateur', 'gestionnaire', 'entretien', 'admin_etab', 'equipe_soins')),
  delai_min        int  NOT NULL CHECK (delai_min BETWEEN 1 AND 1440),
  modifie_par      int REFERENCES utilisateurs(id),
  modifie_le       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (etablissement_id, type, niveau)
);

-- Chantier coordination, lot 5 « Quotes-parts » (26 nov. 2026, cahier « optimisation transversale » §3).
-- Saisie par un rôle autorisé, historique immuable (une ligne par modification). Aucune formule de marge : non définie officiellement.
-- Activé en démonstration et en recette seulement tant que les règles réelles ne sont pas confirmées par les autorités compétentes.
CREATE TABLE IF NOT EXISTS quotes_parts (
  id                bigserial PRIMARY KEY,
  etablissement_id  int  NOT NULL REFERENCES etablissements(id),
  ccs_id            int  REFERENCES organisations_secours(id),          -- CCS concerné, si la règle lui est propre
  autorite          text NOT NULL CHECK (length(autorite) BETWEEN 2 AND 120),
  valeur            int  NOT NULL CHECK (valeur BETWEEN 0 AND 500),     -- ambulances attribuées pour la période
  periode_min       int  NOT NULL CHECK (periode_min BETWEEN 15 AND 10080),
  valide_du         timestamptz NOT NULL,
  valide_au         timestamptz,
  exception         text CHECK (exception IN ('aucune', 'delestage_autorise', 'suspension_temporaire', 'protocole_regional')),
  source            text NOT NULL CHECK (source IN ('saisie_manuelle', 'connecteur', 'import')),
  fiabilite         text NOT NULL CHECK (fiabilite IN ('confirmee_autorite', 'declaree', 'a_verifier')),
  saisi_par         int  REFERENCES utilisateurs(id),
  saisi_le          timestamptz NOT NULL DEFAULT now(),
  CHECK (valide_au IS NULL OR valide_au > valide_du)
);
CREATE INDEX IF NOT EXISTS quotes_parts_etab ON quotes_parts (etablissement_id, saisi_le DESC);
DROP TRIGGER IF EXISTS quotes_parts_immuables ON quotes_parts;
CREATE TRIGGER quotes_parts_immuables BEFORE UPDATE OR DELETE ON quotes_parts FOR EACH ROW EXECUTE FUNCTION journal_immuable();

-- Chantier coordination, lot 6 (26 nov. 2026) : ruptures de couverture ambulancière (cahier « optimisation transversale » §10, scénario E).
-- Seuil de SIMULATION seulement (démo, recette) : aucun seuil officiel n'est inventé ; aucune mesure réglementaire déclenchée.
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS couverture_seuil_simulation int CHECK (couverture_seuil_simulation BETWEEN 0 AND 500);
CREATE TABLE IF NOT EXISTS ruptures_couverture (
  id                 bigserial PRIMARY KEY,
  config_id          int  NOT NULL REFERENCES config_pays(id),
  debut              timestamptz NOT NULL DEFAULT now(),
  fin                timestamptz,
  seuil              int  NOT NULL,
  disponibles_min    int  NOT NULL,
  immobilisees_max   int  NOT NULL,
  cause              text NOT NULL DEFAULT 'inconnue' CHECK (cause IN ('inconnue', 'immobilisations_hospitalieres', 'interventions_multiples', 'vehicules_hors_service', 'autre_documentee')),
  gravite            text NOT NULL DEFAULT 'simulation' CHECK (gravite IN ('simulation', 'moderee', 'elevee', 'critique')),
  mesure             text CHECK (mesure IN ('aucune', 'renfort_demande', 'redistribution_decidee', 'contingence_autorite', 'autre_documentee')),
  decide_par         int REFERENCES utilisateurs(id),
  decide_le          timestamptz,
  CHECK (fin IS NULL OR fin >= debut)
);
CREATE UNIQUE INDEX IF NOT EXISTS ruptures_couverture_ouverte ON ruptures_couverture (config_id) WHERE fin IS NULL;

-- Chantier coordination, complémentaire nº 3 (26 nov. 2026) : Mode crise, changements de destination et transports annulés comptés par résident.
ALTER TABLE evacuation_residents ADD COLUMN IF NOT EXISTS changements_destination int NOT NULL DEFAULT 0;
ALTER TABLE evacuation_residents ADD COLUMN IF NOT EXISTS departs_annules int NOT NULL DEFAULT 0;

-- Complémentaire nº 3, §12 (26 nov. 2026) : suspension réversible d'un connecteur défaillant, sans révocation ni arrêt d'Arrimo.
ALTER TABLE connecteurs ADD COLUMN IF NOT EXISTS suspendu_le timestamptz;
ALTER TABLE connecteurs ADD COLUMN IF NOT EXISTS suspendu_par int REFERENCES utilisateurs(id);
ALTER TABLE connecteurs ADD COLUMN IF NOT EXISTS motif_suspension text CHECK (motif_suspension IN ('erreurs_repetees', 'donnees_incoherentes', 'maintenance_partenaire', 'securite', 'autre'));

-- Complémentaire nº 3, §6 (26 nov. 2026) : relève entre équipes (jour, soir, nuit) ; transmission horodatée, accusée par l'équipe entrante.
CREATE TABLE IF NOT EXISTS releves_equipe (
  id                bigserial PRIMARY KEY,
  etablissement_id  int  NOT NULL REFERENCES etablissements(id),
  quart             text NOT NULL CHECK (quart IN ('jour', 'soir', 'nuit')),
  transmis_par      int  NOT NULL REFERENCES utilisateurs(id),
  transmis_le       timestamptz NOT NULL DEFAULT now(),
  contenu           jsonb NOT NULL,                       -- numéros et compteurs seulement, jamais de donnée clinique
  accuse_par        int REFERENCES utilisateurs(id),
  accuse_le         timestamptz
);
CREATE INDEX IF NOT EXISTS releves_equipe_etab ON releves_equipe (etablissement_id, transmis_le DESC);

-- Refonte unifiée, Chrono (26 nov. 2026) : objectifs internes Arrimo 15/30 et 5/10, configurables, affichés à côté des cibles MSSS
-- (jamais à leur place). Indicatifs, soumis à validation des établissements partenaires ; aucune prise en charge n'est pressée.
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS objectif_remise_min int NOT NULL DEFAULT 15 CHECK (objectif_remise_min BETWEEN 1 AND 240);
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS objectif_liberation_min int NOT NULL DEFAULT 30 CHECK (objectif_liberation_min BETWEEN 1 AND 480);
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS objectif_escalade_majeure_min int NOT NULL DEFAULT 45 CHECK (objectif_escalade_majeure_min BETWEEN 1 AND 600);
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS excellence_remise_min int NOT NULL DEFAULT 5 CHECK (excellence_remise_min BETWEEN 1 AND 240);
ALTER TABLE config_pays ADD COLUMN IF NOT EXISTS excellence_liberation_min int NOT NULL DEFAULT 10 CHECK (excellence_liberation_min BETWEEN 1 AND 480);

-- Refonte unifiée, design system (26 nov. 2026, maquette validée par Moustafa) : ambiance personnelle (Glacier, Horizon) en mode clair ;
-- Crépuscule = mode sombre. Préférence de chaque utilisateur, sans effet sur les couleurs métier (modules, mouvements, alertes).
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS ambiance text NOT NULL DEFAULT 'glacier' CHECK (ambiance IN ('glacier', 'horizon'));

-- Refonte unifiée, Pilotage « Impact et rentabilité » (26 nov. 2026). Paramètres économiques par établissement (devise libre :
-- CAD, XOF, EUR…), et économies CONSTATÉES saisies avec justificatif (immuables). Les valeurs estimées ne sont jamais des économies réelles.
CREATE TABLE IF NOT EXISTS parametres_economiques (
  etablissement_id int  NOT NULL REFERENCES etablissements(id),
  cle              text NOT NULL CHECK (cle IN ('cout_heure_ambulance', 'cout_journee_hospitalisation', 'cout_heure_administrative', 'minutes_par_suivi_automatise')),
  valeur           numeric(12,2) NOT NULL CHECK (valeur >= 0),
  devise           text NOT NULL DEFAULT 'CAD' CHECK (devise ~ '^[A-Z]{3}$'),
  source           text NOT NULL CHECK (length(source) BETWEEN 2 AND 200),
  modifie_par      int  REFERENCES utilisateurs(id),
  modifie_le       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (etablissement_id, cle)
);
CREATE TABLE IF NOT EXISTS economies_constatees (
  id               bigserial PRIMARY KEY,
  etablissement_id int  NOT NULL REFERENCES etablissements(id),
  periode_debut    date NOT NULL,
  periode_fin      date NOT NULL,
  categorie        text NOT NULL CHECK (categorie IN ('heures_ambulancieres', 'journees_nsa', 'capacite', 'administratif', 'autre')),
  montant          numeric(14,2) NOT NULL CHECK (montant >= 0),
  devise           text NOT NULL CHECK (devise ~ '^[A-Z]{3}$'),
  justificatif     text NOT NULL CHECK (length(justificatif) BETWEEN 5 AND 300),
  saisi_par        int  REFERENCES utilisateurs(id),
  saisi_le         timestamptz NOT NULL DEFAULT now(),
  CHECK (periode_fin >= periode_debut)
);
DROP TRIGGER IF EXISTS economies_constatees_immuables ON economies_constatees;
CREATE TRIGGER economies_constatees_immuables BEFORE UPDATE OR DELETE ON economies_constatees FOR EACH ROW EXECUTE FUNCTION journal_immuable();

-- Règle fondamentale de compatibilité des capacités (cahier nº 19, 26 nov. 2026) : une ressource incompatible n'est attribuée
-- qu'à titre exceptionnel, autorisé, justifié et tracé (registre immuable, lu par Sillage, Vigilance et le centre d'audit).
CREATE TABLE IF NOT EXISTS reaffectations_exceptionnelles (
  id                bigserial PRIMARY KEY,
  etablissement_id  int  NOT NULL REFERENCES etablissements(id),
  ressource_type    text NOT NULL CHECK (ressource_type IN ('lit', 'civiere')),
  ressource_id      int  NOT NULL,
  objet             text NOT NULL CHECK (objet IN ('demande_admission', 'prealerte', 'transfert', 'evacuation')),
  objet_id          int  NOT NULL,
  motif             text NOT NULL CHECK (motif IN ('debordement_capacite', 'urgence_vitale', 'decision_medicale', 'isolement_requis', 'autre_documente')),
  justification     text NOT NULL CHECK (length(justification) BETWEEN 5 AND 300),
  ecart             jsonb NOT NULL DEFAULT '{}'::jsonb,   -- ce qui n'était pas compatible (type, équipement), sans donnée clinique
  autorise_par      int  NOT NULL REFERENCES utilisateurs(id),
  cree_le           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reaffectations_etab ON reaffectations_exceptionnelles (etablissement_id, cree_le DESC);
DROP TRIGGER IF EXISTS reaffectations_immuables ON reaffectations_exceptionnelles;
CREATE TRIGGER reaffectations_immuables BEFORE UPDATE OR DELETE ON reaffectations_exceptionnelles FOR EACH ROW EXECUTE FUNCTION journal_immuable();
-- Exercice de formation isolé avec injection d'événements (complémentaire nº 3, §9 ; 26 nov. 2026).
-- Démonstration et recette seulement. Les événements injectés sont des messages d'exercice : aucun lit, civière ni transfert réel n'est modifié.
CREATE TABLE IF NOT EXISTS exercices (
  id                bigserial PRIMARY KEY,
  etablissement_id  int  NOT NULL REFERENCES etablissements(id),
  titre             text NOT NULL CHECK (length(titre) BETWEEN 2 AND 120),
  statut            text NOT NULL DEFAULT 'en_cours' CHECK (statut IN ('en_cours', 'termine')),
  cree_par          int  NOT NULL REFERENCES utilisateurs(id),
  debut_le          timestamptz NOT NULL DEFAULT now(),
  fin_le            timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS exercices_un_en_cours ON exercices (etablissement_id) WHERE statut = 'en_cours';
CREATE TABLE IF NOT EXISTS exercice_evenements (
  id                bigserial PRIMARY KEY,
  exercice_id       bigint NOT NULL REFERENCES exercices(id),
  type              text NOT NULL CHECK (type IN ('afflux_ambulances', 'lit_bloque', 'connecteur_silencieux', 'evacuation_partielle', 'transfert_sans_reponse', 'penurie_personnel')),
  injecte_par       int  NOT NULL REFERENCES utilisateurs(id),
  injecte_le        timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS exercice_reponses (
  id                bigserial PRIMARY KEY,
  evenement_id      bigint NOT NULL REFERENCES exercice_evenements(id),
  action            text NOT NULL CHECK (action IN ('escalader', 'reaffecter', 'demander_transfert', 'activer_crise', 'informer_reseau', 'suspendre_connecteur', 'rappeler_personnel', 'aucune_action')),
  repondu_par       int  NOT NULL REFERENCES utilisateurs(id),
  repondu_le        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS exercice_reponses_ev ON exercice_reponses (evenement_id, repondu_le);
DROP TRIGGER IF EXISTS exercice_evenements_immuables ON exercice_evenements;
CREATE TRIGGER exercice_evenements_immuables BEFORE UPDATE OR DELETE ON exercice_evenements FOR EACH ROW EXECUTE FUNCTION journal_immuable();
DROP TRIGGER IF EXISTS exercice_reponses_immuables ON exercice_reponses;
CREATE TRIGGER exercice_reponses_immuables BEFORE UPDATE OR DELETE ON exercice_reponses FOR EACH ROW EXECUTE FUNCTION journal_immuable();

-- Chrono T−5 (27 nov. 2026) : voir db/migrations/20261127-chrono-t5.sql
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS patient_etat text CHECK (patient_etat IS NULL OR patient_etat IN ('non_commence', 'en_cours', 'pret', 'retarde', 'indisponible', 'a_renouveler'));
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS patient_etat_motif text CHECK (patient_etat_motif IS NULL OR patient_etat_motif IN ('soins_en_cours', 'documents', 'personnel', 'examen', 'etat_clinique', 'autre'));
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS patient_etat_le timestamptz;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS patient_pret_le timestamptz;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS patient_pret_par int REFERENCES utilisateurs(id);
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS patient_pret_eta_min int;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS accueil_pret_le timestamptz;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS accueil_pret_par int REFERENCES utilisateurs(id);
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS accueil_pret_eta_min int;

-- Flotte CCS connectée (28 nov. 2026) : voir db/migrations/20261128-flotte-ccs.sql
ALTER TABLE missions_ccs ADD COLUMN IF NOT EXISTS recue_le timestamptz;
ALTER TABLE missions_ccs ADD COLUMN IF NOT EXISTS consultee_le timestamptz;
ALTER TABLE missions_ccs ADD COLUMN IF NOT EXISTS instructions text CHECK (instructions IS NULL OR length(instructions) <= 280);
ALTER TABLE missions_ccs ADD COLUMN IF NOT EXISTS destination_id int REFERENCES etablissements(id);
ALTER TABLE missions_ccs ADD COLUMN IF NOT EXISTS origine_id int REFERENCES etablissements(id);
ALTER TABLE missions_ccs ADD COLUMN IF NOT EXISTS destination_libelle text CHECK (destination_libelle IS NULL OR length(destination_libelle) <= 120);
CREATE TABLE IF NOT EXISTS messages_flotte (
  id                 bigserial PRIMARY KEY,
  unite_id           int  NOT NULL REFERENCES unites_secours(id),
  mission_id         int  REFERENCES missions_ccs(id),
  organisation_ccs_id int REFERENCES organisations_secours(id),
  sens               text NOT NULL CHECK (sens IN ('ccs', 'ambulance', 'etablissement')),
  etablissement_id   int  REFERENCES etablissements(id),   -- urgence ou hébergement concerné par la mission (émetteur ou destinataire)
  genre              text NOT NULL CHECK (genre IN ('message', 'instruction', 'destination', 'retard', 'incident', 'assistance', 'reception', 'remise_dispo', 'etape')),
  code_rapide        text CHECK (code_rapide IS NULL OR code_rapide ~ '^[a-z_]{2,40}$'),
  texte              text CHECK (texte IS NULL OR length(texte) <= 200),
  cle_idempotence    text CHECK (cle_idempotence IS NULL OR cle_idempotence ~ '^[A-Za-z0-9_-]{8,64}$'),
  cree_par           int  REFERENCES utilisateurs(id),
  cree_le            timestamptz NOT NULL DEFAULT now(),
  recu_le            timestamptz,
  lu_le              timestamptz,
  lu_par             int  REFERENCES utilisateurs(id),
  UNIQUE (unite_id, cle_idempotence)
);
CREATE INDEX IF NOT EXISTS messages_flotte_unite ON messages_flotte (unite_id, cree_le DESC);
CREATE TABLE IF NOT EXISTS seuils_flotte (
  organisation_id    int PRIMARY KEY REFERENCES organisations_secours(id),
  vigilance_min      int NOT NULL CHECK (vigilance_min BETWEEN 1 AND 600),
  escalade_min       int NOT NULL CHECK (escalade_min BETWEEN 2 AND 1440),
  modifie_par        text,
  modifie_le         timestamptz NOT NULL DEFAULT now(),
  CHECK (escalade_min > vigilance_min)
);
ALTER TABLE organisations_secours ADD COLUMN IF NOT EXISTS modules jsonb;
-- Entretien (28 nov. 2026) : début du nettoyage d'une civière, pour mesurer l'attente et la durée du nettoyage (comme pour les lits)
ALTER TABLE civieres ADD COLUMN IF NOT EXISTS nettoyage_debut timestamptz;
ALTER TABLE civieres ADD COLUMN IF NOT EXISTS nettoyage_debut timestamptz;
-- Mes tâches universel (28 nov. 2026) : heure du statut actuel et de l'affectation, tenues par la base quel que soit le module
ALTER TABLE taches_etab ADD COLUMN IF NOT EXISTS statut_depuis timestamptz;
ALTER TABLE taches_etab ADD COLUMN IF NOT EXISTS assigne_le timestamptz;
CREATE OR REPLACE FUNCTION taches_etab_horodatage() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN NEW.statut_depuis := COALESCE(NEW.statut_depuis, NEW.cree_le, now());
    IF NEW.assigne_a IS NOT NULL THEN NEW.assigne_le := COALESCE(NEW.assigne_le, now()); END IF;
  ELSE
    IF NEW.statut IS DISTINCT FROM OLD.statut THEN NEW.statut_depuis := now(); END IF;
    IF NEW.assigne_a IS DISTINCT FROM OLD.assigne_a THEN NEW.assigne_le := CASE WHEN NEW.assigne_a IS NULL THEN NULL ELSE now() END; END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS taches_etab_horodatage ON taches_etab;
CREATE TRIGGER taches_etab_horodatage BEFORE INSERT OR UPDATE ON taches_etab FOR EACH ROW EXECUTE FUNCTION taches_etab_horodatage();
-- Modèles de profils (28 nov. 2026) : un compte nominatif porte un modèle (registre universel src/registre-modules.js, PROFILS)
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS profil text CHECK (profil IS NULL OR profil ~ '^[a-z_]{2,40}$');
-- Cahier de stabilisation (29 nov. 2026) : affectation centralisée par le CCS ; colonnes ajoutées seulement (non destructif)
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS affectee_ccs_le timestamptz;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS affectee_ccs_par int REFERENCES utilisateurs(id);
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS reaffectations int NOT NULL DEFAULT 0;
-- Transfert interhospitalier → mission CCS (29 nov. 2026) : lien non destructif ; une seule demande ouverte par transfert
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS transfert_id int REFERENCES transferts(id);
CREATE INDEX IF NOT EXISTS demandes_transport_transfert ON demandes_transport (transfert_id) WHERE transfert_id IS NOT NULL;

-- Préalertes de transport (cahier de stabilisation du 29 nov. 2026, §6) : historique, reçue / consultée / prise en compte,
-- une seule par étape, cible et affectation (aucune répétition). Aucune donnée clinique.
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS eta_auto_min int;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS eta_auto_le timestamptz;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS eta_auto_cible text;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS eta_auto_source text;
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS eta_annoncee_le timestamptz;
CREATE TABLE IF NOT EXISTS prealertes_transport (
  id                  serial PRIMARY KEY,
  demande_id          int NOT NULL REFERENCES demandes_transport(id),
  etablissement_id    int NOT NULL REFERENCES etablissements(id),
  code                text NOT NULL CHECK (code IN ('affectee', 'acceptee', 'pris_en_charge', 'eta_10', 'eta_5', 'arrivee', 'retard', 'reaffectee', 'eta_indisponible')),
  cible               text NOT NULL DEFAULT '',
  cycle               int NOT NULL DEFAULT 0,
  eta_min             int,
  unite               text,
  cree_le             timestamptz NOT NULL DEFAULT now(),
  recue_le            timestamptz,
  consultee_le        timestamptz,
  consultee_par       int REFERENCES utilisateurs(id),
  prise_en_compte_le  timestamptz,
  prise_en_compte_par int REFERENCES utilisateurs(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS prealertes_transport_unique ON prealertes_transport (demande_id, etablissement_id, code, cible, cycle)
  WHERE code NOT IN ('retard', 'reaffectee');
CREATE INDEX IF NOT EXISTS prealertes_transport_etab ON prealertes_transport (etablissement_id, cree_le DESC);
-- Enchaînement de missions sur un même véhicule (« à la suite ») : la mission suivante ne part qu'après la fin de la précédente
ALTER TABLE demandes_transport ADD COLUMN IF NOT EXISTS suite_de int REFERENCES demandes_transport(id);
-- Postes de travail et fuseau par établissement (30 nov. 2026) : ajouts seulement, rejouable, non destructif
-- Heure locale selon la position : fuseau saisi (SH ou administration) > fuseau déduit de la position (latitude, longitude) > fuseau du pays
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS fuseau_saisi text CHECK (fuseau_saisi IS NULL OR fuseau_saisi ~ '^[A-Za-z_]+(/[A-Za-z0-9_+-]+){0,2}$');
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS fuseau_auto text CHECK (fuseau_auto IS NULL OR fuseau_auto ~ '^[A-Za-z_]+(/[A-Za-z0-9_+-]+){0,2}$');
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS fuseau_auto_le timestamptz;
-- Seuils Chrono par établissement et par type d'opération (minutes) ; absents = valeurs du profil de pays
ALTER TABLE etablissements ADD COLUMN IF NOT EXISTS seuils_operations jsonb NOT NULL DEFAULT '{}'::jsonb;
-- Poste de travail d'un employé dans un établissement : fonction, département, unité, étage, zone, quart (aucune donnée médicale)
CREATE TABLE IF NOT EXISTS utilisateur_postes (
  utilisateur_id   int NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  etablissement_id int NOT NULL REFERENCES etablissements(id) ON DELETE CASCADE,
  fonction         text CHECK (fonction IS NULL OR length(fonction) <= 80),
  departement      text CHECK (departement IS NULL OR length(departement) <= 80),
  unite            text CHECK (unite IS NULL OR length(unite) <= 80),
  etage            text CHECK (etage IS NULL OR length(etage) <= 20),
  zone             text CHECK (zone IS NULL OR length(zone) <= 80),
  quart_debut      time,
  quart_fin        time,
  modifie_le       timestamptz NOT NULL DEFAULT now(),
  modifie_par      int REFERENCES utilisateurs(id),
  PRIMARY KEY (utilisateur_id, etablissement_id)
);
-- Absences (30 nov. 2026) : période et motif administratif (jamais médical) ; les tâches ouvertes de l'absent reviennent à la file de son rôle
ALTER TABLE utilisateur_postes ADD COLUMN IF NOT EXISTS absent_du date;
ALTER TABLE utilisateur_postes ADD COLUMN IF NOT EXISTS absent_au date;
ALTER TABLE utilisateur_postes ADD COLUMN IF NOT EXISTS absence_motif text CHECK (absence_motif IS NULL OR absence_motif IN ('conge', 'formation', 'affectation', 'autre'));
-- Agenda des visites (refonte CHSLD, 2 déc. 2026) : même table que les demandes du portail des proches ; ajouts seulement.
-- Statuts : demandée, acceptée, horaire alternatif proposé, refusée, annulée, en cours, terminée ; visite spontanée enregistrée par le personnel.
ALTER TABLE demandes_visite DROP CONSTRAINT IF EXISTS demandes_visite_statut_check;
ALTER TABLE demandes_visite ADD CONSTRAINT demandes_visite_statut_check CHECK (statut IN ('demandee', 'acceptee', 'alternative_proposee', 'refusee', 'annulee', 'en_cours', 'terminee'));
ALTER TABLE demandes_visite ALTER COLUMN contact_id DROP NOT NULL;
ALTER TABLE demandes_visite ADD COLUMN IF NOT EXISTS alternative_le timestamptz;
ALTER TABLE demandes_visite ADD COLUMN IF NOT EXISTS arrivee_le timestamptz;
ALTER TABLE demandes_visite ADD COLUMN IF NOT EXISTS depart_le timestamptz;
ALTER TABLE demandes_visite ADD COLUMN IF NOT EXISTS spontanee boolean NOT NULL DEFAULT false;
ALTER TABLE demandes_visite ADD COLUMN IF NOT EXISTS visiteur_nom text CHECK (visiteur_nom IS NULL OR length(visiteur_nom) <= 80);
ALTER TABLE demandes_visite ADD COLUMN IF NOT EXISTS note text CHECK (note IS NULL OR length(note) <= 200);
ALTER TABLE demandes_visite ADD COLUMN IF NOT EXISTS modifie_le timestamptz NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS demandes_visite_agenda ON demandes_visite (etablissement_id, souhaitee_le);
ALTER TABLE demandes_visite ADD COLUMN IF NOT EXISTS qr_jeton text CHECK (qr_jeton IS NULL OR qr_jeton ~ '^[0-9a-f]{32}$');
-- Départs prévisionnels (refonte CHSLD, 2 déc. 2026, §12.4) : une prévision, jamais une décision clinique ni une libération de place.
-- { le, destination, motif, confirmation (envisage | probable | confirme), conditions, responsable_id, maj_le, maj_par } ; réel : date de sortie.
ALTER TABLE residents ADD COLUMN IF NOT EXISTS depart_prevu jsonb;
-- Notification « place libérée » : une seule fois par lit et par libération
CREATE TABLE IF NOT EXISTS places_liberees_notifiees (
  lit_id      int NOT NULL REFERENCES lits(id) ON DELETE CASCADE,
  libere_le   timestamptz NOT NULL,
  notifie_le  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lit_id, libere_le)
);
-- Chrono régional (cahier n° 3, 2 déc. 2026) : activation par région depuis SH ; aucun accès nominatif automatique.
ALTER TABLE regions ADD COLUMN IF NOT EXISTS chrono_regional boolean NOT NULL DEFAULT false;
ALTER TABLE regions ADD COLUMN IF NOT EXISTS chrono_provincial boolean NOT NULL DEFAULT false;
-- Régions de l'Ontario : créées par db/demo-ontario.js (démonstration seulement)
CREATE INDEX IF NOT EXISTS lits_nsa_actifs ON lits (etablissement_id) WHERE nsa_depuis IS NOT NULL AND etat = 'occupe';
CREATE INDEX IF NOT EXISTS etablissements_region ON etablissements (region_id) WHERE actif;
CREATE INDEX IF NOT EXISTS etablissements_region ON etablissements (region_id) WHERE actif;
-- Instantanés quotidiens par région (rapports et tendances ; avant/après implantation) : chiffres agrégés seulement, jamais de patient
CREATE TABLE IF NOT EXISTS chrono_regional_instantanes (
  region_id  int  NOT NULL REFERENCES regions(id) ON DELETE CASCADE,
  jour       date NOT NULL,
  totaux     jsonb NOT NULL,
  causes     jsonb NOT NULL DEFAULT '{}'::jsonb,
  interventions int NOT NULL DEFAULT 0,
  maj_le     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (region_id, jour)
);

-- =====================================================================================================
-- Continuité des soins et coordination des milieux de vie (cahier ultime du 4 déc. 2026) + addendum Arrimo Network.
-- Additive seulement : nouvelles tables, nouvelles colonnes facultatives. Aucune donnée existante modifiée.
-- Retour arrière : db/migrations/20261204-continuite-retour.sql (supprime seulement ce qui est créé ici).
-- =====================================================================================================

-- Résidents 360° : statut de présence détaillé, niveau de confirmation, source et heure de la dernière mise à jour.
-- Le statut historique (residents.statut) reste la seule règle des places : une absence ne libère jamais la chambre.
ALTER TABLE residents ADD COLUMN IF NOT EXISTS presence text CHECK (presence IS NULL OR presence IN ('present', 'absence_temporaire', 'transfert_preparation',
  'en_transport', 'aux_urgences', 'hospitalise', 'localisation_non_confirmee', 'retour_annonce', 'retour_preparation', 'de_retour', 'suivi_post_hospitalisation', 'sortie_definitive'));
ALTER TABLE residents ADD COLUMN IF NOT EXISTS presence_niveau text CHECK (presence_niveau IS NULL OR presence_niveau IN ('confirme', 'declare', 'previsionnel', 'inconnu'));
ALTER TABLE residents ADD COLUMN IF NOT EXISTS presence_source text CHECK (presence_source IS NULL OR length(presence_source) <= 80);
ALTER TABLE residents ADD COLUMN IF NOT EXISTS presence_maj_le timestamptz;
ALTER TABLE residents ADD COLUMN IF NOT EXISTS presence_maj_par int REFERENCES utilisateurs(id);
-- Empreinte d'identité (réconciliation entre établissements sans faire circuler le nom) : HMAC du nom, du prénom et de la date de naissance
ALTER TABLE residents ADD COLUMN IF NOT EXISTS identite_empreinte text CHECK (identite_empreinte IS NULL OR identite_empreinte ~ '^[0-9a-f]{64}$');
CREATE INDEX IF NOT EXISTS residents_empreinte ON residents (identite_empreinte) WHERE identite_empreinte IS NOT NULL;

-- Journal des événements métier (bus commun) : idempotent (clé unique), ordonné (id), consommateurs suivis, réconciliable.
CREATE TABLE IF NOT EXISTS evenements_metier (
  id               bigserial PRIMARY KEY,
  type             text NOT NULL CHECK (type ~ '^[A-Z][A-Za-z]{2,60}$'),
  cle              text NOT NULL UNIQUE CHECK (length(cle) BETWEEN 8 AND 160),
  etablissement_id int  REFERENCES etablissements(id),
  resident_id      int  REFERENCES residents(id),
  objet            text NOT NULL CHECK (objet IN ('parcours', 'intervention', 'incident', 'tache', 'resident', 'passerelle', 'reseau', 'message')),
  objet_id         int,
  survenu_le       timestamptz NOT NULL,
  saisi_le         timestamptz NOT NULL DEFAULT now(),
  par              int  REFERENCES utilisateurs(id),
  niveau           text NOT NULL DEFAULT 'confirme' CHECK (niveau IN ('confirme', 'declare', 'previsionnel', 'inconnu')),
  source           text NOT NULL DEFAULT 'arrimo' CHECK (length(source) <= 40),
  charge           jsonb NOT NULL DEFAULT '{}'::jsonb,
  consommateurs    jsonb NOT NULL DEFAULT '{}'::jsonb,
  a_reprendre      boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS evenements_metier_etab ON evenements_metier (etablissement_id, id DESC);
CREATE INDEX IF NOT EXISTS evenements_metier_objet ON evenements_metier (objet, objet_id, id);
CREATE INDEX IF NOT EXISTS evenements_metier_reprise ON evenements_metier (id) WHERE a_reprendre;

-- Parcours hospitaliers autonomes : fonctionnent même si l'hôpital n'utilise pas Arrimo.
CREATE SEQUENCE IF NOT EXISTS parcours_seq;
CREATE TABLE IF NOT EXISTS parcours_hospitaliers (
  id               serial PRIMARY KEY,
  numero           text NOT NULL UNIQUE,
  etablissement_id int  NOT NULL REFERENCES etablissements(id),
  resident_id      int  NOT NULL REFERENCES residents(id),
  resident_ref     text NOT NULL,
  hopital_id       int  REFERENCES etablissements(id),
  hopital_libre    text CHECK (hopital_libre IS NULL OR length(hopital_libre) BETWEEN 2 AND 120),
  coordination_id  int,
  etape            text NOT NULL DEFAULT 'signale' CHECK (etape IN ('signale', 'decision', 'fiche_liaison', 'transport', 'depart', 'arrivee_urgences',
                     'hospitalisation', 'suivi', 'retour_annonce', 'retour_preparation', 'transport_retour', 'arrivee_retour', 'reprise_services', 'cloture')),
  statut           text NOT NULL DEFAULT 'ouvert' CHECK (statut IN ('ouvert', 'clos', 'annule')),
  urgence_911      boolean NOT NULL DEFAULT false,
  retour_prevu_le  timestamptz,
  retour_niveau    text CHECK (retour_niveau IS NULL OR retour_niveau IN ('confirme', 'declare', 'previsionnel', 'inconnu')),
  retour_imprevu   boolean NOT NULL DEFAULT false,
  suivi_post_jours int  NOT NULL DEFAULT 7 CHECK (suivi_post_jours BETWEEN 0 AND 90),
  suivi_fin_le     timestamptz,
  cle_idempotence  text CHECK (cle_idempotence IS NULL OR cle_idempotence ~ '^[A-Za-z0-9_-]{8,64}$'),
  motif_cloture    text CHECK (motif_cloture IS NULL OR motif_cloture IN ('retour_termine', 'sortie_definitive', 'transfert_autre_milieu', 'annule_erreur', 'deces', 'autre')),
  version          int  NOT NULL DEFAULT 1,
  cree_par         int  REFERENCES utilisateurs(id),
  cree_le          timestamptz NOT NULL DEFAULT now(),
  modifie_le       timestamptz NOT NULL DEFAULT now(),
  clos_le          timestamptz,
  CHECK (hopital_id IS NOT NULL OR hopital_libre IS NOT NULL),
  UNIQUE (etablissement_id, cle_idempotence)
);
CREATE UNIQUE INDEX IF NOT EXISTS parcours_un_ouvert ON parcours_hospitaliers (resident_id) WHERE statut = 'ouvert';
CREATE INDEX IF NOT EXISTS parcours_etab ON parcours_hospitaliers (etablissement_id, statut, cree_le DESC);
-- Informations reçues ou saisies : confirmées, déclarées, prévisionnelles ou inconnues ; source et heure ; corrections tracées (jamais d'écrasement)
CREATE TABLE IF NOT EXISTS parcours_informations (
  id            bigserial PRIMARY KEY,
  parcours_id   int  NOT NULL REFERENCES parcours_hospitaliers(id),
  etape         text NOT NULL,
  niveau        text NOT NULL CHECK (niveau IN ('confirme', 'declare', 'previsionnel', 'inconnu')),
  source        text NOT NULL CHECK (source IN ('appel', 'courriel', 'telecopie', 'passerelle', 'arrimo', 'connect', 'sur_place', 'autre')),
  source_detail text CHECK (source_detail IS NULL OR length(source_detail) <= 120),
  contenu       text CHECK (contenu IS NULL OR length(contenu) <= 500),
  survenu_le    timestamptz NOT NULL,
  saisi_le      timestamptz NOT NULL DEFAULT now(),
  par           int  REFERENCES utilisateurs(id),
  par_passerelle int,
  corrige_id    bigint REFERENCES parcours_informations(id),
  motif_correction text CHECK (motif_correction IS NULL OR length(motif_correction) <= 200)
);
CREATE INDEX IF NOT EXISTS parcours_informations_p ON parcours_informations (parcours_id, saisi_le);
-- Tableau de préparation du retour : confirmé, en attente, non applicable, à vérifier. Jamais une autorisation de sortie médicale.
CREATE TABLE IF NOT EXISTS retour_preparation (
  parcours_id   int  NOT NULL REFERENCES parcours_hospitaliers(id),
  code          text NOT NULL CHECK (code IN ('conge_communique', 'prevision_arrivee', 'transport', 'chambre', 'personnel_responsable', 'documents_sortie',
                  'consignes', 'equipements', 'interventions_prescrites', 'pharmacie', 'services_domicile', 'proches_informes')),
  statut        text NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('confirme', 'en_attente', 'non_applicable', 'a_verifier')),
  note          text CHECK (note IS NULL OR length(note) <= 200),
  responsable_id int REFERENCES utilisateurs(id),
  maj_le        timestamptz NOT NULL DEFAULT now(),
  maj_par       int REFERENCES utilisateurs(id),
  PRIMARY KEY (parcours_id, code)
);

-- Interventions (internes et externes) : un seul moteur ; une intervention externe EST une demande de coordination externe.
CREATE SEQUENCE IF NOT EXISTS intervention_seq;
CREATE TABLE IF NOT EXISTS interventions (
  id               serial PRIMARY KEY,
  numero           text NOT NULL UNIQUE,
  etablissement_id int  NOT NULL REFERENCES etablissements(id),
  resident_id      int  REFERENCES residents(id),
  resident_ref     text,
  portee           text NOT NULL CHECK (portee IN ('interne', 'externe')),
  type_service     text NOT NULL CHECK (type_service IN ('soins_infirmiers', 'visite_medicale', 'aide_domicile', 'readaptation', 'pharmacie', 'laboratoire',
                     'transport', 'evaluation', 'accompagnement', 'entretien', 'autre')),
  titre            text NOT NULL CHECK (length(titre) BETWEEN 2 AND 160),
  consignes        text CHECK (consignes IS NULL OR length(consignes) <= 500),
  partenaire_organisation_id int REFERENCES organisations_secours(id),
  partenaire_etablissement_id int REFERENCES etablissements(id),
  partenaire_libre text CHECK (partenaire_libre IS NULL OR length(partenaire_libre) BETWEEN 2 AND 120),
  responsable_id   int  REFERENCES utilisateurs(id),
  assigne_role     text CHECK (assigne_role IS NULL OR assigne_role IN ('coordonnateur', 'equipe_soins', 'admin_etab', 'entretien')),
  acte_reserve     boolean NOT NULL DEFAULT false,
  priorite         text NOT NULL DEFAULT 'routine' CHECK (priorite IN ('routine', 'prioritaire', 'urgente')),
  priorite_validee_par int REFERENCES utilisateurs(id),
  statut           text NOT NULL DEFAULT 'demandee' CHECK (statut IN ('demandee', 'transmise', 'recue', 'acceptee', 'planifiee', 'en_cours', 'realisee', 'confirmee',
                     'refusee', 'annulee', 'reportee', 'non_realisee')),
  prevue_le        timestamptz,
  echeance         timestamptz,
  serie            text,
  recurrence       text CHECK (recurrence IS NULL OR recurrence IN ('quotidienne', 'hebdomadaire')),
  motif            text CHECK (motif IS NULL OR motif IN ('capacite_insuffisante', 'hors_territoire', 'service_non_offert', 'resident_absent', 'resident_hospitalise',
                     'refus_resident', 'intervenant_absent', 'reporte_partenaire', 'doublon', 'plus_necessaire', 'autre')),
  parcours_id      int  REFERENCES parcours_hospitaliers(id),
  incident_id      int,
  modele           text CHECK (modele IS NULL OR length(modele) <= 60),
  cle_idempotence  text CHECK (cle_idempotence IS NULL OR cle_idempotence ~ '^[A-Za-z0-9_-]{8,64}$'),
  version          int  NOT NULL DEFAULT 1,
  cree_par         int  REFERENCES utilisateurs(id),
  cree_le          timestamptz NOT NULL DEFAULT now(),
  modifie_le       timestamptz NOT NULL DEFAULT now(),
  realisee_le      timestamptz,
  confirmee_le     timestamptz,
  confirmee_par    int REFERENCES utilisateurs(id),
  CHECK (portee = 'interne' OR partenaire_organisation_id IS NOT NULL OR partenaire_etablissement_id IS NOT NULL OR partenaire_libre IS NOT NULL),
  UNIQUE (etablissement_id, cle_idempotence)
);
CREATE INDEX IF NOT EXISTS interventions_etab ON interventions (etablissement_id, statut, prevue_le);
CREATE INDEX IF NOT EXISTS interventions_partenaire ON interventions (partenaire_organisation_id, statut) WHERE partenaire_organisation_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS interventions_partenaire_etab ON interventions (partenaire_etablissement_id, statut) WHERE partenaire_etablissement_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS intervention_historique (
  id              bigserial PRIMARY KEY,
  intervention_id int  NOT NULL REFERENCES interventions(id),
  de              text,
  vers            text NOT NULL,
  motif           text,
  commentaire     text CHECK (commentaire IS NULL OR length(commentaire) <= 300),
  par             int  REFERENCES utilisateurs(id),
  par_organisation text,
  le              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS intervention_historique_i ON intervention_historique (intervention_id, le);
-- Disponibilités des partenaires : déclarées (par le partenaire) ou confirmées (vérifiées par une personne) ; jamais présumées
CREATE TABLE IF NOT EXISTS partenaires_disponibilites (
  id               serial PRIMARY KEY,
  etablissement_id int  NOT NULL REFERENCES etablissements(id),
  partenaire_organisation_id int REFERENCES organisations_secours(id),
  partenaire_libre text CHECK (partenaire_libre IS NULL OR length(partenaire_libre) BETWEEN 2 AND 120),
  type_service     text NOT NULL,
  du               timestamptz NOT NULL,
  au               timestamptz NOT NULL,
  niveau           text NOT NULL DEFAULT 'declaree' CHECK (niveau IN ('declaree', 'confirmee')),
  source           text NOT NULL CHECK (source IN ('appel', 'courriel', 'passerelle', 'arrimo', 'autre')),
  confirmee_par    int REFERENCES utilisateurs(id),
  confirmee_le     timestamptz,
  cree_par         int REFERENCES utilisateurs(id),
  cree_le          timestamptz NOT NULL DEFAULT now(),
  CHECK (au > du),
  CHECK (partenaire_organisation_id IS NOT NULL OR partenaire_libre IS NOT NULL)
);

-- Incidents opérationnels : ne remplacent pas les registres réglementaires (AH-223, etc.).
CREATE SEQUENCE IF NOT EXISTS incident_seq;
CREATE TABLE IF NOT EXISTS incidents (
  id               serial PRIMARY KEY,
  numero           text NOT NULL UNIQUE,
  etablissement_id int  NOT NULL REFERENCES etablissements(id),
  resident_id      int  REFERENCES residents(id),
  type             text NOT NULL CHECK (type IN ('chute', 'absence_inhabituelle', 'intervention_non_realisee', 'transport_manque', 'retard_important', 'retour_imprevu',
                     'defaut_transmission', 'preparation_chambre', 'autre')),
  type_autre       text CHECK (type_autre IS NULL OR length(type_autre) <= 80),
  urgent           boolean NOT NULL DEFAULT false,
  description      text CHECK (description IS NULL OR length(description) <= 500),
  survenu_le       timestamptz NOT NULL,
  signale_le       timestamptz NOT NULL DEFAULT now(),
  signale_par      int  REFERENCES utilisateurs(id),
  responsable_id   int  REFERENCES utilisateurs(id),
  statut           text NOT NULL DEFAULT 'ouvert' CHECK (statut IN ('ouvert', 'en_suivi', 'clos')),
  registre_reglementaire boolean NOT NULL DEFAULT false,
  cloture_motif    text CHECK (cloture_motif IS NULL OR length(cloture_motif) <= 300),
  clos_le          timestamptz,
  clos_par         int  REFERENCES utilisateurs(id),
  version          int  NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS incidents_etab ON incidents (etablissement_id, statut, signale_le DESC);
CREATE TABLE IF NOT EXISTS incident_actions (
  id           bigserial PRIMARY KEY,
  incident_id  int  NOT NULL REFERENCES incidents(id),
  action       text NOT NULL CHECK (length(action) BETWEEN 2 AND 300),
  par          int  REFERENCES utilisateurs(id),
  le           timestamptz NOT NULL DEFAULT now()
);

-- Tâches transversales : origine, dépendance, récurrence (colonnes facultatives ; l'ancien moteur reste le même)
ALTER TABLE taches_etab DROP CONSTRAINT IF EXISTS taches_etab_type_check;
ALTER TABLE taches_etab ADD CONSTRAINT taches_etab_type_check CHECK (type IN ('entretien', 'preparation_chambre', 'administratif', 'transmission', 'relance', 'demande_famille', 'suivi', 'intervention'));
ALTER TABLE taches_etab ADD COLUMN IF NOT EXISTS origine_type text CHECK (origine_type IS NULL OR origine_type IN ('resident', 'admission', 'transfert', 'parcours', 'retour', 'intervention', 'incident', 'transport', 'chambre', 'demande_externe'));
ALTER TABLE taches_etab ADD COLUMN IF NOT EXISTS origine_id int;
ALTER TABLE taches_etab ADD COLUMN IF NOT EXISTS depend_de int REFERENCES taches_etab(id);
ALTER TABLE taches_etab ADD COLUMN IF NOT EXISTS recurrence text CHECK (recurrence IS NULL OR recurrence IN ('quotidienne', 'hebdomadaire'));
ALTER TABLE taches_etab ADD COLUMN IF NOT EXISTS escalade_le timestamptz;
CREATE INDEX IF NOT EXISTS taches_etab_origine ON taches_etab (origine_type, origine_id) WHERE origine_type IS NOT NULL;
CREATE TABLE IF NOT EXISTS tache_commentaires (
  id        bigserial PRIMARY KEY,
  tache_id  int  NOT NULL REFERENCES taches_etab(id),
  texte     text NOT NULL CHECK (length(texte) BETWEEN 1 AND 500),
  par       int  NOT NULL REFERENCES utilisateurs(id),
  le        timestamptz NOT NULL DEFAULT now()
);

-- Arrimo Passerelle (mode 2) : accès externe nominatif, limité, temporaire, révocable, journalisé. Le jeton n'est jamais dans l'adresse
-- envoyée au serveur (fragment #) ; il est conservé haché ; un code à 6 chiffres transmis séparément authentifie le destinataire.
CREATE TABLE IF NOT EXISTS passerelle_acces (
  id               serial PRIMARY KEY,
  etablissement_id int  NOT NULL REFERENCES etablissements(id),
  objet            text NOT NULL CHECK (objet IN ('parcours', 'intervention')),
  objet_id         int  NOT NULL,
  destinataire_nom text NOT NULL CHECK (length(destinataire_nom) BETWEEN 2 AND 120),
  destinataire_organisation text NOT NULL CHECK (length(destinataire_organisation) BETWEEN 2 AND 120),
  jeton_hash       text NOT NULL UNIQUE CHECK (jeton_hash ~ '^[0-9a-f]{64}$'),
  code_hash        text NOT NULL CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  droits           text[] NOT NULL DEFAULT '{consulter}' CHECK (droits <@ ARRAY['consulter', 'repondre']::text[]),
  expire_le        timestamptz NOT NULL,
  max_utilisations int  NOT NULL DEFAULT 30 CHECK (max_utilisations BETWEEN 1 AND 200),
  utilisations     int  NOT NULL DEFAULT 0,
  echecs           int  NOT NULL DEFAULT 0,
  revoque_le       timestamptz,
  revoque_par      int REFERENCES utilisateurs(id),
  cree_par         int REFERENCES utilisateurs(id),
  cree_le          timestamptz NOT NULL DEFAULT now(),
  derniere_utilisation_le timestamptz
);
CREATE INDEX IF NOT EXISTS passerelle_acces_objet ON passerelle_acces (objet, objet_id);
CREATE TABLE IF NOT EXISTS passerelle_journal (
  id         bigserial PRIMARY KEY,
  acces_id   int REFERENCES passerelle_acces(id),
  action     text NOT NULL,
  resultat   text NOT NULL CHECK (resultat IN ('ok', 'refuse')),
  ip_empreinte text,
  le         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS passerelle_journal_acces ON passerelle_journal (acces_id, le);

-- Addendum Arrimo Network : réseaux de coordination (un établissement peut en rejoindre plusieurs), conventions de partage entre
-- organisations (configurées dans SH), messagerie interétablissements, liens d'identité (réconciliation sans doublon).
CREATE TABLE IF NOT EXISTS reseaux_coordination (
  id         serial PRIMARY KEY,
  code       text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9-]{2,24}$'),
  nom        text NOT NULL CHECK (length(nom) BETWEEN 2 AND 120),
  type       text NOT NULL CHECK (type IN ('groupe_prive', 'territorial', 'regional', 'provincial', 'thematique')),
  region_id  int REFERENCES regions(id),
  province   text CHECK (province IS NULL OR province ~ '^[A-Z]{2}(-[A-Z]{2})?$'),
  actif      boolean NOT NULL DEFAULT true,
  cree_le    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS reseau_membres (
  reseau_id        int NOT NULL REFERENCES reseaux_coordination(id) ON DELETE CASCADE,
  etablissement_id int REFERENCES etablissements(id),
  organisation_id  int REFERENCES organisations_secours(id),
  statut           text NOT NULL DEFAULT 'actif' CHECK (statut IN ('invite', 'actif', 'suspendu')),
  depuis           timestamptz NOT NULL DEFAULT now(),
  CHECK ((etablissement_id IS NULL) <> (organisation_id IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS reseau_membres_etab ON reseau_membres (reseau_id, etablissement_id) WHERE etablissement_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS reseau_membres_org ON reseau_membres (reseau_id, organisation_id) WHERE organisation_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS conventions_partage (
  id               serial PRIMARY KEY,
  etablissement_id int NOT NULL REFERENCES etablissements(id),
  partenaire_etablissement_id int REFERENCES etablissements(id),
  partenaire_organisation_id  int REFERENCES organisations_secours(id),
  reseau_id        int REFERENCES reseaux_coordination(id),
  services         text[] NOT NULL CHECK (services <@ ARRAY['parcours', 'interventions', 'transferts', 'messagerie', 'bourse', 'evenements']::text[] AND cardinality(services) > 0),
  niveau           text NOT NULL DEFAULT 'reference' CHECK (niveau IN ('reference', 'liaison_minimale')),
  debut            date NOT NULL DEFAULT current_date,
  fin              date,
  statut           text NOT NULL DEFAULT 'active' CHECK (statut IN ('active', 'suspendue', 'terminee')),
  cree_le          timestamptz NOT NULL DEFAULT now(),
  modifie_le       timestamptz NOT NULL DEFAULT now(),
  CHECK ((partenaire_etablissement_id IS NULL) <> (partenaire_organisation_id IS NULL)),
  CHECK (fin IS NULL OR fin >= debut)
);
CREATE INDEX IF NOT EXISTS conventions_partage_e ON conventions_partage (etablissement_id) WHERE statut = 'active';
CREATE INDEX IF NOT EXISTS conventions_partage_pe ON conventions_partage (partenaire_etablissement_id) WHERE statut = 'active';
CREATE INDEX IF NOT EXISTS conventions_partage_po ON conventions_partage (partenaire_organisation_id) WHERE statut = 'active';
CREATE TABLE IF NOT EXISTS messages_inter (
  id                 bigserial PRIMARY KEY,
  fil_id             bigint REFERENCES messages_inter(id),
  de_etablissement_id int REFERENCES etablissements(id),
  de_organisation_id int REFERENCES organisations_secours(id),
  a_etablissement_id int REFERENCES etablissements(id),
  a_organisation_id  int REFERENCES organisations_secours(id),
  objet              text CHECK (objet IS NULL OR objet IN ('parcours', 'intervention', 'transfert', 'general')),
  objet_numero       text CHECK (objet_numero IS NULL OR objet_numero ~ '^[A-Z]{2}-[0-9]{4,6}$'),
  sujet              text CHECK (sujet IS NULL OR length(sujet) <= 120),
  corps              text NOT NULL CHECK (length(corps) BETWEEN 1 AND 2000),
  auteur_id          int NOT NULL REFERENCES utilisateurs(id),
  cree_le            timestamptz NOT NULL DEFAULT now(),
  lu_le              timestamptz,
  lu_par             int REFERENCES utilisateurs(id),
  CHECK ((de_etablissement_id IS NULL) <> (de_organisation_id IS NULL)),
  CHECK ((a_etablissement_id IS NULL) <> (a_organisation_id IS NULL))
);
CREATE INDEX IF NOT EXISTS messages_inter_a_e ON messages_inter (a_etablissement_id, cree_le DESC);
CREATE INDEX IF NOT EXISTS messages_inter_de_e ON messages_inter (de_etablissement_id, cree_le DESC);
CREATE TABLE IF NOT EXISTS identites_liens (
  id                  serial PRIMARY KEY,
  resident_source_id  int NOT NULL REFERENCES residents(id),
  resident_cible_id   int NOT NULL REFERENCES residents(id),
  methode             text NOT NULL CHECK (methode IN ('empreinte_confirmee', 'transfert', 'manuel')),
  confirme_par        int REFERENCES utilisateurs(id),
  confirme_le         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (resident_source_id, resident_cible_id),
  CHECK (resident_source_id <> resident_cible_id)
);

-- Paramètres du module continuité (seuils de Vigilance et de Chrono, configurables par établissement)
ALTER TABLE parametres_modules DROP CONSTRAINT IF EXISTS parametres_modules_module_check;
ALTER TABLE parametres_modules ADD CONSTRAINT parametres_modules_module_check CHECK (module IN ('taches', 'nettoyage', 'og_voix', 'continuite'));

-- =====================================================================================================
-- Trajectoires interétablissements (demande du 5 déc. 2026) : changements de milieu de vie et admissions (RPA, RI, RTF, CHSLD,
-- hôpital → milieu de vie), avec ou sans mécanisme d'accès à l'hébergement (MAH). Les hospitalisations, retours, transferts entre
-- CHSLD, orientations NSA et demandes de services restent dans leurs modules : la vue unifiée les classe sans les dupliquer.
-- Aucune donnée clinique : codes, dates, établissements, référence du résident ; identité fictive en démo et recette seulement.
-- =====================================================================================================
ALTER TABLE organisations_secours DROP CONSTRAINT IF EXISTS organisations_secours_profils_check;
ALTER TABLE organisations_secours ADD CONSTRAINT organisations_secours_profils_check CHECK (profils <@ ARRAY['ccs', 'ambulance', 'visites', 'mah']::text[]);
ALTER TABLE connecteurs ADD COLUMN IF NOT EXISTS organisation_id int REFERENCES organisations_secours(id);
ALTER TABLE connecteurs DROP CONSTRAINT IF EXISTS connecteurs_portees_check;
ALTER TABLE connecteurs ADD CONSTRAINT connecteurs_portees_check CHECK (portees <@ ARRAY['adt', 'hl7v2', 'fhir', 'mah']::text[]);
ALTER TABLE evenements_metier DROP CONSTRAINT IF EXISTS evenements_metier_objet_check;
ALTER TABLE evenements_metier ADD CONSTRAINT evenements_metier_objet_check CHECK (objet IN ('parcours', 'intervention', 'incident', 'tache', 'resident', 'passerelle', 'reseau', 'message', 'trajectoire'));
CREATE SEQUENCE IF NOT EXISTS trajectoire_seq;
CREATE TABLE IF NOT EXISTS trajectoires (
  id                  serial PRIMARY KEY,
  numero              text NOT NULL UNIQUE CHECK (numero ~ '^TR-[0-9]{5,6}$'),
  type                text NOT NULL CHECK (type IN ('admission_permanente', 'hebergement_temporaire', 'changement_milieu')),
  circuit             text NOT NULL CHECK (circuit IN ('mah', 'direct')),
  origine_id          int  REFERENCES etablissements(id),
  origine_genre       text NOT NULL CHECK (origine_genre IN ('rpa', 'ri', 'rtf', 'chsld', 'maison_aines', 'hopital', 'domicile')),
  destination_id      int  REFERENCES etablissements(id),
  destination_genre   text NOT NULL CHECK (destination_genre IN ('rpa', 'ri', 'rtf', 'chsld_public', 'chsld_conventionne', 'chsld_prive', 'maison_aines')),
  mah_organisation_id int  REFERENCES organisations_secours(id),
  resident_id         int  REFERENCES residents(id),
  hopital_lit_id      int  REFERENCES lits(id),
  reference           text NOT NULL CHECK (length(reference) BETWEEN 3 AND 40),
  identite            jsonb,
  etape               text NOT NULL DEFAULT 'demande' CHECK (etape IN ('demande', 'evaluation_requise', 'evaluation_realisee', 'orientation_autorisee', 'attente_place',
                        'place_confirmee', 'preparation', 'transport', 'reception', 'admission_terminee')),
  statut              text NOT NULL DEFAULT 'en_cours' CHECK (statut IN ('en_cours', 'terminee', 'refusee', 'annulee')),
  motif               text CHECK (motif IS NULL OR motif IN ('non_admissible', 'capacite_insuffisante', 'aucune_place', 'besoin_non_couvert', 'choix_usager',
                        'dossier_incomplet', 'etat_change', 'deces', 'doublon', 'consentement_retire', 'autre')),
  retard_motif        text CHECK (retard_motif IS NULL OR retard_motif IN ('evaluation_en_attente', 'aucune_place', 'transport_indisponible', 'chambre_non_prete',
                        'documents_manquants', 'famille_indisponible', 'autre')),
  retard_le           timestamptz,
  consentement_par    text NOT NULL CHECK (consentement_par IN ('usager', 'representant')),
  consentement_le     timestamptz NOT NULL,
  consentement_saisi_par int REFERENCES utilisateurs(id),
  fin_prevue_le       date,
  lit_id              int  REFERENCES lits(id),
  resident_destination_id int REFERENCES residents(id),
  demande_transport_id int,
  cle_idempotence     text UNIQUE CHECK (cle_idempotence IS NULL OR cle_idempotence ~ '^[A-Za-z0-9_-]{8,64}$'),
  version             int  NOT NULL DEFAULT 1,
  cree_par            int  REFERENCES utilisateurs(id),
  cree_le             timestamptz NOT NULL DEFAULT now(),
  modifie_le          timestamptz NOT NULL DEFAULT now(),
  close_le            timestamptz,
  CHECK (origine_id IS NOT NULL OR origine_genre = 'domicile'),
  CHECK (origine_id IS NULL OR destination_id IS NULL OR origine_id <> destination_id),
  CHECK (circuit = 'direct' OR mah_organisation_id IS NOT NULL),
  CHECK (identite IS NULL OR jsonb_typeof(identite) = 'object')
);
CREATE UNIQUE INDEX IF NOT EXISTS trajectoires_ouverte_resident ON trajectoires (resident_id) WHERE statut = 'en_cours' AND resident_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS trajectoires_origine ON trajectoires (origine_id, statut);
CREATE INDEX IF NOT EXISTS trajectoires_destination ON trajectoires (destination_id, statut);
CREATE INDEX IF NOT EXISTS trajectoires_mah ON trajectoires (mah_organisation_id, statut);
CREATE TABLE IF NOT EXISTS trajectoire_etapes (
  id               bigserial PRIMARY KEY,
  trajectoire_id   int  NOT NULL REFERENCES trajectoires(id),
  etape            text NOT NULL,
  evenement        text NOT NULL CHECK (evenement IN ('etape', 'refus', 'annulation', 'retard', 'place_declinee')),
  acteur           text NOT NULL CHECK (acteur IN ('origine', 'destination', 'mah', 'connecteur')),
  etablissement_id int  REFERENCES etablissements(id),
  organisation_id  int  REFERENCES organisations_secours(id),
  connecteur_id    int  REFERENCES connecteurs(id),
  par              int  REFERENCES utilisateurs(id),
  source           text NOT NULL DEFAULT 'arrimo' CHECK (source IN ('arrimo', 'connect', 'appel', 'courriel', 'sur_place', 'autre')),
  motif            text,
  reference_externe text CHECK (reference_externe IS NULL OR reference_externe ~ '^[A-Za-z0-9_.:-]{1,64}$'),
  survenu_le       timestamptz NOT NULL DEFAULT now(),
  saisi_le         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trajectoire_etapes_t ON trajectoire_etapes (trajectoire_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS trajectoire_etapes_ext ON trajectoire_etapes (connecteur_id, reference_externe) WHERE reference_externe IS NOT NULL;
ALTER TABLE organisations_secours DROP CONSTRAINT IF EXISTS organisations_secours_type_check;
ALTER TABLE organisations_secours ADD CONSTRAINT organisations_secours_type_check
  CHECK (type IN ('ccs', 'ambulancier', 'urgences_sante', 'premiers_repondants', 'transport_adapte', 'prestataire', 'mah'));
-- Type de parcours hospitalier (5 déc. 2026) : hospitalisation urgente (défaut) ou planifiée
ALTER TABLE parcours_hospitaliers ADD COLUMN IF NOT EXISTS nature text NOT NULL DEFAULT 'urgente' CHECK (nature IN ('urgente', 'planifiee'));
