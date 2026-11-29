# Arrimo — Stabilisation après le test de bout en bout du 29 nov. 2026

Ce document répond au §13 du cahier de correction : corrections, fichiers, migrations, tests, anomalies restantes et reproduction.
Données fictives seulement.

## 1. Corrections réalisées

### Répartition (§2, §3, §4 et demande complémentaire)
- **Le CCS est l'acteur central.** Toute demande transmise arrive au CCS compétent (même région). OG recommande, le CCS affecte, l'équipage exécute. Un équipage ne voit et n'accepte que la mission qui lui est affectée.
  - Sans CCS compétent : la demande reste chez le transporteur, et une alerte de coordination est envoyée aux deux établissements.
- **Tous les sens de transport passent par le CCS** : CHSLD → hôpital, hôpital → CHSLD, entre CHSLD, entre hôpitaux et domicile.
  - Un transfert entre hôpitaux crée une seule mission CCS à l'étape « Transport organisé ».
- **Double affectation impossible** (cas SIM-01 / PA-000004 / DT-000027).
  - Le serveur verrouille le véhicule : de deux affectations simultanées, une seule réussit.
  - Un véhicule engagé (préalerte, mission CCS, transport en cours ou imminent) est refusé avec un message explicite, et OG l'exclut de ses recommandations.
  - Les boutons ne tournent jamais indéfiniment.
- **Réaffectation** (panne, refus, incident, etc.) avec un motif.
  - Le lit, le transfert, les Chronos et l'historique sont conservés.
  - En cas de panne, l'ancien véhicule passe hors service.
  - Le changement est tracé dans Sillage et dans Arrimo Flux.
