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
