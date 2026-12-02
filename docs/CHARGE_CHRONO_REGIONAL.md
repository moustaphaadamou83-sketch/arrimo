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

## Limites (à ne pas présenter comme atteintes)
- Mesure du calcul serveur seulement : ni le réseau, ni le rendu dans le navigateur, ni la carte ne sont inclus.
- Un seul utilisateur à la fois : la concurrence (utilisateurs simultanés, transferts et admissions simultanés), les interruptions réseau et les reconnexions ne sont PAS encore testées.
- L'objectif du cahier (affichage initial < 2 s au 95e centile) n'est validé que pour la partie serveur dans cette configuration ; il reste à mesurer de bout en bout.
- La carte affiche tous les établissements sans regroupement des marqueurs : au-delà de quelques centaines de points, le mode liste (onglet Établissements) est recommandé.
