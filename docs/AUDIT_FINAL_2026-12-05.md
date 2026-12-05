# Arrimo — Audit final de sécurité, d'architecture et d'interopérabilité (5 décembre 2026)

Portée : dépôt `continuite-20261204` (commits 9f5194f, d513c4a), serveur de démonstration (recette, démo publique, démo principale, console SH).
Aucune production n'existe sur ce serveur ; aucune action n'a visé une production. Données entièrement fictives.
**Ce document ne déclare Arrimo ni certifié ni conforme.** Il constate ce qui a été vérifié, ce qui a été corrigé et ce qui reste à faire.

## 1. Inventaire

| Composant | Rôle | Hébergement actuel |
|---|---|---|
| Application Arrimo (Node 24, Express, PostgreSQL 16, interface sans framework) | lits, urgences, transferts, CHSLD/RPA/RI/RTF, trajectoires, Chrono, OG, Vigilance, Sillage, Network, Passerelle, préhospitalier, portail des proches, DSN simulé | VPS de démonstration (hors Canada) : recette (3011), démo principale (3010), démo publique (3016) |
| Console SH (`src/sh/`, base `arrimo_sh`) | clients, activation des modules et profils, connexions, facturation | même serveur (3012), MFA obligatoire |
| Arrimo Connect | `/api/connect/v1` (HMAC), ADT JSON, HL7 v2 ADT sur HTTPS, FHIR R4 en lecture, webhooks signés, connecteur MAH, import CSV/Excel par SH | dans l'application |
| Sauvegardes | `pg_dump` quotidien (600), copie externe B2 (bucket privé, chiffrement côté fournisseur) | B2 us-east |
| Frontal | Nginx, Let's Encrypt (expire 21 janv. 2027), UFW 22/80/443, fail2ban (sshd, recidive) | même serveur |
| Dépendances | express, pg, nodemailer, pdfkit, qrcode ; playwright (dev) | `npm audit` : **0 vulnérabilité** (prod et dev) |

## 2. Contrôles effectués et résultats

| Domaine | Vérification | Résultat |
|---|---|---|
| Authentification | scrypt (sel, 64 o), mot de passe ≥ 12 caractères (lettre + chiffre), comparaison à durée constante, compte inconnu haché quand même | conforme aux bonnes pratiques |
| MFA | TOTP (RFC 6238), 5 essais max, jeton d'étape 5 min ; exigée en recette/validation/production ; désactivée sur les démos (décision du 6 nov. 2026) ; SH : 2/2 comptes avec MFA | en place |
| Force brute | 8 échecs/15 min par courriel **+ (nouveau) 30 échecs/15 min par adresse IP** | **corrigé** (voir §3) |
| Sessions | jeton aléatoire 256 bits, **haché en base**, expiration 12 h, purge, révocation ; jeton porteur (pas de cookie) | en place ; jeton en `localStorage` = risque résiduel en cas de XSS |
| CSRF | authentification par en-tête `Authorization`, aucun cookie de session | non applicable |
| Rôles et permissions | rôle par compte + établissements rattachés ; SH : table de permissions, route absente = 403 ; intervenant : liste blanche de routes | en place |
| Isolation / IDOR | 17 tentatives depuis un compte RPA vers d'autres établissements (résidents, parcours, lits, journal, messages, tâches, places, DSN, trajectoire étrangère, création pour autrui, sans jeton) | **17/17 refusées** (403/404/401) |
| Injection SQL | revue de toutes les requêtes construites par gabarit : identifiants interpolés = constantes ou listes fermées (`champ`, `k` ∈ liste, `LIMIT` borné numérique) ; valeurs toujours paramétrées | aucune injection trouvée |
| XSS | échappement systématique (`e()/esc()`) sur l'échantillon revu (405 interpolations triées, cas nominatifs vérifiés) ; CSP `script-src 'self'` sans `unsafe-inline` | aucune faille trouvée ; revue par échantillon, pas exhaustive |
| En-têtes | CSP stricte, `X-Frame-Options DENY`, `nosniff`, `Referrer-Policy no-referrer`, `Permissions-Policy`, `Cache-Control: no-store` sur l'API, HSTS 1 an | en place ; HSTS sans `includeSubDomains` |
| TLS | TLS 1.0 et 1.1 refusés, TLS 1.2/1.3 acceptés | conforme |
| Serveur | SSH par clé seulement, `PasswordAuthentication no`, UFW, fail2ban, mises à jour automatiques ; PostgreSQL et applications sur 127.0.0.1 seulement | en place ; 1 mise à jour de sécurité en attente |
| Secrets | aucun secret dans le dépôt (recherche de motifs de clés) ; `.env` 600/640 ; secrets des connecteurs hachés ; secrets sensibles chiffrés en base (`db/chiffrer-secrets.js`) ; remise par lien unique 24 h | en place |
| Mots de passe partagés | recette : 0 compte sur 6 avec un mot de passe connu ; SH : 0/2 ; démos : mot de passe partagé **par conception** (comptes de démonstration, décision du 6 nov. 2026) | aucune production sur ce serveur : contrôle à refaire au démarrage de la production |
| Journalisation | `journal`, `journal_admin` immuables (déclencheurs), refus journalisés, journal SH immuable, centre d'audit par établissement | en place |
| IA / OG | OG local par défaut ; mode IA externe **inactif dans les 3 environnements** ; filtre avant envoi élargi (voir §3) ; OG propose, un humain décide | **renforcé** |
| Fuites de données personnelles | identité fictive seulement en démo/recette, jamais dans réseau, notifications, journal ; refus prouvés par tests hors démo | en place |
| Séparation des environnements | bases, rôles PostgreSQL, services et domaines distincts ; garde d'intégrité à chaque migration (empreinte de toutes les tables avant/après) | en place |
| Sauvegardes et reprise | sauvegarde quotidienne par environnement, empreinte SHA-256, copie B2, restauration isolée scriptée et testée | en place, avec 2 risques (§4) |

