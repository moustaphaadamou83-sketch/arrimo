-- Absences (30 nov. 2026) : période et motif administratif (jamais médical) ; les tâches ouvertes de l'absent reviennent à la file de son rôle
ALTER TABLE utilisateur_postes ADD COLUMN IF NOT EXISTS absent_du date;
ALTER TABLE utilisateur_postes ADD COLUMN IF NOT EXISTS absent_au date;
ALTER TABLE utilisateur_postes ADD COLUMN IF NOT EXISTS absence_motif text CHECK (absence_motif IS NULL OR absence_motif IN ('conge', 'formation', 'affectation', 'autre'));
