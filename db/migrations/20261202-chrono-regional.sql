-- Chrono régional (cahier n° 3, 2 déc. 2026) : activation par région depuis SH ; aucun accès nominatif automatique.
ALTER TABLE regions ADD COLUMN IF NOT EXISTS chrono_regional boolean NOT NULL DEFAULT false;
ALTER TABLE regions ADD COLUMN IF NOT EXISTS chrono_provincial boolean NOT NULL DEFAULT false;
-- Régions de l'Ontario (Ontario Health) : réseaux de démonstration et prospects ; les données restent fictives en démo
INSERT INTO regions (code, nom, nom_en, pays) VALUES
  ('CA-ON-TOR', 'Toronto', 'Toronto', 'CA'), ('CA-ON-CEN', 'Centre (Ontario)', 'Central (Ontario)', 'CA'), ('CA-ON-EST', 'Est (Ontario)', 'East (Ontario)', 'CA'),
  ('CA-ON-OUE', 'Ouest (Ontario)', 'West (Ontario)', 'CA'), ('CA-ON-NE', 'Nord-Est (Ontario)', 'North East (Ontario)', 'CA'), ('CA-ON-NO', 'Nord-Ouest (Ontario)', 'North West (Ontario)', 'CA')
ON CONFLICT (code) DO NOTHING;
CREATE INDEX IF NOT EXISTS lits_nsa_actifs ON lits (etablissement_id) WHERE nsa_depuis IS NOT NULL AND etat = 'occupe';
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
