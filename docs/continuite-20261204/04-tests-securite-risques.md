# 4. Tests, sécurité, intégrations, risques résiduels

## 4.1 Tests automatisés des scénarios du cahier (`tests/continuite-soins.test.cjs`, 12 tests, dans `npm test`)

| Scénario (§27) | Ce qui est prouvé |
|---|---|
| A. RPA autonome | parcours complet sans compte hospitalier ; consigne 911 ; idempotence de l’ouverture et du double clic ; refus « retour avant départ » ; place conservée (`hospitalise`) ; présence « déclarée » tant qu’aucune confirmation ; détection « arrivée non confirmée » ; OG avec sources ; correction liée sans écrasement ; tableau de préparation + tâche de chambre pour l’entretien ; relève sans nom ; retour, reprise, clôture ; Chrono mesuré ; Résidents 360° ; tableau RPA |
| B. Intervention externe connectée | refus sans convention ; transmission ; réponse réservée au partenaire ; boîte partenaire sans nom ; intervenant cantonné ; acceptation, réalisation, confirmation (avertissement « pas une preuve clinique ») ; messagerie sous convention ; contenu jamais au journal |
| C. Retour imprévu | parcours ouvert, tableau « à vérifier », incident de suivi |
| D. Visite non confirmée | détection, non-réalisation → tâche de réaffectation ; acte réservé refusé au préposé ; priorité refusée au préposé ; Ma journée du préposé sans acte réservé ; entretien sans écran clinique |
| E. Réseau | messagerie refusée sans convention puis acceptée ; refus si Arrimo Network non activé ; annuaire et conventions ; rapprochement d’identité |
| F. Groupe de 3 établissements | isolement (parcours, fiche, résident) ; vue de groupe limitée aux accès ; module coupé par SH refusé ; hôpital ≠ milieu de vie |
| G. Sécurité Passerelle | code faux 401 ; consultation et réponse (niveau déclaré, organisation tracée) ; champ interne `_passerelle` ignoré depuis une session ; révocation ; verrouillage après 5 échecs ; lecture seule ; durée > 72 h refusée ; jeton inventé refusé |
| I. Robustesse | panne simulée des notifications : action enregistrée, consommateur marqué « à reprendre », puis repris ; concurrence par version (409) ; clôture documentée |
| Identité | même empreinte entre établissements sous convention ; aucune date de naissance renvoyée ; lien sans créer de dossier |
| Intégrations | escalade unique d’une tâche en retard (TaskOverdue) ; Chrono universel ; OG via le copilote ; relève ; indicateurs de valeur |
| SH | clé requise ; réseau, adhésion ; convention avec soi-même et service inconnu refusés |
| Démonstration | réseau, CLSC, conventions, scénarios par l’API ; rejouable |

## 4.2 Non-régression

`npm test` complet (base dédiée, sans `ARRIMO_2FA_ADMIN`) : voir le résultat consigné dans le compte rendu de publication.
Quatre écarts trouvés au premier passage, tous corrigés : traductions anglaises de Vigilance, variable `ARRIMO_IDENTITE_CLE`
non documentée (ENTIERCEMENT.md), test du registre à aligner (nouveau module « soins »), contraintes redéfinies à rendre
identiques dans `db/schema.sql`. Un **défaut réel** a aussi été trouvé avant publication en rejouant la migration sur une copie
de la démo : la nouvelle contrainte des tâches omettait le type `demande_famille` (aurait fait échouer la migration) — corrigé.

Migration éprouvée avec la garde d’intégrité de la procédure de publication sur des copies de la démo et de la principale,
puis retour arrière et ré-application : OK.

Contrôle dans un navigateur réel (copie de la démo, ordinateur 1440 px et téléphone 390 px, français et anglais) :
Ma journée, Parcours, Interventions, Incidents, Network, écran Intervenant, page Passerelle complète (lien, code, réponse).

## 4.3 Sécurité — mesures

- Toutes les règles côté serveur (registre des modules, `etabMilieu`, conventions, rôles, profils d’actes réservés).
- Passerelle : jeton aléatoire jamais dans l’URL envoyée au serveur (fragment), retiré de la barre d’adresse ; stocké haché ;
  code à 6 chiffres haché avec le jeton ; 5 échecs = verrouillage ; 72 h max ; utilisations limitées ; journal (IP hachée) ;
  réponses toujours « déclarées » ; page `noindex`, `no-referrer`, aucun script en ligne.
- Données minimales : référence du résident pour les partenaires ; identité nominative seulement en démo/recette ;
  journal sans contenu libre (numéros seulement) ; aucune donnée clinique stockée.
- Concurrence : verrous `FOR UPDATE` + numéro de version ; idempotence par clé unique d’événement.

## 4.4 Intégrations réellement testées / non testées

- **Testées** (automatiquement) : moteurs internes (tâches, Vigilance, Chrono, OG, relève, notifications, signal en direct),
  partenaire connecté (organisation prestataire), Passerelle, API SH.
- **Non testées avec un tiers réel** : aucun hôpital, CLSC ni pharmacie réel ; aucun envoi de courriel/SMS des codes Passerelle
  (le code est remis par l’établissement par un autre canal) ; aucune interface HL7/FHIR pour ces flux.

## 4.5 Risques résiduels

| Risque | Niveau | Mesure / décision attendue |
|---|---|---|
| Lien et code Passerelle transmis par le même canal par l’utilisateur | Moyen | consigne affichée ; formation ; envoi automatique du code par SMS à étudier |
| Empreinte d’identité : homonymes (même nom, prénom, date de naissance) | Moyen | rapprochement **proposé**, lien confirmé par une personne ; jamais de fusion automatique |
| Seuils de Vigilance indicatifs | Faible | réglables par établissement ; validation clinique à obtenir |
| Clé `ARRIMO_IDENTITE_CLE` absente | Faible | repli sur la clé MFA ; à générer séparément en production |
| Démo : RI/RTF sans comptes fictifs dédiés | Faible | créer par le parcours SH habituel si une démonstration RI/RTF est demandée |
| Intégrations externes non éprouvées | Moyen | pilote encadré (05 §5.5) |
