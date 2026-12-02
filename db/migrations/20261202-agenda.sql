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
