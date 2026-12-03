'use strict';
/**
 * OG Voix (cahiers « OG vocal & Chrono Voice » et « supervision vocale généralisée », 3 déc. 2026).
 * Le serveur ne fabrique que des phrases à partir de données STRUCTURÉES déjà calculées par Arrimo (moteur Chrono, tâches, nettoyage) :
 * aucun registre parallèle, aucune donnée inventée, aucun nom de patient ni information médicale (références et nombres seulement).
 * - Bulletin : situation du périmètre choisi + ce qui concerne le rôle (direction, coordination, soins, entretien).
 * - Lecture : par la voix d'OG dans le navigateur (moteur vocal existant, public/og-vocal-moteur.js) ; aucun service externe ajouté.
 * Activation par établissement depuis SH (module og_voix, actif sauf désactivation explicite).
 */
const { ErreurHttp } = require('./db');
const { exigerEtablissement } = require('./auth');
const TE = require('./types-etablissement');

const n = (x) => (x && typeof x === 'object' ? null : Number(x || 0));
const pl = (k, un, plusieurs) => `${k} ${k === 1 ? un : plusieurs}`;

async function etablissement(pool, u, etabId) {
  const id = Number(etabId);
  if (!Number.isSafeInteger(id) || id < 1) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'etablissement_id' });
  exigerEtablissement(u, id);
  const e = (await pool.query('SELECT id, nom, type_etablissement, modules FROM etablissements WHERE id = $1', [id])).rows[0];
  if (!e) throw new ErreurHttp(404, 'etab_introuvable');
  if (!TE.moduleActif(e, 'og_voix')) throw new ErreurHttp(403, 'module_desactive', { module: 'og_voix' });
  // Règles de l'établissement (Paramètres des modules) : rôles autorisés, fréquence par défaut, annonces
  e.regles = await require('./taches').lireParametres(pool, id, 'og_voix');
  if (!e.regles.roles.includes(u.role)) throw new ErreurHttp(403, 'role_insuffisant');
  return e;
}

