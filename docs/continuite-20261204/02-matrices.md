# 2. Matrices des modules et des rôles

## 2.1 Modules (activation depuis Arrimo SH, par établissement)

| Code (types-etablissement) | Catégorie | Par défaut (hébergement) | Dépend de | Routes serveur contrôlées |
|---|---|---|---|---|
| `parcours_hospitaliers` | hébergement | actif (désactivable) | residents | `/continuite/parcours*`, `/continuite/passerelle*` |
| `interventions` | hébergement | actif | residents | `/continuite/interventions*`, `/continuite/disponibilites*` |
| `coordination_externe` | hébergement | actif | interventions | portée « externe » des interventions |
| `incidents` | hébergement | actif | — | `/continuite/incidents*` |
| `passerelle` | hébergement | actif | parcours_hospitaliers | création d’accès |
| `reseau_coordination` (Arrimo Network) | optionnel | **inactif** (activation explicite) | — | `/reseau/messages*`, `/reseau/identites*` |

Le registre de navigation (`src/registre-modules.js`) ajoute le module « Continuité des soins » (Ma journée, Parcours,
Interventions, Incidents, Arrimo Network) ; le refus est appliqué **côté serveur** (licence, désactivation SH, profil).
Un module coupé conserve ses données et son historique.

## 2.2 Rôles et permissions (contrôle serveur)

| Action | Direction / coordination | Infirmière, infirmière auxiliaire, médecin, IPS | Préposé | Réception | Entretien | Intervenant partenaire | Passerelle |
|---|---|---|---|---|---|---|---|
| Résidents 360°, Ma journée | oui | oui | oui (sans acte réservé) | non | non (son accueil Entretien) | non | non |
| Ouvrir / faire avancer un parcours | oui | oui | oui | non | non | non | réponses limitées, niveau « déclaré » |
| Fiche de liaison | oui | oui | oui | non | non | non | lecture (minimale) |
| Accès Passerelle (créer, révoquer) | oui | oui | oui | non | non | non | — |
| Créer une intervention | oui | oui | oui (routine seulement) | non | non | non | non |
| Priorité ≠ routine | oui | oui | **non** | non | non | non | non |
| Acte réservé (responsable / réaliser) | si profil habilité | **oui** | **non** | non | non | son organisation | non |
| Répondre à une demande d’un partenaire connecté | **non** (réservé au partenaire) | non | non | non | non | **oui** | — |
| Confirmer une réalisation | oui | oui | oui | non | non | non | non |
| Incidents : signaler, agir | oui | oui | oui | non | non | non | non |
| Incidents : clore | oui | oui | oui | non | non | non | non |
| Messagerie Network | oui (module + convention) | oui | oui | non | non | oui (son organisation) | non |
| Réconciliation d’identité | oui | oui | non | non | non | non | non |
| Vue de groupe | direction, coordination, gestion (établissements autorisés seulement) | non | non | non | non | non | non |
| Réseaux et conventions | **Arrimo SH seulement** (administration, implantation) |

Isolement : un utilisateur ne voit que ses établissements (`exigerEtablissement`) ; une organisation partenaire ne voit que les
demandes qui lui sont adressées **sous convention active** ; un partenaire ne voit jamais le nom du résident (référence seulement).
