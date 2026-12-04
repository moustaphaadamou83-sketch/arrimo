# 3. Événements métier et API

## 3.1 Journal d’événements (`evenements_metier`, `src/evenements-metier.js`)

Chaque action significative émet un événement **idempotent** (clé unique : rejouer la même action n’a aucun second effet).
Champs : type, clé, établissement, résident, objet (parcours, intervention, incident, tâche, résident, passerelle, réseau, message),
heure réelle (`survenu_le`), heure de saisie (`saisi_le`), auteur, **niveau** (confirmé, déclaré, prévisionnel, inconnu), **source**,
charge minimale (numéros, références — jamais de donnée clinique), état des consommateurs, drapeau `a_reprendre`.

- **Consommateurs essentiels** (dans la même transaction, tout ou rien) : présence, statut de place, mouvements, tâches,
  interventions reportées/reprises.
- **Consommateurs secondaires** (après validation) : notifications (+ établissements partenaires sous convention « événements »),
  signal en direct, invalidation de Chrono. En cas d’échec : `a_reprendre = true`, reprise toutes les 2 minutes (`src/server.js`).
  Liste de contrôle : `GET /api/continuite/evenements/reconciliation`.

Types : IncidentReported, TransferRequested, LiaisonSheetPrepared, ResidentDeparted, HospitalArrivalConfirmed,
HospitalAdmissionConfirmed, InformationRecorded, DischargeAnnounced, ReturnPreparationStarted, TransportAssigned, ResidentReturned,
ServicesResumed, PathwayClosed, InterventionRequested/Accepted/Refused/Scheduled/Started/Completed/Confirmed/NotDone/Cancelled/Postponed,
TaskOverdue, RoomReady, IncidentClosed, ExternalAccessGranted/Revoked, NetworkMessageSent, IdentityLinked.

## 3.2 API (préfixe `/api`, session obligatoire sauf Passerelle)

| Méthode et chemin | Rôle |
|---|---|
| GET `/continuite/residents?etablissement_id&q` | Résidents 360° (liste + compteurs) |
| GET `/continuite/residents/:id` | Fiche 360° (fiche + parcours, interventions, incidents, événements) |
| GET `/continuite/journee?etablissement_id` | Ma journée (selon métier) |
| GET `/continuite/tableau?etablissement_id` | Tableau de bord du milieu de vie |
| GET `/continuite/groupe?etablissement_id` | Vue de groupe (établissements autorisés) |
| GET `/continuite/chrono?etablissement_id&jours` | Durées par domaine |
| GET `/continuite/valeur?etablissement_id&jours` | Indicateurs de valeur |
| GET `/continuite/evenements/reconciliation?etablissement_id` | Événements à reprendre |
| GET/POST `/continuite/parcours` | Liste / ouverture (clé d’idempotence `cle`) |
| POST `/continuite/parcours/retour-imprevu` | Retour imprévu |
| GET `/continuite/parcours/:id`, `/fiche-liaison` | Fiche, fiche de liaison |
| POST `/continuite/parcours/:id/etape` | Étape (niveau, source, heure réelle, version) |
| POST `/continuite/parcours/:id/informations` | Information ou correction liée |
| PUT `/continuite/parcours/:id/preparation/:code` | Tableau de préparation |
| POST `/continuite/passerelle`, `/:id/revoquer` ; GET `/:id` | Accès Passerelle |
| GET/POST `/continuite/interventions`, POST `/affecter` | Liste (vues), création, affectation |
| GET `/continuite/interventions/:id`, POST `/:id/action` | Détail, transition (version) |
| GET `/partenaire/interventions` | Boîte du partenaire connecté |
| GET/POST `/continuite/disponibilites`, POST `/:id/confirmer` | Disponibilités déclarées / confirmées |
| GET/POST `/continuite/incidents`, POST `/:id/action` | Incidents |
| GET `/reseau/annuaire` ; GET/POST `/reseau/messages` ; POST `/reseau/messages/:id/lu` | Network |
| GET `/reseau/identites/:id` ; POST `/reseau/identites/lier` | Réconciliation d’identité |
| POST `/passerelle/ouvrir`, `/passerelle/repondre` (en-tête `X-Passerelle` + code) | Partenaire non connecté |
| `/sh/reseaux`, `/sh/reseaux/membres`, `/sh/conventions`, `/sh/demo-continuite/peupler` (clé SH) | Administration SH |

Erreurs : codes stables (ex. `convention_absente`, `reponse_reservee_partenaire`, `acte_reserve_non_habilite`,
`parcours_depart_requis`, `passerelle_code_incorrect`), messages en français et en anglais.
