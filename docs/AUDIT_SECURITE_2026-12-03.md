# Arrimo — audit de sécurité, phase 2 (3 décembre 2026)

Suite des audits du 5 et du 9 novembre 2026. Périmètre : tout le code ajouté depuis le 9 novembre (refonte CHSLD, portail
et comptes des proches, visites, Chrono régional et territorial, Arrimo Connect, préhospitalier, DSN) et l'état du serveur.
Méthode : copie de la base de démonstration (données fictives) sur une instance locale dédiée ; aucun test d'écriture sur
les sites en ligne ; aucun secret affiché.

## 1. Résumé

| Domaine | Résultat |
|---|---|
| Accès sans session | 580 routes de l'API appelées sans connexion : seules les 3 routes publiques prévues répondent (`/public`, `/public/v1/urgences`, `/sante`). Routes SH désactivées sans clé (503). |
| Droits par rôle | Matrice 18 comptes × 191 routes de lecture. Entretien, intervenant, secours et direction régionale n'atteignent que leurs écrans. Les données nominatives sont vidées pour le rôle entretien. |
| Isolation entre établissements | 7 paires d'établissements : chaque route accessible rejouée avec l'établissement d'un autre ; aucune donnée étrangère. Nouvelles routes Chrono (accueil, réseau, capacités) : refus 403 hors périmètre, prouvé par test. |
| XSS stockée | 48 champs texte libres chargés de charges actives ; 7 comptes, tous les écrans ; portail des proches (téléphone et ordinateur) : aucune exécution. |
| Injection SQL | Aucune valeur de requête insérée dans le texte SQL (seulement des nombres bornés et des choix fixes). |
| Portail et comptes des proches | Jetons en empreinte, réponses identiques que le compte existe ou non, limite par adresse IP (adresse réelle derrière Nginx), sessions fermées après réinitialisation, accès révoqué dès que le résident sort. |
| Arrimo Connect | Signature HMAC comparée en temps constant, horodatage borné, clé stockée en empreinte. |
| Dépendances | `npm audit` : 0 vulnérabilité. Aucun secret dans le dépôt. |
| En-têtes | HSTS, CSP, X-Frame-Options DENY, nosniff, Referrer-Policy sur les 4 sites ; HTTP → HTTPS ; version de Nginx masquée. |

## 2. Corrigé dans le code (prouvé par des tests, publié le 3 décembre)

| # | Gravité | Constat | Correction |
|---|---|---|---|
| C1 | Moyen | Exports CSV (visites, Chrono, données, impact, NSA, formation, audit, export client, Mouvements, Chrono régional, comptes) : une valeur saisie commençant par `=`, `+`, `-` ou `@` devenait une formule à l'ouverture dans un tableur. | `src/csv.js` : apostrophe devant toute valeur à risque, nombres intacts ; appliqué à tous les exports serveur et navigateur ; le JSON de l'export client garde la valeur exacte. Test `tests/audit-securite-20261203.test.cjs`. |
| C2 | Faible | Un intervalle de tâche de fond trop grand (au-delà de 2^31 ms) était ramené à 1 ms par Node : la tâche tournait en boucle et saturait la base. | `src/server.js` : intervalles bornés. |

## 3. À décider ou à faire sur le serveur (rien n'a été modifié)

