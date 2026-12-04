# 1. Audit de l’existant et cartographie (4 déc. 2026)

## 1.1 Ce qui existait déjà et a été réutilisé (aucun doublon créé)

| Besoin du cahier | Moteur existant réutilisé |
|---|---|
| Résidents, places, chambres, admissions | `src/chsld.js` (moteur d’hébergement : CHSLD, RPA, RI, RTF, MDA = types locaux) |
| Tâches, relève, paramètres de seuils | `src/taches.js` (taches_etab, releves_equipe, parametres_modules) |
| Alertes, escalades, accusés | `src/vigilance.js` + `src/suivi-alertes.js` (un seul moteur) |
| Durées, Chrono par périmètre | `src/chrono-universel.js`, `src/chrono-regional.js` |
| Notifications, signal en direct | `src/services.js` (notifier), `src/flux.js` (SSE) |
| Hospitalisation avec hôpital relié | `src/chsld.js` (coordinations) + `src/liaison-chsld.js` |
| Transferts inter-CHSLD | `src/chsld.js` (coordinations `transfert_chsld`) |
| Visites des prestataires | `src/visites.js` (rôle `intervenant`, organisations `prestataire`) |
| Proches | portail Arrimo Famille (inchangé) |
| OG | `src/copilote.js` (local, sources visibles) |
| Activation par SH | `src/types-etablissement.js` (drapeaux) + `src/registre-modules.js` (contrôle serveur des routes) |

## 1.2 Écarts trouvés à l’audit

1. **Pas de fonctionnement autonome face à l’hôpital** : la préparation d’une hospitalisation exigeait un hôpital Arrimo avec
   Liaison CHSLD. Un milieu de vie dont l’hôpital n’utilise pas Arrimo ne pouvait rien suivre.
2. **Aucun niveau de confiance** sur la localisation d’un résident (confirmée / déclarée / prévisionnelle / inconnue) ni de source.
3. **Pas de tableau de préparation du retour**.
4. **Interventions** : seulement les visites de prestataires ; pas de cycle complet (demande, acceptation, réalisation,
   confirmation, non-réalisation motivée, report, actes réservés).
5. **Incidents** : pas de module de signalement/suivi.
6. **Partenaires non connectés** : aucun accès temporaire sécurisé.
7. **Réseaux** : une seule notion de « groupe » ; pas de conventions de partage explicites, pas de messagerie interétablissements,
   pas de réconciliation d’identité ; un transfert inter-CHSLD **créait un second dossier** à l’arrivée.
8. **Propagation** : chaque module écrivait ses propres effets ; pas de journal d’événements commun ni de reprise après panne.

## 1.3 Cartographie après le chantier

```
              ┌──────────── Journal d’événements métier (evenements_metier) ────────────┐
 Parcours ────┤ consommateurs essentiels (même transaction) : présence, place, tâches,   │
 Interventions┤ mouvements, interventions reportées                                       │
 Incidents ───┤ consommateurs secondaires (après validation, reprise si panne) :         │
 Passerelle ──┤ notifications (+ partenaires sous convention « événements »), signal      │
 Network ─────┤ en direct, invalidation Chrono                                            │
              └──────────────┬───────────────────────────────────────────────────────────┘
                             ▼ lectures (aucune copie)
   Ma journée · Résidents 360° · Tableau de bord · Groupe · Relève · Vigilance · Chrono · OG · Indicateurs de valeur
```

## 1.4 Fonctionnalités livrées

- **Résidents 360°** : présence à 12 états + niveau + source + heure ; place toujours conservée pendant une absence.
- **Parcours hospitaliers autonomes** (14 étapes, hôpital Arrimo ou nom libre) ; informations sourcées, corrections liées
  sans écrasement ; consigne 911 ; fiche de liaison minimale (identité nominative en démo/recette seulement) ; tableau de
  préparation du retour (12 éléments ; « chambre » dérivée de l’entretien) ; retour imprévu ; suivi post-hospitalisation.
- **Soins et interventions** = coordination externe (un seul moteur) : internes/externes, modèles, récurrence, priorité validée
  par un professionnel, actes réservés, partenaire connecté qui répond lui-même, disponibilités déclarées ou confirmées.
- **Incidents** : signalement rapide, responsable, actions, clôture motivée ; rappel du registre réglementaire.
- **Arrimo Passerelle** : lien à fragment + code à 6 chiffres envoyé par un autre canal, 72 h max, utilisations limitées,
  5 échecs = verrouillage, révocation, journal (IP hachée), réponses au niveau « déclaré ».
- **Arrimo Network** : réseaux (groupe privé, territorial, régional, provincial, thématique), adhésions multiples, conventions
  par services (parcours, interventions, transferts, messagerie, bourse, événements) et niveau d’information, annuaire,
  messagerie interétablissements, réconciliation d’identité par empreinte HMAC ; transfert inter-CHSLD sans second dossier.
- **Ma journée** par métier ; **tableau de bord** par type de milieu (RPA, soins de longue durée, RI/RTF simplifié) ;
  **vue de groupe** limitée aux établissements autorisés ; **relève** enrichie (références seulement).
- **Vigilance** : 8 détections (arrivée non confirmée, information ancienne, retour sans préparation, confirmation manquante,
  intervention non confirmée, non réalisée, demande externe sans réponse, tâche non attribuée) dans le moteur existant.
- **Escalade** des tâches en retard (seuil réglable, une seule fois, événement `TaskOverdue`).
- **Chrono** : 12 domaines mesurés depuis les événements (médiane, P90, en cours, part non confirmée).
- **OG** : 6 questions du cahier, sources affichées, aucune invention.
- **Indicateurs de valeur** : mesures réelles + liste explicite de ce qui reste « à mesurer sur le terrain ».
- **SH** : réseaux, adhésions, conventions (console, journalisé) ; modules activables un par un ; démonstration rejouable.
