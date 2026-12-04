-- Retour arrière de 20261204-continuite.sql : supprime seulement ce que cette migration a créé (après sauvegarde vérifiée).
DROP TABLE IF EXISTS identites_liens, messages_inter, conventions_partage, reseau_membres, reseaux_coordination, passerelle_journal, passerelle_acces,
  tache_commentaires, incident_actions, incidents, partenaires_disponibilites, intervention_historique, interventions, retour_preparation,
  parcours_informations, parcours_hospitaliers, evenements_metier;
DROP SEQUENCE IF EXISTS parcours_seq, intervention_seq, incident_seq;
DELETE FROM parametres_modules WHERE module = 'continuite';
ALTER TABLE parametres_modules DROP CONSTRAINT IF EXISTS parametres_modules_module_check;
ALTER TABLE parametres_modules ADD CONSTRAINT parametres_modules_module_check CHECK (module IN ('taches', 'nettoyage', 'og_voix'));
UPDATE taches_etab SET type = 'administratif' WHERE type IN ('suivi', 'intervention');
ALTER TABLE taches_etab DROP CONSTRAINT IF EXISTS taches_etab_type_check;
ALTER TABLE taches_etab ADD CONSTRAINT taches_etab_type_check CHECK (type IN ('entretien', 'preparation_chambre', 'administratif', 'transmission', 'relance', 'demande_famille'));
ALTER TABLE taches_etab DROP COLUMN IF EXISTS origine_type, DROP COLUMN IF EXISTS origine_id, DROP COLUMN IF EXISTS depend_de, DROP COLUMN IF EXISTS recurrence, DROP COLUMN IF EXISTS escalade_le;
ALTER TABLE residents DROP COLUMN IF EXISTS presence, DROP COLUMN IF EXISTS presence_niveau, DROP COLUMN IF EXISTS presence_source, DROP COLUMN IF EXISTS presence_maj_le,
  DROP COLUMN IF EXISTS presence_maj_par, DROP COLUMN IF EXISTS identite_empreinte;
