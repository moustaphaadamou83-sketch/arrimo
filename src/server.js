const { creerPool } = require('./db');
const { creerApp } = require('./app');
const { detecterBlocages } = require('./services');
const demo = require('./demo');

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL manquant (voir .env.example).');
  process.exit(1);
}
const pool = creerPool(url);
const app = creerApp(pool);
const port = Number(process.env.PORT || 3010);
// Par défaut, écoute seulement en local : Nginx fait le pont avec Internet en HTTPS
const hote = process.env.HOST || '127.0.0.1';

{
  const env = require('./environnement');
  if (env.estProduction()) {
    const problemes = env.problemesProduction();
    if (problemes.length) { console.error(`Démarrage refusé en production : ${problemes.join(' ; ')}`); process.exit(1); }
  }
}
app.listen(port, hote, () => console.log(`Arrimo sur ${hote}:${port}`));

// Détection des blocages toutes les 15 minutes (et une fois au démarrage).
// Sur le serveur de démonstration, recalage des horloges de la démo d'abord, si personne ne l'utilise.
const intervalle = Number(process.env.BLOCAGES_MINUTES || 15) * 60000;
const tourner = () => demo.tacheDeFond(() => demo.recaler(pool)
  .then((min) => { if (min) console.log(`Démo recalée de ${min} min.`); })
  .catch((e) => console.error('Recalage de la démo :', e.message))
  .then(async () => {
    const debut = Date.now();
    const changes = await detecterBlocages(pool);
    // Heure réelle du contrôle : l'interface affiche « dernier contrôle », jamais « données actualisées » sans lecture
    await require('./vigilance').noterControle(pool, 'blocages', debut, { lits_modifies: changes });
  })
  .catch((e) => console.error('Détection des blocages :', e.message)));
tourner();
setInterval(tourner, intervalle);

setInterval(() => require('./proches-comptes').entretien(pool).catch((e) => console.error('Arrimo Famille, entretien :', e.code || e.name)), 60 * 60000).unref();
// Suivi des alertes (chantier coordination, lot 2) : ouverture, levée et escalade ; aucune action exécutée automatiquement
// Intervalle borné (audit du 3 déc. 2026) : au-delà de 2^31 - 1 ms, Node le ramène à 1 ms et la tâche tourne en boucle.
const minutesEnMs = (v, defaut) => Math.min(Math.max(Number(v) || defaut, 0.05) * 60000, 2 ** 31 - 1);
setInterval(() => require('./suivi-alertes').tourner(pool).catch((e) => console.error('Suivi des alertes :', e.code || e.name)), minutesEnMs(process.env.SUIVI_ALERTES_MINUTES, 2)).unref();
setInterval(() => require('./prealertes-transport').veiller(pool).catch((e) => console.error('Préalertes transport :', e.code || e.name)), 60000).unref();
setInterval(() => require('./chrono').notifierAttentes(pool).catch((e) => console.error('Alertes Chrono :', e.code || e.name)), 60000).unref();
// Événements métier (4 déc. 2026) : reprise des consommateurs secondaires en échec (notifications, signal en direct) — aucune action perdue
setInterval(() => require('./evenements-metier').reprendre(pool).catch((e) => console.error('Événements métier, reprise :', e.code || e.name)), 2 * 60000).unref();
setInterval(() => require('./taches').notifierRetards(pool).catch((e) => console.error('Tâches en retard :', e.code || e.name)), 15 * 60000).unref();
setInterval(() => require('./chrono-regional').instantanes(pool).catch((e) => console.error('Instantanés régionaux :', e.code || e.name)), 60 * 60000).unref();
setTimeout(() => require('./chrono-regional').instantanes(pool).catch(() => {}), 90000).unref();
setInterval(() => require('./places-chsld').notifierPlacesLiberees(pool).catch((e) => console.error('Places libérées :', e.code || e.name)), 5 * 60000).unref();
setInterval(() => require('./postes').appliquerAbsences(pool).catch((e) => console.error('Absences :', e.code || e.name)), 15 * 60000).unref();
setInterval(() => require('./famille').relancer(pool).catch((e) => console.error('Relances famille :', e.code || e.name)), 15 * 60000).unref();
// Webhooks sortants signés : file d'envoi traitée toutes les 30 s (nouvelles tentatives, abandon visible en supervision)
setInterval(() => require('./webhooks').envoyer(pool).catch((e) => console.error('Webhooks :', e.code || e.name)), 30000).unref();
// Remises de secrets expirées : contenu chiffré effacé
setInterval(() => require('./remises').purger(pool).catch((e) => console.error('Remises de secrets :', e.code || e.name)), 60 * 60000).unref();
// Positions des unités de secours : conservées 24 h au plus
// Confirmation rapide des préalertes : sans réponse dans le délai, la demande est acceptée et la civière réservée
setInterval(() => require('./msss-urgences').lire(pool).catch((e) => console.error('Lecture MSSS :', e.code || e.name)), 60 * 60000).unref();
// Démo vivante (démonstration seulement) : scénarios Chrono, Transports, Bourse recalés toutes les 5 min
require('./demo-vivante').entretenir(pool).catch((e) => console.error('Démo vivante :', e.code || e.name));
setInterval(() => require('./demo-vivante').entretenir(pool).catch((e) => console.error('Démo vivante :', e.code || e.name)), 5 * 60000).unref();
setInterval(() => require('./visites').manquees(pool).catch((e) => console.error('Visites manquées :', e.code || e.name)), 5 * 60000).unref();
setInterval(() => require('./crise').echeances(pool).catch((e) => console.error('Mode crise, escalade :', e.code || e.name)), 60000).unref();
setInterval(() => require('./urgences-direct').echeances(pool).catch((e) => console.error('Urgences en direct :', e.code || e.name)), 60000).unref();
setInterval(() => require('./reservations').echeances(pool).catch((e) => console.error('Confirmation rapide :', e.code || e.name)), 5000).unref();
setInterval(() => require('./prealertes').purgerPositions(pool).catch((e) => console.error('Positions des unités :', e.code || e.name)), 60 * 60000).unref();
setInterval(() => require('./portail-notifications').envoyer(pool).catch((e) => console.error('Notifications du portail :', e.code || e.name)), 60000).unref();

// Démonstration : la capacité des hôpitaux sans compte évolue doucement (toutes les 3 minutes par défaut)
const { simuler } = require('./simulation');
if (demo.estDemo()) {
  setInterval(() => demo.tacheDeFond(() => simuler(pool)).catch((e) => console.error('Simulation de la démo :', e.message)), minutesEnMs(process.env.SIMULATION_MINUTES, 3));
}
