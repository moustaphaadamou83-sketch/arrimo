# 5. Déploiement, sauvegarde, démonstration, validations externes, dossier pilote

## 5.1 Déploiement

- Migration additive `db/migrations/20261204-continuite.sql` (aussi intégrée à `db/schema.sql`, rejouable) : colonnes
  ajoutées à `residents` et `taches_etab` (nulles par défaut), nouvelles tables, contraintes élargies (`taches_etab.type`,
  `parametres_modules.module`). **Aucune donnée existante modifiée** (garde d’empreinte de la procédure de publication).
- Retour arrière : `db/migrations/20261204-continuite-retour.sql` (supprime les nouvelles tables et colonnes ; les tâches
  de type `suivi`/`intervention` sont ramenées à `administratif` avant de restaurer la contrainte).
- Ordre : recette → démonstration → principale → console SH. Jamais en production depuis ce serveur.
- Nouveaux intervalles serveur : reprise des événements (2 min) ; escalade des tâches dans la tâche existante (15 min).

## 5.2 Sauvegarde et restauration

Les nouvelles tables appartiennent à la même base que l’application : elles sont incluses dans les sauvegardes nocturnes
existantes (`/var/backups/arrimo`, copie externe chiffrée) et restaurées par `arrimo-restaurer`. Aucun fichier hors base.
Après restauration, lancer `GET /api/continuite/evenements/reconciliation` : les événements dont un consommateur secondaire
n’a pas abouti sont repris automatiquement.

## 5.3 Comptes et données de démonstration (fictifs)

- Démonstration CHSLD/RPA existante : comptes `coordination.<milieu>@…example.invalid`, `soins.…`, `entretien.…`
  (mot de passe de démonstration de l’environnement, jamais affiché ici).
- **Nouveau** (`src/demo-continuite.js`, rejouable, bouton SH « Démo continuité et réseau ») : réseau `RES-DEMO`,
  CLSC fictif `CLSC-DEMO` et son compte d’intervenant `intervenant.demo@clsc.example.invalid`, conventions entre milieux de vie
  et avec le CLSC, Arrimo Network activé pour ces établissements fictifs ; dans chaque milieu : un parcours autonome en cours
  (arrivée aux urgences « déclarée »), un retour annoncé pour le lendemain, une demande au CLSC, une intervention du jour,
  un incident, un message du CLSC.
- **Limite** : la démonstration n’ajoute pas de nouvelle RI ni RTF fictive (elles se créent par le parcours SH habituel,
  type local `ri` / `rtf` : le moteur est le même et le tableau « simplifié » s’applique automatiquement).

## 5.4 Validations externes à obtenir (non faites, aucune revendication)

- Évaluation Loi 25 (facteurs relatifs à la vie privée) pour Passerelle, messagerie interétablissements et réconciliation
  d’identité ; ententes de communication de renseignements entre établissements (les conventions d’Arrimo les **matérialisent**,
  elles ne les remplacent pas).
- Validation clinique : liste des actes réservés et profils habilités par établissement ; modèles d’interventions ;
  seuils de Vigilance (indicatifs).
- Avis juridique sur l’accès Passerelle (preuve d’identité du destinataire, conservation du journal).
- Test d’intrusion externe ; hébergement au Canada avant toute donnée réelle.
- Registre réglementaire des incidents/accidents : Arrimo ne le remplace pas.

## 5.5 Dossier pilote (proposition)

- **Périmètre** : 1 CHSLD + 1 RPA + 1 CLSC partenaire, sans hôpital connecté (mode autonome), 8 semaines.
- **Mesures** (§25) : durées Chrono par domaine, retours préparés ≥ 2 h à l’avance, confirmations manquantes, demandes sans
  réponse, ruptures de relève, informations reçues par Passerelle ; temps de coordination et nombre d’appels **mesurés sur
  le terrain** (questionnaire avant/après), aucune amélioration attribuée sans situation de référence.
- **Conditions** : validations du §5.4, comptes nominatifs, formation 1 h par métier, référent par établissement.
