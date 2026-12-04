# Continuité des soins et Arrimo Network — dossier de livraison (4 déc. 2026)

Réponse au « Cahier des charges ultime — continuité des soins et coordination des milieux de vie » et à l’addendum
« Arrimo Network ». Branche `continuite-20261204`. Aucun module existant n’a été retiré : tableaux hospitaliers, urgences,
lits, NSA, bourse, transferts, transport, CCS, ambulances, mode crise, SH, Connect, Chrono (tous périmètres), OG, Sillage,
Vigilance, familles et administration restent en place et passent leurs tests.

| Livrable du cahier (§28) | Où |
|---|---|
| 1. Audit de l’existant | [01-audit.md](01-audit.md) |
| 2. Cartographie fonctionnelle | [01-audit.md §2](01-audit.md) |
| 3. Matrice des modules | [02-matrices.md §1](02-matrices.md) |
| 4. Matrice des rôles et permissions | [02-matrices.md §2](02-matrices.md) |
| 5. Schéma des événements | [03-evenements-api.md §1](03-evenements-api.md) |
| 6. Documentation des API | [03-evenements-api.md §2](03-evenements-api.md) |
| 7. Migrations | `db/migrations/20261204-continuite.sql` (+ retour arrière `20261204-continuite-retour.sql`) |
| 8. Fonctionnalités | [01-audit.md §3](01-audit.md) |
| 9. Comptes de démonstration | [05-deploiement-pilote.md §3](05-deploiement-pilote.md) |
| 10. Données fictives | `src/demo-continuite.js` (réseau, CLSC fictif, scénarios) |
| 11–13. Tests, non-régression, sécurité | [04-tests-securite-risques.md](04-tests-securite-risques.md) |
| 14. Risques résiduels | [04-tests-securite-risques.md §4](04-tests-securite-risques.md) |
| 15. Documentation d’utilisation | [06-utilisation.md](06-utilisation.md) |
| 16. Sauvegarde et restauration | [05-deploiement-pilote.md §2](05-deploiement-pilote.md) |
| 17. Intégrations réellement testées | [04-tests-securite-risques.md §3](04-tests-securite-risques.md) |
| 18. Validations externes à obtenir | [05-deploiement-pilote.md §4](05-deploiement-pilote.md) |
| 19. Déploiement | [05-deploiement-pilote.md §1](05-deploiement-pilote.md) |
| 20. Dossier pilote | [05-deploiement-pilote.md §5](05-deploiement-pilote.md) |

Rien n’est présenté comme certifié, homologué ni conforme sans validation externe. Arrimo ne pose aucun diagnostic,
ne prescrit rien et ne décide d’aucun transfert ; il ne remplace jamais le 911.
