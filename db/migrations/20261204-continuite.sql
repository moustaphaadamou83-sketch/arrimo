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
