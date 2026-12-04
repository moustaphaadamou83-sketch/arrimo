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

/**
 * Bulletin MODULE PAR MODULE (cahier « bulletin vocal intelligent », 4 déc. 2026) : une section par module actif et autorisé,
 * avec son nom, sa situation, ce qui attend, les durées mesurées par Chrono, les actions nécessaires et l'écran à ouvrir.
 * Chaque fait vient d'une table opérationnelle existante ; aucun événement n'est compté deux fois (chaque fait a UN module).
 * `action` = la section demande une intervention (sert au mode intelligent, qui se tait sans changement ni action).
 */
async function sections(pool, u, e, v, en) {
  const T = (fr, an) => (en ? an : fr); const hop = e.type_etablissement === 'hopital'; const id = e.id;
  const ligne = v.etablissements.find((x) => x.id === id) || {};
  const age = (d) => (d ? Math.round((Date.now() - new Date(d).getTime()) / 60000) : null);
  const duree = (m) => { if (m == null) return ''; const j = Math.round(m / 1440); const h = Math.round(m / 60); return m >= 1440 ? T(pl(j, 'jour', 'jours'), pl(j, 'day', 'days')) : m >= 90 ? T(pl(h, 'heure', 'heures'), pl(h, 'hour', 'hours')) : T(pl(Math.max(0, m), 'minute', 'minutes'), pl(Math.max(0, m), 'minute', 'minutes')); };
  const S = [];
  const ajouter = (module, titre, vue, phrases, faits, action = false) => { const p = phrases.filter(Boolean); if (p.length) S.push({ module, titre, vue, texte: p.join(' '), faits, action }); };
  const q = async (sql, params = [id]) => (await pool.query(sql, params)).rows[0] || {};
  // Capacités (lits ou places)
  const l = ligne.lits || {};
  if (ligne.lits) ajouter('capacites', T('Capacités', 'Capacity'), hop ? 'lits' : 'c-chambres', [
    (hop ? T(`${pl(l.libres, 'lit libre', 'lits libres')} sur ${l.total}`, `${pl(l.libres, 'free bed', 'free beds')} out of ${l.total}`) : T(`${pl(l.libres, 'place libre', 'places libres')} sur ${l.total}`, `${pl(l.libres, 'free place', 'free places')} out of ${l.total}`))
      + T(`, ${pl(l.reservees, 'réservée', 'réservées')}, ${l.preparation} en préparation, ${pl(l.indisponibles, 'indisponible', 'indisponibles')}.`, `, ${l.reservees} reserved, ${l.preparation} being prepared, ${l.indisponibles} unavailable.`),
    l.libres && !l.confirmees ? T('Ces disponibilités ne sont pas confirmées (ou leur confirmation a expiré) : à vérifier.', 'These availabilities are not confirmed (or the confirmation expired): to check.') : ''], { libres: l.libres, reservees: l.reservees, preparation: l.preparation }, l.libres > 0 && !l.confirmees);
  // Urgences (hôpital)
  if (hop && ligne.urgences) { const u2 = ligne.urgences;
    ajouter('urgences', T('Urgences', 'Emergency'), 'urgence', [T(`${pl(u2.occupees, 'civière occupée', 'civières occupées')} sur ${u2.civieres}, taux ${u2.taux} %.`, `${pl(u2.occupees, 'occupied stretcher', 'occupied stretchers')} out of ${u2.civieres}, ${u2.taux}% occupancy.`),
      u2.ambulances_attendues ? T(`${pl(u2.ambulances_attendues, 'ambulance annoncée', 'ambulances annoncées')}.`, `${pl(u2.ambulances_attendues, 'ambulance', 'ambulances')} announced.`) : '',
      u2.taux >= 90 ? T('Saturation : examiner les capacités alternatives.', 'Saturation: review alternative capacity.') : ''], { occupees: u2.occupees, taux: u2.taux, ambulances: u2.ambulances_attendues }, u2.taux >= 90); }
  // Admissions
  if (hop) { const a = await q(`SELECT count(*) FILTER (WHERE statut = 'attente')::int n, min(cree_le) FILTER (WHERE statut = 'attente') AS plus_ancienne FROM demandes_admission WHERE etablissement_id = $1`);
    ajouter('admissions', T('Admissions', 'Admissions'), 'admissions', [a.n ? T(`${pl(a.n, 'patient attend', 'patients attendent')} une admission ; la plus ancienne attend depuis ${duree(age(a.plus_ancienne))}.`, `${pl(a.n, 'patient awaits', 'patients await')} admission; the oldest has been waiting for ${duree(age(a.plus_ancienne))}.`) : T('Aucune admission en attente.', 'No admission waiting.')], { attente: a.n || 0 }, (a.n || 0) > 0 && age(a.plus_ancienne) > 240); }
  else { const d = await q(`SELECT count(*) FILTER (WHERE statut IN ('recue', 'documents_manquants', 'en_verification'))::int attente, count(*) FILTER (WHERE statut IN ('place_proposee', 'acceptee'))::int prevues,
      min(cree_le) FILTER (WHERE statut IN ('recue', 'documents_manquants', 'en_verification')) AS plus_ancienne FROM demandes_hebergement WHERE etablissement_id = $1`);
    ajouter('admissions', T('Demandes d’hébergement et admissions', 'Placement requests and admissions'), 'c-demandes', [d.attente ? T(`${pl(d.attente, 'demande à traiter', 'demandes à traiter')}, la plus ancienne depuis ${duree(age(d.plus_ancienne))}.`, `${pl(d.attente, 'request to process', 'requests to process')}, the oldest for ${duree(age(d.plus_ancienne))}.`) : T('Aucune demande à traiter.', 'No request to process.'),
      d.prevues ? T(`${pl(d.prevues, 'admission prévue', 'admissions prévues')}.`, `${pl(d.prevues, 'planned admission', 'planned admissions')}.`) : ''], { attente: d.attente || 0, prevues: d.prevues || 0 }, (d.attente || 0) > 0); }
  // NSA (hôpital)
  if (hop && ligne.nsa && typeof ligne.nsa.patients === 'number') ajouter('nsa', T('NSA', 'Alternate level of care'), 'nsa', [T(`${pl(ligne.nsa.patients, 'patient en NSA', 'patients en NSA')}${ligne.nsa.attente_chsld ? `, dont ${ligne.nsa.attente_chsld} en attente d’hébergement` : ''}${ligne.nsa.mediane_j != null ? `, durée médiane ${ligne.nsa.mediane_j} jours` : ''}.`, `${pl(ligne.nsa.patients, 'ALC patient', 'ALC patients')}${ligne.nsa.attente_chsld ? `, ${ligne.nsa.attente_chsld} awaiting placement` : ''}${ligne.nsa.mediane_j != null ? `, median ${ligne.nsa.mediane_j} days` : ''}.`),
    ligne.nsa.prolonges ? T(`${pl(ligne.nsa.prolonges, 'dossier dépasse', 'dossiers dépassent')} 30 jours.`, `${pl(ligne.nsa.prolonges, 'file exceeds', 'files exceed')} 30 days.`) : ''], { nsa: ligne.nsa.patients, prolonges: ligne.nsa.prolonges }, (ligne.nsa.prolonges || 0) > 0);
  // Résidents et séjours (hébergement)
  if (!hop) { const r = await q(`SELECT count(*) FILTER (WHERE statut = 'present')::int present, count(*) FILTER (WHERE statut = 'hospitalise')::int hospitalise, count(*) FILTER (WHERE statut = 'preadmission')::int preadmission,
      count(*) FILTER (WHERE depart_prevu ->> 'le' IS NOT NULL AND (depart_prevu ->> 'le') ~ '^\d{4}-' AND (depart_prevu ->> 'le')::timestamptz < now() + interval '24 hours' AND statut = 'present')::int departs FROM residents WHERE etablissement_id = $1`);
    ajouter('residents', T('Résidents et séjours', 'Residents and stays'), 'c-residents', [T(`${r.present} résidents présents, ${pl(r.hospitalise, 'hospitalisé', 'hospitalisés')} avec place conservée, ${pl(r.preadmission, 'en préadmission', 'en préadmission')}.`, `${r.present} residents present, ${r.hospitalise} in hospital with place kept, ${r.preadmission} in pre-admission.`),
      r.departs ? T(`${pl(r.departs, 'départ prévu', 'départs prévus')} dans les 24 heures.`, `${pl(r.departs, 'planned departure', 'planned departures')} within 24 hours.`) : ''], { present: r.present, hospitalise: r.hospitalise, departs: r.departs }); }
  // Mouvements et transferts
  { const m = hop ? await q(`SELECT count(*) FILTER (WHERE (origine_id = $1 OR destination_id = $1) AND statut NOT IN ('termine', 'annule', 'refuse', 'arrive', 'recu'))::int actifs FROM transferts`)
      : await q(`SELECT count(*) FILTER (WHERE (origine_id = $1 OR destination_id = $1) AND statut NOT IN ('cloturee', 'annulee', 'refusee', 'reintegree', 'expiree'))::int actifs FROM coordinations`);
    ajouter('mouvements', T('Mouvements et transferts', 'Movements and transfers'), hop ? 'transferts' : 'c-mouvements', [m.actifs ? T(`${pl(m.actifs, 'transfert ou coordination en cours', 'transferts ou coordinations en cours')}.`, `${pl(m.actifs, 'transfer or coordination', 'transfers or coordinations')} under way.`) : T('Aucun transfert en cours.', 'No transfer under way.')], { actifs: m.actifs || 0 }); }
  // Ambulances (préalertes vers l'hôpital)
  if (hop) { const a = await q(`SELECT count(*)::int n, min(heure_prevue) FILTER (WHERE heure_prevue > now()) AS prochaine FROM prealertes WHERE destination_id = $1 AND statut NOT IN ('cloturee', 'annulee', 'remplacee')`);
    if (a.n) ajouter('ambulances', T('Ambulances', 'Ambulances'), 'liaison', [T(`${pl(a.n, 'ambulance annoncée', 'ambulances annoncées')}${a.prochaine ? `, la prochaine arrivée estimée dans ${duree(-age(a.prochaine))}` : ''}.`, `${pl(a.n, 'ambulance', 'ambulances')} announced${a.prochaine ? `, next estimated arrival in ${duree(-age(a.prochaine))}` : ''}.`)], { annoncees: a.n }, true); }
  // Transports
  { const t = ligne.transports || {}; const v1 = (v.transports || []).filter((d) => d.statut === 'demandee' && !d.unite);
    ajouter('transports', T('Transports', 'Transport'), 'transports-planifies', [T(`${t.en_attente || 0} en attente, ${t.actifs || 0} en cours.`, `${t.en_attente || 0} waiting, ${t.actifs || 0} under way.`),
      v1.length ? T(`${pl(v1.length, 'demande attend', 'demandes attendent')} l’affectation d’un véhicule, la plus ancienne depuis ${duree(Math.max(...v1.map((d) => d.attente_min || 0)))}.`, `${pl(v1.length, 'request awaits', 'requests await')} a vehicle, the oldest for ${duree(Math.max(...v1.map((d) => d.attente_min || 0)))}.`) : ''], { attente: t.en_attente || 0, actifs: t.actifs || 0, non_affectes: v1.length }, v1.length > 0); }
  // Entretien
  { const n2 = await q(`SELECT count(*) FILTER (WHERE etat = 'nettoyage')::int a_preparer, min(etat_depuis) FILTER (WHERE etat = 'nettoyage') AS depuis FROM lits WHERE etablissement_id = $1 AND actif`);
    ajouter('entretien', T('Entretien', 'Housekeeping'), hop ? 'nettoyage' : 'nettoyage', [n2.a_preparer ? T(`${pl(n2.a_preparer, 'chambre à préparer', 'chambres à préparer')}, la plus ancienne depuis ${duree(age(n2.depuis))}.`, `${pl(n2.a_preparer, 'room to prepare', 'rooms to prepare')}, the oldest for ${duree(age(n2.depuis))}.`) : T('Aucune chambre à préparer.', 'No room to prepare.')], { a_preparer: n2.a_preparer || 0 }, (n2.a_preparer || 0) > 0 && age(n2.depuis) > 60); }
  // Personnel et tâches
  { const t = await q(`SELECT count(*) FILTER (WHERE statut IN ('a_faire', 'en_cours'))::int ouvertes, count(*) FILTER (WHERE statut IN ('a_faire', 'en_cours') AND echeance < now())::int retard,
      count(*) FILTER (WHERE statut = 'a_faire' AND assigne_a IS NULL)::int non_attribuees FROM taches_etab WHERE etablissement_id = $1`);
    const c = await q(`SELECT count(DISTINCT s.utilisateur_id)::int n FROM sessions s JOIN utilisateur_etablissements ue ON ue.utilisateur_id = s.utilisateur_id WHERE ue.etablissement_id = $1 AND s.expire_le > now()`);
    ajouter('personnel', T('Personnel et tâches', 'Staff and tasks'), 'mes-taches', [T(`${pl(c.n, 'personne a une session ouverte', 'personnes ont une session ouverte')}.`, `${pl(c.n, 'person has', 'people have')} an open session.`),
      T(`${pl(t.ouvertes, 'tâche ouverte', 'tâches ouvertes')}${t.retard ? `, dont ${t.retard} en retard` : ''}${t.non_attribuees ? `, ${t.non_attribuees} non attribuées` : ''}.`, `${pl(t.ouvertes, 'open task', 'open tasks')}${t.retard ? `, ${t.retard} late` : ''}${t.non_attribuees ? `, ${t.non_attribuees} unassigned` : ''}.`)], { ouvertes: t.ouvertes, retard: t.retard, non_attribuees: t.non_attribuees, sessions: c.n }, (t.retard || 0) > 0); }
  // Agenda et proches (hébergement)
  if (!hop) { const a = await q(`SELECT count(*) FILTER (WHERE statut IN ('acceptee', 'en_cours') AND souhaitee_le::date = now()::date)::int aujourdhui, count(*) FILTER (WHERE statut = 'demandee')::int a_traiter FROM demandes_visite WHERE etablissement_id = $1`);
    ajouter('agenda', T('Agenda des visites', 'Visit calendar'), 'agenda', [T(`${pl(a.aujourdhui, 'visite prévue', 'visites prévues')} aujourd’hui${a.a_traiter ? `, ${pl(a.a_traiter, 'demande de visite à traiter', 'demandes de visite à traiter')}` : ''}.`, `${pl(a.aujourdhui, 'visit', 'visits')} planned today${a.a_traiter ? `, ${a.a_traiter} visit requests to process` : ''}.`)], { aujourdhui: a.aujourdhui, a_traiter: a.a_traiter }, (a.a_traiter || 0) > 0); }
  // Pilotage : escalades et interventions
  { const i = ligne.interventions || {}; const sansAction = await q(`SELECT count(*)::int n, min(cree_le) AS depuis FROM suivis_alertes WHERE etablissement_id = $1 AND escalade_niveau > 0 AND statut = 'ouverte'`).catch(() => ({}));
    ajouter('pilotage', T('Pilotage et interventions', 'Steering and interventions'), hop ? 'vigilance' : 'c-alertes', [T(`${pl(i.escalade || 0, 'escalade ouverte', 'escalades ouvertes')}, ${i.vigilance || 0} en vigilance.`, `${pl(i.escalade || 0, 'open escalation', 'open escalations')}, ${i.vigilance || 0} under watch.`),
      sansAction.n ? T(`${pl(sansAction.n, 'escalade sans accusé', 'escalades sans accusé')} depuis ${duree(age(sansAction.depuis))} : désigner un responsable.`, `${pl(sansAction.n, 'escalation', 'escalations')} not acknowledged for ${duree(age(sansAction.depuis))}: assign someone.`) : ''], { escalades: i.escalade || 0, sans_accuse: sansAction.n || 0 }, (sansAction.n || 0) > 0); }
  // OG : prévisions et recommandation (Chrono)
  { const p = v.previsions?.horizons?.find((x) => x.heures === 24); const reco = (v.interventions || []).find((x) => x.recommandation);
    ajouter('og', T('Prévisions et recommandations d’OG', 'OG forecasts and recommendations'), 'chrono', [p ? (hop ? T(`Dans 24 heures, environ ${pl(p.lits_hopital_libres, 'lit libre estimé', 'lits libres estimés')}.`, `In 24 hours, about ${pl(p.lits_hopital_libres, 'free bed', 'free beds')} estimated.`) : T(`Dans 24 heures, environ ${pl(p.places_libres, 'place libre estimée', 'places libres estimées')}.`, `In 24 hours, about ${pl(p.places_libres, 'free place', 'free places')} estimated.`)) : '',
      reco ? T(`Recommandation : ${reco.recommandation}`, `Recommendation: ${reco.recommandation}`) : ''], { reco: reco ? 1 : 0 }, !!reco); }
  return S;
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
    // Sections de l'entretien : seulement ce dont l'équipe a besoin (chambres et tâches), jamais d'information sur les patients
    const sectionsEntretien = [
      { module: 'entretien', titre: T('Entretien', 'Housekeeping'), vue: 'nettoyage', texte: nett.a_preparer ? T(`${pl(nett.a_preparer, 'chambre est à préparer', 'chambres sont à préparer')}.`, `${pl(nett.a_preparer, 'room needs preparing', 'rooms need preparing')}.`) : T('Aucune chambre à préparer.', 'No room to prepare.'), faits: { a_preparer: nett.a_preparer }, action: nett.a_preparer > 0 },
      { module: 'personnel', titre: T('Mes tâches', 'My tasks'), vue: 'mes-taches', texte: phrases.slice(1).filter((x) => !/chambre|room/i.test(x)).join(' '), faits: { mes_taches: taches.ouvertes, retard: taches.retard }, action: taches.retard > 0 }];
    return { faits, sections: sectionsEntretien, texte: phrases.join(' '), perimetre: 'etablissement', regles: e.regles, calcule_le: new Date().toISOString() };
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
  // Sections module par module : toujours celles de l'établissement ; un périmètre élargi ajoute la section Réseau
  const vEtab = cible.niveau === 'etablissement' ? v : await cr.vue(pool, u, { niveau: 'etablissement', id: e.id });
  const secs = await sections(pool, u, e, vEtab, en);
  if (cible.niveau !== 'etablissement') secs.unshift({ module: 'reseau', titre: T('Réseau et territoire', 'Network and territory'), vue: 'chrono', texte: phrases.slice(1, -1).join(' '), faits: { lits: t.lits_hopital_libres, places: t.places_chsld_libres, nsa: n(t.nsa), escalades: t.escalade }, action: (v.interventions || []).some((x) => x.priorite === 'haute') });
  phrases.push(T('OG propose, une personne habilitée décide.', 'OG proposes; an authorised person decides.'));
  return { faits, sections: secs, regles: e.regles, texte: phrases.join(' '), perimetre: cible.niveau === 'etablissement' ? 'etablissement' : `${cible.niveau}:${cible.id ?? cible.code}`, calcule_le: v.maintenant };
}

function brancher(api, pool, route) {
  api.get('/og/voix/bulletin', route((req) => bulletin(pool, req.utilisateur, req.query)));
}
module.exports = { bulletin, brancher };
