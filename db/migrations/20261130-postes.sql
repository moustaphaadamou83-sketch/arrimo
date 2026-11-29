-- Postes de travail et fuseau par établissement (30 nov. 2026) : ajouts seulement, rejouable, non destructif
BEGIN;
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
COMMIT;