- **Refus de l'équipage** : la demande revient au CCS pour réaffectation.
- **Tableau de répartition du CCS** :
  - filtres par sens et par état (à affecter, attente de l'équipage, en cours, retards) ;
  - regroupement par sens, par établissement d'origine ou par heure ;
  - urgents et retards en tête ;
  - recommandations OG en lot (un véhicule n'est jamais proposé deux fois) et affectation en lot en deux appuis ;
  - filtres mémorisés.
- **Enchaînement « à la suite »** : un véhicule occupé par un seul transport peut recevoir la mission suivante, à condition qu'elle commence après la fin prévue de la mission en cours.
  - Une seule mission en attente par véhicule.
  - Jamais derrière une préalerte ou une mission urgente.
  - Le départ de la mission suivante est refusé tant que la précédente n'est pas terminée.
  - Sans « à la suite », la règle anti-double-affectation reste entière.

### Préalertes (§6) — aux deux établissements, toujours
- Préalertes créées automatiquement pour :
  - l'affectation par le CCS ;
  - l'acceptation par l'équipage ;
  - l'arrivée sur place, à l'origine ;
  - la prise en charge ;
  - l'arrivée estimée à 10 min, puis à 5 min, vers l'origine puis vers la destination ;
  - l'arrivée ;
  - le retard (l'arrivée recule d'au moins 10 min par rapport à l'heure annoncée) ;
  - la réaffectation ;
  - l'estimation indisponible (aucune position depuis 10 min).
- L'arrivée estimée est calculée à chaque position GPS de l'ambulance : itinéraire routier, ou à défaut distance × facteur de route de la région.
- Trois états distincts :
  - **reçue** : livrée à un poste de l'établissement ;
  - **consultée** : ouverte par une personne ;
  - **prise en compte** : accusé de réception explicite, tracé dans l'historique du transport.
- Historique des préalertes sur 24 h.
- Aucune répétition : une seule préalerte par étape, cible et affectation. Seuls les retards et les réaffectations peuvent se répéter.
- Bandeau visuel et sonore dans l'application des établissements. Il est visible aussi par l'équipe d'entretien, qui prépare les chambres.
- Aucune information clinique : numéro du transport, établissements, véhicule et minutes seulement.

### Identité du patient (§7)
- Saisie unique : l'orientation vers un CHSLD reprend la fiche existante du patient, à l'hôpital ou à l'hôpital qui l'a transféré (chaîne des transferts).
- Le formulaire n'affiche plus de champs à ressaisir, et aucune fiche n'est dupliquée.
- Le transporteur ne voit jamais l'identité.

### Dates, heures et estimations (§8) — causes identifiées
| Constat | Cause | Correction |
|---|---|---|
| Proposition du 30 nov. pour un départ voulu le 29 | Le formulaire « Confirmer la place » proposait **toujours le lendemain à 10 h**. Des dates « aujourd'hui » étaient aussi calculées en UTC (le lendemain dès 19 h à Montréal). Le serveur tourne à l'heure de **Berlin** | Défaut : aujourd'hui, au quart d'heure suivant dans au moins 1 h (le lendemain seulement après 21 h) ; dates locales ; Node et PostgreSQL forcés sur `America/Toronto` (`ARRIMO_FUSEAU`) |
| Départ à 15 h affiché 14 h 30 au CCS | La transmission remplaçait l'heure souhaitée par le début de la plage | Heure souhaitée conservée lorsqu'elle est dans la plage |
| Arrivée estimée à 0 min avant l'acceptation | Arrimo Flux prenait la **date de la demande** du transfert comme heure d'arrivée prévue | Aucune heure d'arrivée tant qu'aucune estimation n'existe : « ETA indisponible » |
| Nettoyage de 29 935 min | La durée partait d'une ligne du **journal immuable**, que la démo ne recale pas, au lieu de l'entrée en nettoyage | La libération ne précède jamais l'entrée en nettoyage ; la démo recale aussi les civières et les interventions de nettoyage |

### Carte (addendum)
- Cause du « 403 » : `Referrer-Policy: no-referrer`, refusé par la politique d'utilisation des tuiles OSM.
- Corrections :
  - tuiles chargées avec `strict-origin-when-cross-origin` ;
  - fournisseur de tuiles configurable (`ARRIMO_CARTE_TUILES`) ;
  - centre par défaut configurable (`ARRIMO_CARTE_CENTRE`, Montréal) ;
  - géolocalisation autorisée sur l'application ;
  - en cas d'échec : bandeau « Carte temporairement indisponible », sans casser l'écran ;
  - légende des états des ambulances.

## 2. Fichiers modifiés
- **Serveur**
  - modifiés : `src/transports.js`, `src/prealertes.js`, `src/app.js`, `src/server.js`, `src/db.js`, `src/arrimo-flux.js`, `src/entretien.js`, `src/demo.js`, `src/nsa-chsld.js`, `src/services.js`, `src/sillage.js`, `src/erreurs.js`, `src/langue.js` ;
  - nouveaux : `src/prealertes-transport.js`, `src/carte.js`.
- **Interface**
  - modifiés : `public/secours.js`, `public/app.js`, `public/chsld.js`, `public/carte-arrimo.js`, `public/index.html`, `public/secours.html`, `public/style.css`, `public/i18n/fr.js`, `public/i18n/en.js` ;
  - nouveau : `public/prealertes-transport.js`.
- **Base** : `db/schema.sql`, ajouts non destructifs en fin de fichier.
- **Tests**
  - nouveaux : `tests/stabilisation-ccs.test.cjs` (12 tests), `tests/stabilisation-prealertes.test.cjs` (10 tests), `tests/stabilisation.interface.spec.cjs` (Chromium) ;
  - adaptés à la règle « le CCS affecte d'abord » : `tests/prealertes.test.cjs`, `tests/correctifs-audit.test.cjs` ;
  - `package.json` : les nouvelles suites sont incluses dans `npm test`.

## 3. Migrations (non destructives, rejouées par `installer.sh`)
- `demandes_transport` : `affectee_ccs_le`, `affectee_ccs_par`, `reaffectations`, `transfert_id`, `eta_auto_min`, `eta_auto_le`, `eta_auto_cible`, `eta_auto_source`, `eta_annoncee_le`, `suite_de`.
- Nouvelle table `prealertes_transport` : index unique partiel anti-répétition, index par établissement.

## 4. Résultats des tests
Voir la section « Résultats » ajoutée à la fin de ce document.

## 5. Anomalies restantes et limites
- §9 à §11 : audit complet des Chronos, des transitions de lits et chambres et du dossier Flux/Sillage. Non refait au-delà des parcours touchés. Les Chronos, le lit et l'historique sont vérifiés lors d'une réaffectation.
- §12 : le scénario complet n'est pas rejoué d'un seul tenant dans un navigateur. Les étapes sont couvertes par des tests séparés, côté serveur, et dans Chromium pour le CCS et les préalertes.
- Compte d'entretien dédié de l'Hôpital B : utilisé dans les tests (préalertes), pas créé dans la démo.
- L'arrivée estimée dépend des positions GPS envoyées par le téléphone de l'équipage. Sans position, Arrimo affiche « estimation indisponible » et ne devine jamais.
- Fond de carte : vérifier sur le serveur public que les tuiles s'affichent. Un fournisseur sous contrat est conseillé en production.

## 6. Reproduire le parcours complet
1. Hôpital (coordination) : déclarer un patient NSA, puis « Orienter vers un CHSLD ». L'identité est reprise automatiquement.
2. CHSLD : accepter la demande, puis « Confirmer la place ». Le départ est proposé aujourd'hui.
3. Le transport est transmis au CCS. Les deux établissements reçoivent l'avis.
4. CCS (`secours.html`, onglet Missions) : filtrer par sens, puis « Recommandations OG », puis affecter, ou affecter en lot en deux appuis.
5. Tenter d'affecter un véhicule déjà engagé : le refus est explicite. Réaffecter avec le motif « Panne » : le lit et les Chronos sont conservés.
6. Équipage : accepter, partir, envoyer ses positions (préalertes à 10 et 5 min), arriver sur place, prendre en charge (lit en nettoyage, Chrono NSA arrêté), arriver, remettre le patient, terminer.
7. Établissements : bandeau de préalertes, « Consulter » puis « Pris en compte » ; historique sur 24 h ; Arrimo Flux et Sillage.

## Résultats (29–30 nov. 2026)
- `tests/stabilisation-ccs.test.cjs` : 12/12.
- `tests/stabilisation-prealertes.test.cjs` : 10/10 (préalertes, dates, saisie unique, enchaînement).
- `tests/stabilisation.interface.spec.cjs` (Chromium, ordinateur et tablette) : 3/3, sans erreur JavaScript ni débordement. Captures dans `captures/stabilisation/`.
- Suite complète `npm test` : 532 tests, 527 réussis.
  - Deux échecs venaient de ces travaux (ordre des scripts, variable `ARRIMO_FUSEAU` non documentée) : corrigés et revérifiés.
  - Trois échecs existaient avant ces travaux :
    - deux tests SH qui exigent le rôle PostgreSQL restreint de la recette ;
    - les captures du catalogue Formation.
