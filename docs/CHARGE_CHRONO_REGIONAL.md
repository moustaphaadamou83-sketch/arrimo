# Chrono régional — test de charge (cahier n° 3, §31)

Date : 2026-12-03. Script : `scripts/charge-chrono-regional.cjs` (base de test dédiée `*_charge_test`, données entièrement fictives).

## Configuration mesurée
- Serveur de démonstration partagé (Contabo, Ubuntu 24.04) : 6 vCPU, 11 Go de mémoire, PostgreSQL 16 local ; d'autres services tournent en même temps (charge moyenne ≈ 3 à 4 pendant la mesure).
- Node.js, appel direct de la fonction serveur `vue()` (niveau région, utilisateur gestionnaire) ; 10 appels par taille.
- Données générées : 1 établissement sur 3 hôpital (12 civières, 30 lits, environ 10 % de NSA), les autres CHSLD (30 places, 3 demandes d'hébergement).

## Résultats mesurés
| Établissements | Lits | Médiane | 95e centile | Minimum |
|---|---|---|---|---|
| 100 | 3 000 | 190 ms | 484 ms | 34 ms |
| 500 | 15 000 | 144 ms | 521 ms | 80 ms |
| 1 000 | 30 000 | 299 ms | 534 ms | 98 ms |

## Utilisateurs simultanés (mesure du 3 déc. 2026, 1 000 établissements, 30 000 lits)
| Scénario | Temps total | 95e centile |
|---|---|---|
| 25 consultations simultanées, profils tous différents (aucun partage) | 7,2 s | 7,1 s |
| 50 consultations simultanées, profils tous différents (aucun partage) | 14,2 s | 14,1 s |
| 50 consultations simultanées du même périmètre (calcul partagé) | 1,3 s | 1,3 s |

Le calcul partagé (`CHRONO_REGIONAL_CACHE_S`, 20 s par défaut) regroupe les consultations simultanées d'un même périmètre avec la même visibilité ;
les permissions sont vérifiées à chaque appel avant le partage et l'heure de calcul reste affichée. Le pire cas (50 profils tous différents au même instant
sur 1 000 établissements) dépasse l'objectif de 2 s sur ce serveur : à traiter avant un réseau de cette taille (vue matérialisée ou serveur dédié).

## Limites (à ne pas présenter comme atteintes)
- Mesure du calcul serveur seulement : ni le réseau, ni le rendu dans le navigateur, ni la carte ne sont inclus.
- Concurrence testée : consultations simultanées (ci-dessus) et réservations simultanées d'une même place (une seule acceptée, test automatique). Les interruptions réseau et reconnexions ne sont PAS testées.
- L'objectif du cahier (affichage initial < 2 s au 95e centile) n'est validé que pour la partie serveur dans cette configuration ; il reste à mesurer de bout en bout.
- Carte : au-delà de 300 établissements, les marqueurs sont regroupés par zone (nombre et niveau le plus élevé) ; la liste (onglet Établissements) reste disponible.