## 3. Vulnérabilités, classement et corrections

| # | Gravité | Constat | Statut |
|---|---|---|---|
| V1 | **Élevée** | Clé B2 de sauvegarde non limitée au bucket Arrimo (elle voit d'autres buckets du compte) | **non corrigé** : exige la console B2 (nouvelle clé restreinte au bucket, puis `arrimo-b2-configurer`) — action de Moustafa |
| V2 | **Élevée** | Clés d'API SH et mot de passe SMTP apparus dans une sortie d'outil lors d'une session antérieure | **non corrigé** : rotation en attente d'accord |
| V3 | Moyenne | Limite de connexion par courriel seulement : un même mot de passe pouvait être essayé sur de nombreux comptes | **corrigé** (d513c4a) : limite par adresse IP en plus ; test automatisé 7 |
| V4 | Moyenne | Filtre avant l'IA externe limité au format `P-00000` : références `R-…`, noms ou dates de naissance pouvaient passer si le mode IA était activé | **corrigé** (d513c4a) : champs nominatifs retirés, toute référence `XX-00000` masquée ; test existant vert |
| V5 | Moyenne | Copies `pg_dump` chiffrées côté fournisseur seulement (pas de chiffrement côté client) ; disques du VPS non chiffrés | à traiter avant toute donnée réelle (hébergement Canada) |
| V6 | Moyenne | Jeton de session en `localStorage` (vol possible en cas de XSS) | atténué par la CSP stricte ; risque résiduel accepté pour la démo |
| V7 | Faible | Compteurs anti-force brute en mémoire (remis à zéro au redémarrage, non partagés entre instances) | à déplacer en base pour la production |
| V8 | Faible | CSP `style-src 'unsafe-inline'` ; HSTS sans `includeSubDomains` | faible impact ; à durcir |
| V9 | Faible | 1 mise à jour de sécurité système en attente | mises à jour automatiques actives |
| V10 | Info | Aucune vulnérabilité de dépendance ; aucune injection SQL, aucun IDOR trouvés | — |

Aucune vulnérabilité **critique** trouvée.

## 4. Matrice de conformité (Québec) — état constaté, non une attestation

| Exigence | État | Constat |
|---|---|---|
| Loi 25 — responsable, politique, EFVP | **Partiel** | pages de confidentialité présentes ; EFVP non réalisée ; relecture juridique à faire |
| Loi 25 — consentement | **Partiel** | consentement usager/représentant obligatoire pour les trajectoires, consentements du portail des proches ; registre global des consentements à formaliser |
| Loi 25 — conservation et destruction | **Partiel** | suppression de compte proche, purge des sessions ; calendrier de conservation par catégorie à définir |
| Loi 25 — incidents de confidentialité | **Partiel** | journal, surveillance et alertes ; registre des incidents et procédure CAI à rédiger |
| Loi 25 / LRSSS — localisation | **Non** | serveur actuel hors Canada (démo seulement) ; l'installateur de production exige l'hébergement au Canada |
| LRSSS (R-22.1) — traçabilité des accès | **Respecté (technique)** | journaux immuables, refus journalisés, centre d'audit ; validation par un organisme à faire |
| LRSSS — produits technologiques certifiés (art. 92 et règle particulière) | **Non** | aucune démarche de certification entreprise ; Arrimo ne figure pas à la liste ministérielle |
| Séparation démo/test/production | **Respecté** | voir §2 |
| Données cliniques | **N/A en démo** | DSN et pathologies : fictifs, démo/recette seulement, refus prouvés ailleurs |

## 5. Interopérabilité

### 5.1 Arrimo Connect — ce qui existe côté Arrimo

| Mode | État | Preuve |
|---|---|---|
| REST Arrimo Connect v1 (HMAC-SHA256) | **réel, testé** | tests automatisés |
| ADT JSON | **réel, testé** | tests automatisés (admission, congé, idempotence, isolation) |
| HL7 v2 ADT sur HTTPS | **réel, testé** | tests automatisés |
| FHIR R4 (lecture : metadata, Organization, Location, HealthcareService) | **réel, testé (lecture seulement)** | tests automatisés ; aucune écriture FHIR |
| Webhooks sortants signés, nouvelles tentatives, abandon visible | **réel, testé** | tests automatisés ; console SH |
| Connecteur MAH (étapes, idempotence par référence externe) | **réel, testé avec un logiciel simulé** | test 6 des trajectoires |
| Import CSV / Excel par SH, correspondance de champs | **réel, testé** | tests automatisés |
| Identifiants externes, détection des doublons | **réel** | clés d'idempotence, `identites_liens`, empreinte d'identité |
| Surveillance et journal des échanges | **réel (nouveau)** | console SH « Intégrations » (test 8) |
| SFTP | **absent** (volontaire : aucun port ouvert) | — |
| OAuth 2.0, SSO OIDC/SAML | **absents** | à développer avant un pilote avec SSO d'établissement |

### 5.2 Logiciels du réseau — aucune compatibilité déclarée

| Logiciel | Ce qui est public | État avec Arrimo |
|---|---|---|
| Epic (DSN, Santé Québec) | API FHIR R4 et inscription d'applications sur open.epic ; DSN en déploiement par vagues depuis 2026 | **non testé — partenariat et accès à un bac à sable requis** |
| MEDITECH Expanse | bac à sable Greenfield, FHIR US Core en lecture, HL7 v2 sortant documenté | **non testé — partenariat requis** |
| Cristal-Net | dossier patient du CHU de Québec ; aucune interface publique documentée | **non testé — accès établissement requis** |
| SICHELD | système d'information clientèle des CHSLD (cadre normatif MSSS) | **non testé — partenariat requis** |
| SyMO (MédiSolution) | gestion des soins (CLSC, RPA, CHSLD) | **non testé — partenariat requis** |
| PointClickCare | API FHIR (USCDI) et programme Marketplace sur demande | **non testé — partenariat requis** |
| LGI, VitalHub | aucune documentation d'intégration publique trouvée | **non testé — à qualifier avec l'éditeur** |
| Logiciels de RPA, de CLSC/SAD (I-CLSC, RSIPA), de transport ambulancier | systèmes ministériels ou d'éditeurs, sans API publique trouvée | **non testé — partenariat requis** |

### 5.3 Source de vérité par catégorie (principe retenu)

| Donnée | Source de vérité | Rôle d'Arrimo |
|---|---|---|
| Identité et dossier clinique | DSN / dossier de l'établissement | aucune copie clinique ; référence seulement |
| Admission, congé, mouvement hospitalier | système ADT de l'hôpital | reçoit (ADT/HL7), n'écrit jamais |
| Orientation et attribution de place publique | MAH | reçoit ou consigne les étapes ; une RPA ne peut pas attribuer |
| État des lits et des chambres, préparation, coordination | Arrimo | source |
| Transport ambulancier | CCS | demande et suivi, sans remplacer la répartition |

## 6. Tests

- Suite complète : **593 tests, 592 réussis** au premier passage ; l'échec (traductions des erreurs de la démo des trajectoires) a été corrigé puis retesté (vert).
- Trajectoires : 8/8 (parcours MAH complet, direct avec convention, absence de place, place déclinée, refus, annulation, hébergement temporaire, origine hôpital, sécurité et isolation, connecteur MAH, **limite par IP**, **console des intégrations sans secret**).
- SH : 46/46 (sh-erp, cartes des modules, rôles) ; `sh-acces` exige un PostgreSQL isolé, non relancé ici.
- IDOR : 17/17 refus. Mots de passe connus : 0 hors démos.
- Scénarios de bout en bout sur la démo publique (données fictives) : 10 trajectoires créées depuis SH.
- Interruption de connexion, doublons, événements externes simulés : couverts par les tests du connecteur (idempotence, 401/403, rejets journalisés) ; **aucun essai avec un logiciel externe réel**.

## 7. Préparation

- **Certification ministérielle (PST)** : non prête. À faire : EFVP, hébergement au Canada, chiffrement côté client des sauvegardes, V1/V2, test d'intrusion externe, SSO, politique de conservation, dossier de certification.
- **Pilote** : prêt pour une **démonstration** et un **pilote sans données réelles**. Un pilote avec des données réelles exige d'abord l'hébergement au Canada, l'EFVP, V1, V2, V5 et une entente d'interface avec l'établissement.