/** Faits structurés et phrases du bulletin. `perimetre` : « etablissement » (défaut) ou « niveau:id » d'un périmètre Chrono autorisé. */
async function bulletin(pool, u, q = {}) {
  const e = await etablissement(pool, u, q.etablissement_id);
  const en = u.langue === 'en'; const T = (fr, an) => (en ? an : fr);
  const faits = {}; const phrases = [];
  const heure = new Date().toLocaleTimeString(en ? 'en-CA' : 'fr-CA', { hour: '2-digit', minute: '2-digit', timeZone: process.env.ARRIMO_FUSEAU || 'America/Toronto' });
  // Ce qui concerne la personne : ses tâches (tous les rôles), le nettoyage (entretien)
  const taches = (await pool.query(`SELECT count(*) FILTER (WHERE statut IN ('a_faire', 'en_cours'))::int AS ouvertes,
      count(*) FILTER (WHERE statut IN ('a_faire', 'en_cours') AND echeance < now())::int AS retard,
      min(COALESCE(assigne_le, cree_le)) FILTER (WHERE statut = 'a_faire') AS plus_ancienne
    FROM taches_etab WHERE etablissement_id = $1 AND (assigne_a = $2 OR (assigne_a IS NULL AND assigne_role = $3))`, [e.id, u.id, u.role])).rows[0];
  faits.mes_taches = taches.ouvertes; faits.mes_taches_retard = taches.retard;
  const nett = (await pool.query(`SELECT count(*) FILTER (WHERE etat = 'nettoyage')::int AS a_preparer FROM lits WHERE etablissement_id = $1 AND actif`, [e.id])).rows[0];
  faits.chambres_a_preparer = nett.a_preparer;
  if (u.role === 'entretien') {
    phrases.push(T(`Il est ${heure}.`, `It is ${heure}.`));
    phrases.push(taches.ouvertes ? T(`Vous avez ${pl(taches.ouvertes, 'tâche en attente', 'tâches en attente')}.`, `You have ${pl(taches.ouvertes, 'pending task', 'pending tasks')}.`) : T('Aucune tâche en attente pour vous.', 'No pending task for you.'));
    if (taches.plus_ancienne) { const m = Math.round((Date.now() - new Date(taches.plus_ancienne).getTime()) / 60000); phrases.push(T(`La plus ancienne vous attend depuis ${m} minutes.`, `The oldest has been waiting for ${m} minutes.`)); }
    if (taches.retard) phrases.push(T(`${pl(taches.retard, 'tâche est en retard', 'tâches sont en retard')}.`, `${pl(taches.retard, 'task is late', 'tasks are late')}.`));
    phrases.push(nett.a_preparer ? T(`${pl(nett.a_preparer, 'chambre est à préparer', 'chambres sont à préparer')}.`, `${pl(nett.a_preparer, 'room needs preparing', 'rooms need preparing')}.`) : T('Aucune chambre à préparer.', 'No room to prepare.'));
    return { faits, texte: phrases.join(' '), perimetre: 'etablissement', regles: e.regles, calcule_le: new Date().toISOString() };
  }
  // Situation du périmètre : même moteur que Chrono (cache partagé), mêmes permissions
  const cr = require('./chrono-regional');
  let cible = { niveau: 'etablissement', id: e.id };
  if (q.perimetre && q.perimetre !== 'etablissement') { const [niveau, x] = String(q.perimetre).split(':'); cible = niveau === 'province' ? { niveau, code: x } : { niveau, id: Number(x) }; }
  const v = await cr.vue(pool, u, cible);
  const t = v.totaux; const hebergement = e.type_etablissement !== 'hopital';
  Object.assign(faits, { lits_libres: t.lits_hopital_libres, places_libres: t.places_chsld_libres, reservees: t.places_reservees, preparation: t.chambres_preparation,
    civieres_occupees: t.civieres_occupees, ambulances: t.ambulances_attendues, nsa: n(t.nsa), admissions: t.admissions_prevues,
    transports_attente: t.transports_attente, transports_actifs: t.transports_actifs, escalades: t.escalade, situations: (v.interventions || []).length });
  const nom = cible.niveau === 'etablissement' ? e.nom : (v.niveau?.nom || '');
  phrases.push(T(`Bulletin OG de ${heure}${nom ? `, ${cible.niveau === 'etablissement' ? '' : 'périmètre '}${nom}` : ''}.`, `OG bulletin at ${heure}${nom ? `, ${cible.niveau === 'etablissement' ? '' : 'scope '}${nom}` : ''}.`));
  if (cible.niveau !== 'etablissement') phrases.push(T(`${pl(t.etablissements, 'établissement suivi', 'établissements suivis')}, dont ${t.connectes} connectés.`, `${pl(t.etablissements, 'facility', 'facilities')} monitored, ${t.connectes} connected.`));
  if (!hebergement || cible.niveau !== 'etablissement') {
    phrases.push(T(`${pl(t.lits_hopital_libres, 'lit hospitalier libre', 'lits hospitaliers libres')}.`, `${pl(t.lits_hopital_libres, 'free hospital bed', 'free hospital beds')}.`));
    if (t.civieres_occupees) phrases.push(T(`${pl(t.civieres_occupees, 'patient occupe une civière', 'patients occupent une civière')} à l’urgence.`, `${pl(t.civieres_occupees, 'patient is', 'patients are')} on emergency stretchers.`));
    if (t.ambulances_attendues) phrases.push(T(`${pl(t.ambulances_attendues, 'ambulance est annoncée', 'ambulances sont annoncées')}.`, `${pl(t.ambulances_attendues, 'ambulance is', 'ambulances are')} announced.`));
    if (n(t.nsa)) phrases.push(T(`${pl(n(t.nsa), 'patient en niveau de soins alternatif', 'patients en niveau de soins alternatif')}.`, `${pl(n(t.nsa), 'alternate level of care patient', 'alternate level of care patients')}.`));
  }
  if (hebergement || cible.niveau !== 'etablissement') {
    phrases.push(T(`${pl(t.places_chsld_libres, 'place d’hébergement libre', 'places d’hébergement libres')}, ${pl(t.places_reservees, 'réservée', 'réservées')}, ${t.chambres_preparation} en préparation.`,
      `${pl(t.places_chsld_libres, 'free residential place', 'free residential places')}, ${t.places_reservees} reserved, ${t.chambres_preparation} being prepared.`));
    if (t.admissions_prevues) phrases.push(T(`${pl(t.admissions_prevues, 'admission prévue', 'admissions prévues')}.`, `${pl(t.admissions_prevues, 'planned admission', 'planned admissions')}.`));
  }
  if (t.transports_attente || t.transports_actifs) phrases.push(T(`Transports : ${t.transports_attente} en attente, ${t.transports_actifs} en cours.`, `Transport: ${t.transports_attente} waiting, ${t.transports_actifs} under way.`));
  if (t.escalade) phrases.push(T(`${pl(t.escalade, 'escalade est ouverte', 'escalades sont ouvertes')}.`, `${pl(t.escalade, 'escalation is', 'escalations are')} open.`));
  if (taches.ouvertes) phrases.push(T(`Vous avez ${pl(taches.ouvertes, 'tâche ouverte', 'tâches ouvertes')}${taches.retard ? `, dont ${taches.retard} en retard` : ''}.`, `You have ${pl(taches.ouvertes, 'open task', 'open tasks')}${taches.retard ? `, ${taches.retard} late` : ''}.`));
  const reco = (v.interventions || []).find((i) => i.recommandation);
  if (reco) phrases.push(T(`Recommandation d’OG : ${reco.recommandation}`, `OG recommendation: ${reco.recommandation}`));
  phrases.push(T('OG propose, une personne habilitée décide.', 'OG proposes; an authorised person decides.'));
  return { faits, regles: e.regles, texte: phrases.join(' '), perimetre: cible.niveau === 'etablissement' ? 'etablissement' : `${cible.niveau}:${cible.id ?? cible.code}`, calcule_le: v.maintenant };
}

function brancher(api, pool, route) {
  api.get('/og/voix/bulletin', route((req) => bulletin(pool, req.utilisateur, req.query)));
}
module.exports = { bulletin, brancher };
