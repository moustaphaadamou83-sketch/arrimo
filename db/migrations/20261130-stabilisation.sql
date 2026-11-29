BEGIN;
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
COMMIT;