| # | Gravité | Constat | Action proposée |
|---|---|---|---|
| S1 | **Élevé** | La clé Backblaze voit 4 buckets, dont celui d'un autre projet (déjà signalé le 5 nov.). | **Vous** : créer une clé limitée au bucket `arrimo-sauvegardes`, la saisir avec `arrimo-b2-configurer`, révoquer l'ancienne. |
| S2 | **Élevé** | La démo publique (identifiants partagés) tourne sous le même compte système `arrimo` que le site principal et peut lire sa configuration. | Compte système dédié à la démo, avec votre accord. |
| S4 | Moyen | `ARRIMO_MFA_ENCRYPTION_KEY` absente sur démo, recette et principal : secrets de double authentification, secrets Arrimo Connect et remises stockés en clair. La production refuse de démarrer sans cette clé. | Générer la clé sur le serveur (recette d'abord). |
| S3 | Moyen | Sauvegardes non chiffrées avant envoi. Acceptable avec des données fictives, interdit avec de vraies données. | Chiffrer avant envoi, au plus tard avec la production. |
| S5 | Moyen | La surveillance ne prévient personne. | Alerte par courriel quand le courriel professionnel existera. |
| S9 | Faible | 445 bases PostgreSQL dont environ 200 copies de restauration ou de vérification ; `CONNECT` accordé à `PUBLIC` sur 363 bases. | Nettoyage et `REVOKE CONNECT`, avec votre accord. |
| S8 | Faible | 103 copies de `configuration.env` et 23 dossiers de publication anciens (accès root seulement). | Politique de rétention, puis nettoyage. |
| S11 | Faible | SSH : `X11Forwarding yes` ; 20 paquets à mettre à jour ; redémarrage du noyau demandé par le système. | Durcissement, mises à jour et redémarrage planifié. |
| S14 | Faible | La démo envoie deux en-têtes de sécurité en double, dont `Referrer-Policy` avec deux valeurs (Nginx et application). | Retirer l'en-tête de la configuration Nginx de la démo. |
| S12 | Faible | Le blocage après 8 échecs dépend de l'adresse courriel : un tiers peut bloquer un compte 15 minutes. | À arbitrer (protège aussi des essais distribués). |
| S13 | Faible | Jeton de session dans `localStorage`, atténué par la CSP. | À réévaluer avant le pilote. |

## 4. Non couvert par cette phase

- Console SH en ligne : contient les contacts réels des clients ; couverte par ses suites de tests et le contrôle des en-têtes, pas par un parcours en ligne.
- Test d'intrusion indépendant, évaluation Loi 25 et hébergement au Canada : toujours requis avant toute donnée réelle. Arrimo n'est pas déclaré conforme.

## 5. Traité le 3 décembre au soir (accord de Moustafa : « on laisse Backblaze et on attaque tout le reste »)

| # | État |
|---|---|
| S1 Backblaze | **Laissé pour plus tard**, à la demande de Moustafa. |
| S2 Compte de la démo | **Réglé.** La démo publique tourne sous le compte système `arrimo-demo` (groupe des fichiers de `/opt/arrimo-demo`, surcharge systemd `compte-dedie.conf`, script de publication mis à jour) ; elle ne peut plus lire la configuration du site principal (vérifié). |
| S4 Chiffrement des secrets | **Réglé** sur recette, démo et principal : une clé distincte par environnement (copie de chaque configuration avant modification). `db/chiffrer-secrets.js` chiffre les secrets déjà stockés (aucun n'était en clair) ; les nouveaux le sont automatiquement. |
| S9 Bases | **Réglé.** 354 copies de test et de vérification supprimées (la plus récente de chaque restauration est gardée) ; droit de connexion retiré à `PUBLIC` sur toutes les bases d'Arrimo, accordé explicitement aux rôles des services ; services redémarrés et vérifiés. Bases des autres projets non touchées. |
| S11 SSH et mises à jour | **Réglé** : `X11Forwarding no` ; paquets à jour. **Reste** : redémarrage du serveur (noyau et systemd), à planifier. |
| S14 En-têtes en double | **Réglé** (configuration Nginx de la démo, copie avant modification). |
| S8 Copies de configuration | **Reste à faire par Moustafa** : la suppression a été bloquée par la protection de la session (commande dans le compte rendu). |
| Divers | Comptes de démo de l'Ontario (`ltc.on`, `hospital.on`) ; plus d'appel refusé aux demandes de rattachement quand le portail des proches est désactivé. |

## 6. Phase 3 (4 décembre 2026) : code ajouté depuis le 3 décembre

Périmètre : OG Voix (bulletins module par module, supervision, réglages), navigation d'OG par commande, outil territoire du copilote,
Chrono régional (accueil à 5 cartes, capacités, annuaire), disponibilité par chambre, confirmation visible, traduction des textes
enregistrés (`src/textes-en.js`), règle unique de validité des confirmations. Même méthode : copie de la démo, instance locale.

| Domaine | Résultat |
|---|---|
| Accès sans session | 584 routes : toujours 3 publiques (200), 534 refusées (401), routes SH sans clé 503, formulaires publics 400. |
| Droits par rôle | 15 comptes × routes de lecture. Nouveaux accès : `/og/voix/bulletin` (tous, limité à l'établissement) et `/chrono/regional/accueil` (cartes agrégées, aucune donnée nominative vérifiée). L'entretien n'atteint aucune route Chrono régional (403 sur les 5). |
| Isolation | Bulletin OG Voix d'un autre établissement : 403 dans les 5 cas testés (CHSLD → CHSLD, CHSLD → hôpital, hôpital → hôpital, entretien, équipe de soins). Périmètre élargi (région, province, groupe, réseau) : 403 pour l'équipe de soins ; l'entretien reste sur son établissement. Détail d'un établissement, NSA nominatif et capacités hors périmètre : 403. |
| Données | Bulletin de l'entretien : aucune identité ni référence de résident. Copilote (outil territoire) : périmètres non activés refusés ; l'entretien garde ses seules réponses (chambres, messages). |
| Réglages personnels | `PUT /moi/og-supervision` : valeurs bornées (fréquence 1–240, volume 0–1, vitesse 0,6–1,6), périmètre filtré par motif strict, heures validées ; `PUT /moi/og-voix` invalide : 400. |
| XSS stockée | 48 colonnes + numéros de chambre, codes de lit, zones de poste chargés ; 7 comptes, 137 écrans, plus les éléments ouverts par un clic (liste des chambres, confirmation, panneau et bulletin OG Voix, navigation par commande) : aucune exécution, charges présentes à l'écran sous forme de texte. Le champ `fonction` des postes refuse les caractères de balisage (contrainte de la base). |
| Traduction des textes enregistrés | Copie seulement (le cache français n'est jamais modifié, prouvé par test) ; jamais sur `/admin` et `/structure` (formulaires pré-remplis) ; textes saisis par les personnes inchangés. |
| Dépendances, secrets, en-têtes | `npm audit` : 0 vulnérabilité ; aucun secret dans les commits ; aucun `.env` ni `.local` suivi ; en-têtes complets et uniques sur les 4 sites, HTTP → HTTPS. |
| Corrections du 3 décembre | Toujours en place (compte `arrimo-demo`, clés de chiffrement des 3 environnements, SSH, pare-feu, fail2ban, paquets à jour). |

Aucun défaut nouveau. Restent ouverts (décision ou action de Moustafa) : S1 clé Backblaze ; S3 chiffrement des sauvegardes
(choisir qui garde la clé privée hors du serveur) ; S5 alertes (courriel professionnel) ; S8 copies de configuration
(55 fichiers et 23 dossiers, commande dans le compte rendu) ; S11 redémarrage du serveur (toujours demandé par le système) ;
S12 blocage par adresse ; S13 jeton dans `localStorage` ; test d'intrusion indépendant, Loi 25 et hébergement au Canada avant toute
donnée réelle.
