'use strict';
/**
 * Arrimo Préhospitalier, phase 1 : préalertes entre les ambulances et les hôpitaux (module hospitalier « Liaison Secours »).
 * Règles (cahier de construction du 12 nov. 2026 et décisions de Moustafa) :
 * - L'ambulance informe, l'hôpital se prépare, les professionnels décident : aucune destination, aucun service, aucun lit n'est choisi ici.
 * - Aucune identité ni motif libre : numéro temporaire PA-000000, priorité déclarée et catégorie en liste fermée.
 * - Confirmation technique (l'écran de l'hôpital a reçu la préalerte) et confirmation humaine (prise en compte) sont distinctes.
 * - L'arrivée est confirmée par l'hôpital pour le bon véhicule ; l'arrivée d'un autre véhicule est enregistrée et ne ferme rien.
 * - Un changement de destination conserve l'ancienne préalerte (remplacée) et en crée une nouvelle.
 * - Isolation : une ambulance ne voit que les préalertes de son organisation, un hôpital celles qui lui sont destinées,
 *   un CCS celles de sa région (lecture seule). Chaque étape est horodatée, versionnée et inscrite dans un historique immuable.
 */
const { transaction, ErreurHttp } = require('./db');
const { peutAgirPour } = require('./auth');
const { journaliser } = require('./regles');
const TE = require('./types-etablissement');
const vehicules = require('./vehicules');

const accesVehicules = require('./acces-vehicules-secours');
const PRIORITES = ['immediate', 'urgente', 'non_urgente'];
const CATEGORIES = ['medicale', 'traumatologie', 'cardiaque', 'neurologique', 'respiratoire', 'pediatrique', 'obstetrique', 'sante_mentale', 'autre'];
const OUVERTES = ['envoyee', 'recue', 'consultee', 'prise_en_compte', 'preparation', 'preparation_terminee', 'arrivee'];
const ROLES_AMBULANCE = ['paramedic', 'superviseur_secours'];
const ROLES_CCS = ['repartiteur'];
const ROLES_SECOURS = [...ROLES_AMBULANCE, ...ROLES_CCS];
const ROLES_HOPITAL = ['coordonnateur', 'gestionnaire', 'admin_etab', 'equipe_soins'];
// Ordre d'avancement côté hôpital : un statut ne recule jamais
const RANG = { envoyee: 0, recue: 1, consultee: 2, prise_en_compte: 3, preparation: 4, preparation_terminee: 5, arrivee: 6, cloturee: 7 };

const entier = (v) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null; };
async function organisationsDe(db, u) {
  // Système externe (Arrimo Connect) : son organisation seulement
  if (u.connecteur) return [{ id: u.connecteur.organisation_id, type: u.connecteur.type, profils: u.connecteur.profils, config_id: u.connecteur.config_id }];
  return (await db.query(`SELECT o.id, o.type, o.profils, o.config_id FROM utilisateur_organisations uo JOIN organisations_secours o ON o.id = uo.organisation_id
    WHERE uo.utilisateur_id = $1 AND o.actif`, [u.id])).rows;
}
/** Entreprises ambulancières de la région d'un CCS (même profil de pays). */
async function organisationsAmbulanceRegion(db, u) {
  const cfg = (await organisationsDe(db, u)).filter((o) => (o.profils || []).includes('ccs')).map((o) => o.config_id);
  if (!cfg.length) throw new ErreurHttp(403, 'organisation_interdite');
  return (await db.query("SELECT id, type, profils, config_id FROM organisations_secours WHERE actif AND 'ambulance' = ANY(profils) AND config_id = ANY($1)", [cfg])).rows;
}
async function exigerAmbulance(db, u) {
  if (!ROLES_AMBULANCE.includes(u.role)) throw new ErreurHttp(403, 'role_insuffisant');
  const orgs = (await organisationsDe(db, u)).filter((o) => (o.profils || []).includes('ambulance'));
  if (!orgs.length) throw new ErreurHttp(403, 'organisation_interdite');
  return orgs;
}
/** Hôpital accessible avec le module Liaison Secours actif ; sinon le module n'existe pas pour cet utilisateur. */
async function exigerHopital(db, u, etabId) {
  if (!ROLES_HOPITAL.includes(u.role)) throw new ErreurHttp(403, 'role_insuffisant');
  const id = entier(etabId);
  if (!id || !peutAgirPour(u, id)) throw new ErreurHttp(403, 'etab_interdit');
  const e = (await db.query('SELECT id, nom, type_etablissement, modules, actif FROM etablissements WHERE id = $1', [id])).rows[0];
  if (!e || !e.actif) throw new ErreurHttp(404, 'etab_introuvable');
  if (!TE.moduleActif(e, 'liaison_secours')) throw new ErreurHttp(403, 'module_desactive', { module: 'liaison_secours' });
  return e;
}
const evenement = (c, pa, type, u, detail = {}) => c.query('INSERT INTO prealerte_evenements (prealerte_id, type, detail, utilisateur_id) VALUES ($1, $2, $3, $4)',
  [pa.id, type, JSON.stringify(u?.connecteur ? { ...detail, systeme: u.connecteur.nom } : detail), u ? u.id || null : null]);
async function notifier(c, etabId, code, pa, extra = {}) {
  const org = (await c.query('SELECT nom FROM organisations_secours WHERE id = $1', [pa.organisation_id])).rows[0]?.nom;
  const unite = (await c.query('SELECT numero FROM unites_secours WHERE id = $1', [pa.unite_id])).rows[0]?.numero;
  await require('./services').notifier(c, etabId, null, code, { numero: pa.numero, org, unite, ...extra });
}
function lireHeure(b) {
  if (b.delai_min != null && b.delai_min !== '') {
    const m = Number(b.delai_min);
    if (!Number.isInteger(m) || m < 0 || m > 720) throw new ErreurHttp(400, 'prealerte_invalide');
    return new Date(Date.now() + m * 60000);
  }
  if (b.heure_prevue) { const d = new Date(b.heure_prevue); if (Number.isNaN(d.getTime())) throw new ErreurHttp(400, 'prealerte_invalide'); return d; }
  return null;
}
/**
 * Destination d'une préalerte. Liaison Secours active : tous les envois. Chrono seul (architecture modulaire, 26 nov. 2026) :
 * seuls les logiciels externes autorisés (connecteur) alimentent Chrono ; aucune saisie dans Arrimo n'est exigée de l'équipage.
 */
async function exigerDestination(c, id, u = {}) {
  const e = (await c.query(`SELECT id, nom, type_etablissement, modules, actif FROM etablissements WHERE id = $1`, [entier(id)])).rows[0];
  if (!e || !e.actif || (e.type_etablissement || 'hopital') !== 'hopital') throw new ErreurHttp(404, 'hopital_introuvable');
  if (!TE.moduleActif(e, 'liaison_secours') && !(u.connecteur && TE.moduleActif(e, 'chrono'))) throw new ErreurHttp(409, 'liaison_secours_inactive');
  return e;
}
/**
 * Proposition de service par OG (cahier, section 2.2) : uniquement d'après les règles de l'établissement
 * (services actifs dont attributs.categories_secours contient la catégorie ; sinon le service marqué secours_defaut).
 * Une proposition n'affecte jamais le patient : l'équipe hospitalière la confirme, la modifie ou la refuse.
 */
async function proposerService(c, pa) {
  const services = (await c.query(`SELECT id, nom, attributs FROM services WHERE etablissement_id = $1 AND actif ORDER BY nom`, [pa.destination_id])).rows;
  const cats = (s) => (Array.isArray(s.attributs?.categories_secours) ? s.attributs.categories_secours : []);
  const correspondants = services.filter((s) => cats(s).includes(pa.categorie));
  const defaut = services.find((s) => s.attributs?.secours_defaut === true);
  const choisi = correspondants[0] || defaut || null;
  const justification = choisi ? { regle: correspondants.length ? 'correspondance_etablissement' : 'service_par_defaut', categorie: pa.categorie,
    autres: correspondants.slice(1).map((s) => s.nom) } : { regle: 'aucune_correspondance', categorie: pa.categorie };
  const n = (await c.query(`UPDATE prealertes SET service_propose_id = $2, service_justification = $3, service_statut = $4 WHERE id = $1 RETURNING *`,
    [pa.id, choisi ? choisi.id : null, JSON.stringify(justification), choisi ? 'a_confirmer' : 'sans_proposition'])).rows[0];
  await evenement(c, n, 'service_propose', null, { og: true, service: choisi ? choisi.nom : null, ...justification });
  return n;
}
/** Webhooks des clients concernés (hôpital destinataire, organisation émettrice) : numéro, statut, priorité, catégorie ; jamais d'identité. */
const emettre = (c, p, evenement) => require('./webhooks').emettre(c, { etablissements: [p.destination_id], organisations: [p.organisation_id], evenement,
  charge: { numero: p.numero, statut: p.statut, priorite: p.priorite, categorie: p.categorie, heure_prevue: p.heure_prevue } });
async function numero(c) { return `PA-${String((await c.query("SELECT nextval('prealerte_seq') AS n")).rows[0].n).padStart(6, '0')}`; }

/** Préalerte transmise par une équipe ambulancière. `cle` : identifiant d'envoi du poste (renvoi après coupure = même préalerte). */
async function creer(pool, u, b) {
  // CCS (parcours final, 13 nov. 2026) : demande de réservation pour une unité d'une entreprise de sa région ; ambulance : son organisation
  const orgs = ROLES_CCS.includes(u.role) ? await organisationsAmbulanceRegion(pool, u) : await exigerAmbulance(pool, u);
  const priorite = String(b.priorite || ''); const categorie = String(b.categorie || '');
  if (!PRIORITES.includes(priorite) || !CATEGORIES.includes(categorie)) throw new ErreurHttp(400, 'prealerte_invalide');
  const cle = b.cle == null || b.cle === '' ? null : String(b.cle);
  if (cle && !/^[A-Za-z0-9_-]{8,64}$/.test(cle)) throw new ErreurHttp(400, 'cle_idempotence_invalide');
  const heure = lireHeure(b);
  return transaction(pool, async (c) => {
    const unite = (await c.query('SELECT * FROM unites_secours WHERE id = $1 AND actif FOR UPDATE', [entier(b.unite_id)])).rows[0];
    if (unite && !(await accesVehicules.autorise(c, u, unite.organisation_id, unite.id))) throw new ErreurHttp(404, 'unite_introuvable');
    if (!unite || !orgs.some((o) => o.id === unite.organisation_id)) throw new ErreurHttp(404, 'unite_introuvable');
    if (cle) {
      const deja = (await c.query('SELECT * FROM prealertes WHERE organisation_id = $1 AND cle_idempotence = $2', [unite.organisation_id, cle])).rows[0];
      if (deja) return { ...deja, rejoue: true };
    }
    const dest = await exigerDestination(c, b.destination_id, u);
    // Prolongement d'une demande de transport : même entreprise, résident pris en charge, même hôpital de destination
    let transport = null;
    if (b.demande_transport_id != null) {
      transport = (await c.query('SELECT * FROM demandes_transport WHERE id = $1', [entier(b.demande_transport_id)])).rows[0];
      // La destination reste décidée par l'équipage et les protocoles (13 nov. 2026) : un autre hôpital que celui de la coordination
      // est accepté et inscrit à l'historique du transport ; l'établissement d'origine le voit dans son suivi.
      if (!transport || transport.organisation_id !== unite.organisation_id || transport.unite_id !== unite.id || transport.statut !== 'pris_en_charge') throw new ErreurHttp(409, 'transport_statut_incompatible');
    }
    const ouverte = (await c.query(`SELECT numero FROM prealertes WHERE unite_id = $1 AND statut = ANY($2)`, [unite.id, OUVERTES])).rows[0];
    if (ouverte) throw new ErreurHttp(409, 'prealerte_deja_ouverte', { numero: ouverte.numero });
    // Cahier de stabilisation (29 nov. 2026) : un véhicule déjà engagé sur un transport (en cours, accepté ou affecté par le CCS
    // pour maintenant) ne peut pas ouvrir une autre mission ; le transport prolongé par cette préalerte est exclu.
    const engage = (await c.query(`SELECT numero FROM demandes_transport WHERE unite_id = $1 AND id <> $2
      AND (statut IN ('en_route', 'pris_en_charge') OR ((statut = 'acceptee' OR (statut = 'demandee' AND affectee_ccs_le IS NOT NULL))
        AND COALESCE(plage_confirmee_debut, plage_debut, heure_souhaitee, now()) < now() + interval '180 minutes')) LIMIT 1`,
    [unite.id, transport ? transport.id : 0])).rows[0];
    if (engage) throw new ErreurHttp(409, 'vehicule_deja_engage', { unite: unite.numero, mission: engage.numero });
    const equipage = ROLES_CCS.includes(u.role) ? [] : await lireEquipage(c, b.equipage, unite.organisation_id, u);
    const mission = b.mission_externe == null || b.mission_externe === '' ? null : String(b.mission_externe).slice(0, 64);
    const pa = (await c.query(`INSERT INTO prealertes (numero, organisation_id, unite_id, destination_id, priorite, categorie, equipage, heure_prevue, cle_idempotence, cree_par, mission_externe, connecteur_id, demande_transport_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *`,
    [await numero(c), unite.organisation_id, unite.id, dest.id, priorite, categorie, equipage, heure, cle, u.id || null, mission, u.connecteur ? u.connecteur.id : null, transport ? transport.id : null])).rows[0];
    await evenement(c, pa, 'envoyee', u, { destination: dest.id, priorite, categorie, heure_prevue: heure });
    if (transport) {
      await c.query('INSERT INTO demande_transport_evenements (demande_id, type, detail, utilisateur_id) VALUES ($1, $2, $3, $4)',
        [transport.id, 'prealerte', JSON.stringify({ prealerte: pa.numero, destination: dest.nom, autre_destination: transport.destination_id !== dest.id }), u.id || null]);
    }
    await vehicules.fixer(c, unite.id, 'transport_hopital', { destinationId: dest.id, source: 'prealerte', utilisateurId: u.id || null });
    // Mission proposée par le CCS et acceptée : la préalerte la prolonge (transport vers l'hôpital), la mission est terminée
    for (const mi of (await c.query(`UPDATE missions_ccs SET statut = 'terminee', version = version + 1, modifie_le = now() WHERE unite_id = $1 AND statut IN ('acceptee', 'sur_place') RETURNING id`, [unite.id])).rows) {
      await c.query('INSERT INTO mission_ccs_evenements (mission_id, statut, utilisateur_id, detail) VALUES ($1, $2, $3, $4)', [mi.id, 'terminee', u.id || null, 'prealerte']);
    }
    const pr = await proposerService(c, pa);
    await require('./reservations').ouvrir(c, pa, u, b.profil);
    await journaliser(c, { etablissementId: dest.id, utilisateurId: u.id || null, action: 'Préalerte reçue', detail: `${pa.numero} · ${priorite}` });
    await notifier(c, dest.id, priorite === 'immediate' ? 'secours_prealerte_prioritaire' : 'secours_prealerte', pa, { priorite });
    await emettre(c, pr, 'prealerte.envoyee');
    return sansCorrespondance(pr);
  });
}
async function lireEquipage(c, liste, orgId, u) {
  if (u.connecteur && !Array.isArray(liste)) return [];
  const ids = [...new Set((Array.isArray(liste) ? liste : [u.id]).map(entier))];
  if (ids.includes(null) || ids.length > 6) throw new ErreurHttp(400, 'prealerte_invalide');
  const ok = (await c.query(`SELECT count(*)::int AS n FROM utilisateur_organisations uo JOIN utilisateurs us ON us.id = uo.utilisateur_id
    WHERE uo.organisation_id = $1 AND us.actif AND us.role = ANY($2) AND us.id = ANY($3)`, [orgId, ROLES_AMBULANCE, ids])).rows[0].n;
  if (ok !== ids.length) throw new ErreurHttp(400, 'prealerte_invalide');
  return ids;
}

const CHAMPS = (k) => `p.*, o.nom AS organisation, un.numero AS unite, un.plaque, e.nom AS destination,
  (SELECT json_build_object('numero', dt.numero, 'resident_ref', dt.resident_ref, 'origine', eo.nom) FROM demandes_transport dt JOIN etablissements eo ON eo.id = dt.origine_id WHERE dt.id = p.demande_transport_id) AS transport,
  (SELECT nom FROM services WHERE id = p.service_propose_id) AS service_propose, (SELECT nom FROM services WHERE id = p.service_confirme_id) AS service_confirme,
  (SELECT COALESCE(json_agg(us.nom ORDER BY us.nom), '[]') FROM utilisateurs us WHERE us.id = ANY(p.equipage)) AS equipage_noms,
  (SELECT json_build_object('latitude', pu.latitude, 'longitude', pu.longitude, 'precision_m', pu.precision_m, 'le', pu.enregistree_le)
     FROM positions_unites pu WHERE pu.unite_id = p.unite_id AND p.statut = ANY($${k}) ORDER BY pu.enregistree_le DESC LIMIT 1) AS position,
  (SELECT json_build_object('minutes', ea.minutes, 'distance_km', ea.distance_km::float, 'source', ea.source, 'le', ea.calcule_le) FROM eta_prealertes ea WHERE ea.prealerte_id = p.id) AS eta`;
const FROM = 'FROM prealertes p JOIN organisations_secours o ON o.id = p.organisation_id JOIN unites_secours un ON un.id = p.unite_id JOIN etablissements e ON e.id = p.destination_id';
/** Préalertes visibles : ouvertes et celles des dernières 24 h. Pour l'hôpital, la première lecture vaut confirmation technique. */
async function liste(pool, u, q = {}) {
  let filtre; let args;
  if (ROLES_HOPITAL.includes(u.role)) {
    const e = await exigerHopital(pool, u, q.etablissement_id);
    filtre = 'p.destination_id = $1'; args = [e.id];
    await transaction(pool, async (c) => {
      const nouvelles = (await c.query(`UPDATE prealertes SET recue_le = now(), statut = CASE WHEN statut = 'envoyee' THEN 'recue' ELSE statut END,
        version = version + 1, modifie_le = now() WHERE destination_id = $1 AND recue_le IS NULL AND statut = ANY($2) RETURNING *`, [e.id, OUVERTES])).rows;
      for (const pa of nouvelles) await evenement(c, pa, 'recue', null, { etablissement: e.id });
    });
  } else if (ROLES_AMBULANCE.includes(u.role) && !(u.connecteur && u.connecteur.profils.includes('ccs'))) {
    const orgs = await exigerAmbulance(pool, u);
    filtre = 'p.organisation_id = ANY($1)'; args = [orgs.map((o) => o.id)];
  } else if (ROLES_CCS.includes(u.role) || u.connecteur?.profils.includes('ccs')) {
    // Profil CCS (répartition) : vue régionale en lecture ; un système à deux profils (Urgences-santé) agit en plus pour ses unités
    const orgs = (await organisationsDe(pool, u)).filter((o) => (o.profils || []).includes('ccs'));
    if (!orgs.length) throw new ErreurHttp(403, 'organisation_interdite');
    filtre = 'o.config_id = ANY($1)'; args = [orgs.map((o) => o.config_id)];
  } else throw new ErreurHttp(403, 'role_insuffisant');
  const params = [...args, OUVERTES];
  const droits = accesVehicules.concerne(u) ? ` AND ${accesVehicules.condition('o', 'p.unite_id', params.push(u.id))}` : '';
  const rows = (await pool.query(`SELECT ${CHAMPS(2)} ${FROM} WHERE ${filtre}${droits} AND (p.statut = ANY($2) OR p.modifie_le > now() - interval '24 hours')
    ORDER BY (p.statut = ANY($2)) DESC, CASE p.priorite WHEN 'immediate' THEN 0 WHEN 'urgente' THEN 1 ELSE 2 END, p.heure_prevue NULLS LAST, p.id`,
  params)).rows;
  const urg = ROLES_HOPITAL.includes(u.role) ? await urgenceAvecDeclaration(pool, args[0]) : null;
  const cs = require('./correspondance-simulee');
  const out = [];
  const rv = await require('./reservations').vue(pool, rows.map((p) => p.id), { hopital: ROLES_HOPITAL.includes(u.role) });
  const marges = ROLES_HOPITAL.includes(u.role)
    ? await require('./marge-preparation').pourPrealertes(pool, args[0], rows.filter((p) => OUVERTES.includes(p.statut) && p.statut !== 'arrivee')) : new Map();
  for (const p of rows) {
    out.push(ROLES_HOPITAL.includes(u.role) ? { ...sansCorrespondance(p), ...rv.get(p.id), actions: actions(p, u), etat_preparation: etatPreparation(p), synthese: synthese(p, urg), correspondance: await cs.pourHopital(pool, p), marge_preparation: marges.get(p.id) || null }
      : { ...sansCorrespondance(p), ...rv.get(p.id), actions: actions(p, u), etat_preparation: etatPreparation(p) });
  }
  return { prealertes: out, priorites: PRIORITES, categories: CATEGORIES };
}
/** Fiche détaillée avec l'historique ; ouverte par une personne de l'hôpital, elle passe à « consultée ». */
async function fiche(pool, u, id, q = {}) {
  const pa0 = (await pool.query('SELECT * FROM prealertes WHERE id = $1', [entier(id)])).rows[0];
  if (!pa0) throw new ErreurHttp(404, 'prealerte_introuvable');
  await exigerVisibilite(pool, u, pa0, q.etablissement_id);
  if (ROLES_HOPITAL.includes(u.role) && !pa0.consultee_le && OUVERTES.includes(pa0.statut)) {
    await transaction(pool, async (c) => {
      const pa = (await c.query(`UPDATE prealertes SET consultee_le = now(), recue_le = COALESCE(recue_le, now()),
        statut = CASE WHEN statut IN ('envoyee', 'recue') THEN 'consultee' ELSE statut END, version = version + 1, modifie_le = now()
        WHERE id = $1 AND consultee_le IS NULL RETURNING *`, [pa0.id])).rows[0];
      if (pa) await evenement(c, pa, 'consultee', u);
    });
  }
  const p = (await pool.query(`SELECT ${CHAMPS(2)} ${FROM} WHERE p.id = $1`, [pa0.id, OUVERTES])).rows[0];
  const evenements = (await pool.query(`SELECT ev.type, ev.detail, ev.cree_le, us.nom AS par FROM prealerte_evenements ev LEFT JOIN utilisateurs us ON us.id = ev.utilisateur_id
    WHERE ev.prealerte_id = $1 ORDER BY ev.id`, [pa0.id])).rows;
  const urg = ROLES_HOPITAL.includes(u.role) ? await urgenceAvecDeclaration(pool, p.destination_id) : null;
  const hop = ROLES_HOPITAL.includes(u.role);
  // Fiche ambulance côté hôpital (cahier 12) : marge de préparation et passages Chrono récents de l'unité
  const mp = hop ? require('./marge-preparation') : null;
  const anticipation = hop ? { marge_preparation: (await mp.pourPrealertes(pool, p.destination_id, [p])).get(p.id), historique_chrono: await mp.historiqueChrono(pool, p.destination_id, p.unite_id) } : {};
  return { ...sansCorrespondance(p), ...anticipation, ...(await require('./reservations').vue(pool, [p.id], { hopital: hop })).get(p.id), actions: actions(p, u), etat_preparation: etatPreparation(p),
    ...(hop ? { synthese: synthese(p, urg), correspondance: await require('./correspondance-simulee').pourHopital(pool, p) } : {}), evenements };
}
async function exigerVisibilite(db, u, pa, etabId) {
  if (ROLES_HOPITAL.includes(u.role)) {
    const e = await exigerHopital(db, u, etabId);
    if (pa.destination_id !== e.id) throw new ErreurHttp(404, 'prealerte_introuvable');
    return 'hopital';
  }
  if (ROLES_AMBULANCE.includes(u.role)) {
    if ((await exigerAmbulance(db, u)).some((o) => o.id === pa.organisation_id)
      && await accesVehicules.autorise(db, u, pa.organisation_id, pa.unite_id)) return 'ambulance';
    if (!u.connecteur?.profils.includes('ccs')) throw new ErreurHttp(404, 'prealerte_introuvable');
  }
  if (ROLES_CCS.includes(u.role) || u.connecteur?.profils.includes('ccs')) {
    const cfg = (await db.query('SELECT config_id FROM organisations_secours WHERE id = $1', [pa.organisation_id])).rows[0].config_id;
    if (!(await organisationsDe(db, u)).some((o) => (o.profils || []).includes('ccs') && o.config_id === cfg)) throw new ErreurHttp(404, 'prealerte_introuvable');
    return 'ccs';
  }
  throw new ErreurHttp(403, 'role_insuffisant');
}
/** Les colonnes de correspondance (scénario D, démo) ne sortent jamais telles quelles : l'hôpital reçoit une vue dédiée, les autres rien. */
function sansCorrespondance(p) {
  const { correspondance_statut, correspondance_patient_id, correspondance_candidats, correspondance_le, correspondance_par, ...reste } = p;
  return reste;
}
/** État de préparation affiché à l'hôpital (cahier, section 8.3), déduit des étapes confirmées. */
function etatPreparation(p) {
  if (['annulee', 'remplacee'].includes(p.statut)) return 'annulee_modifiee';
  if (p.statut === 'cloturee') return 'patient_remis';
  if (p.statut === 'arrivee') return 'patient_arrive';
  if (p.preparation_terminee_le) return 'preparation_terminee';
  if (p.preparation_le) return 'preparation_en_cours';
  if (!p.consultee_le) return 'non_consultee';
  if (!p.prise_en_compte_le) return 'a_prendre_en_compte';
  if (['a_confirmer', 'sans_proposition'].includes(p.service_statut)) return 'service_a_confirmer';
  return 'preparation_a_effectuer';
}
/**
 * Synthèse opérationnelle d'OG pour l'hôpital (cahier, sections 2.1 et 7.3) : codes stables traduits par l'interface.
 * Informations manquantes, position ancienne, heure dépassée, capacité de l'urgence ; jamais de diagnostic.
 */
function synthese(p, urgence) {
  const points = [];
  if (!OUVERTES.includes(p.statut)) return points;
  if (!p.heure_prevue) points.push({ code: 'heure_manquante' });
  else if (new Date(p.heure_prevue).getTime() < Date.now() && p.statut !== 'arrivee') points.push({ code: 'heure_depassee' });
  if (!p.position) points.push({ code: 'position_absente' });
  else if (Date.now() - new Date(p.position.le).getTime() > 10 * 60000) points.push({ code: 'position_ancienne', minutes: Math.round((Date.now() - new Date(p.position.le).getTime()) / 60000) });
  if (p.service_statut === 'sans_proposition') points.push({ code: 'service_sans_regle' });
  if (urgence && urgence.niveau) points.push({ code: 'capacite_urgence', niveau: urgence.niveau, civieres_libres: urgence.civieres_libres });
  if (urgence && urgence.declaration?.perime) points.push({ code: 'declaration_perimee', minutes: urgence.declaration.age_min });
  if (p.priorite === 'immediate' && !p.prise_en_compte_le) points.push({ code: 'immediate_non_prise_en_compte' });
  return points;
}
async function urgenceDe(db, etabId) {
  const cv = require('./civieres');
  const st = (await cv.statsUrgence(db, [etabId])).get(etabId);
  if (!st) return null;
  const cfg = (await db.query('SELECT c.* FROM config_pays c JOIN etablissements e ON e.config_id = c.id WHERE e.id = $1', [etabId])).rows[0];
  return { niveau: cv.niveauCivieres(st, cfg), civieres_libres: st.libres };
}
async function urgenceAvecDeclaration(db, etabId) {
  const [u, d] = await Promise.all([urgenceDe(db, etabId), declarationDe(db, etabId)]);
  return u || d ? { ...(u || {}), declaration: d } : null;
}
async function declarationDe(db, etabId) {
  const r = (await db.query('SELECT e.urgence_statut_declare, e.urgence_statut_le, e.reouverture_prevue_le, c.disponibilite_fraicheur_min FROM etablissements e JOIN config_pays c ON c.id = e.config_id WHERE e.id = $1', [etabId])).rows[0];
  return r ? declaration(r) : null;
}
/** Actions proposées selon le rôle et l'étape (le serveur revérifie chacune). Le CCS ne fait que consulter. */
function actions(p, u) {
  if (!OUVERTES.includes(p.statut)) return [];
  if (ROLES_AMBULANCE.includes(u.role)) {
    if (u.connecteur && p.organisation_id !== u.connecteur.organisation_id) return [];
    if (p.statut === 'arrivee') return [];
    return ['mettre_a_jour', 'changer_destination', 'annuler', ...(p.arrivee_signalee_le ? [] : ['signaler_arrivee'])];
  }
  if (!ROLES_HOPITAL.includes(u.role)) return [];
  const a = [];
  if (!p.prise_en_compte_le) a.push('prendre_en_compte');
  if (RANG[p.statut] < RANG.preparation) a.push('preparation');
  if (RANG[p.statut] < RANG.preparation_terminee) a.push('preparation_terminee');
  if (p.service_statut === 'a_confirmer') a.push('confirmer_service');
  if (p.statut !== 'arrivee') a.push('modifier_service');
  if (p.service_statut === 'a_confirmer') a.push('refuser_service');
  if (p.statut !== 'arrivee') a.push('confirmer_vehicule');
  if (p.statut === 'arrivee') a.push('confirmer_remise');
  a.push('signaler_probleme');
  return a;
}

const PROBLEMES = ['information_manquante', 'capacite_limitee', 'autre'];
// Libellés du journal de l'hôpital (traduits par l'interface : journal_actions)
const ACTIONS_JOURNAL = { mettre_a_jour: 'Préalerte mise à jour', signaler_arrivee: 'Arrivée d’ambulance signalée', annuler: 'Préalerte annulée',
  prendre_en_compte: 'Préalerte prise en compte', preparation: 'Préparation commencée', preparation_terminee: 'Préparation terminée',
  confirmer_service: 'Service confirmé', modifier_service: 'Service modifié', refuser_service: 'Proposition de service refusée',
  confirmer_vehicule: 'Véhicule confirmé', confirmer_remise: 'Remise confirmée' };
/** Une action sur une préalerte : même verrou, même version, même historique pour tous les rôles. */
async function agir(pool, u, id, b) {
  const pa0 = (await pool.query('SELECT * FROM prealertes WHERE id = $1', [entier(id)])).rows[0];
  if (!pa0) throw new ErreurHttp(404, 'prealerte_introuvable');
  const cote = await exigerVisibilite(pool, u, pa0, b.etablissement_id);
  const a = String(b.action || '');
  if (cote === 'ccs') throw new ErreurHttp(403, 'role_insuffisant');
  return transaction(pool, async (c) => {
    const pa = (await c.query('SELECT * FROM prealertes WHERE id = $1 FOR UPDATE', [pa0.id])).rows[0];
    if (!OUVERTES.includes(pa.statut)) throw new ErreurHttp(409, 'prealerte_close');
    if (b.version != null && Number(b.version) !== pa.version) throw new ErreurHttp(409, 'version_perimee');
    const maj = async (sql, vals = []) => (await c.query(`UPDATE prealertes SET ${sql}, version = version + 1, modifie_le = now() WHERE id = $1 RETURNING *`, [pa.id, ...vals])).rows[0];
    const avancer = (statut) => (RANG[statut] > RANG[pa.statut] ? statut : pa.statut);
    let n; let detail = {};
    if (cote === 'ambulance') {
      if (pa.statut === 'arrivee') throw new ErreurHttp(409, 'prealerte_statut_incompatible');
      if (a === 'mettre_a_jour') {
        const heure = lireHeure(b); const priorite = b.priorite == null || b.priorite === '' ? null : String(b.priorite);
        if (priorite && !PRIORITES.includes(priorite)) throw new ErreurHttp(400, 'prealerte_invalide');
        if (!heure && !priorite) throw new ErreurHttp(400, 'prealerte_invalide');
        n = await maj('heure_prevue = COALESCE($2, heure_prevue), priorite = COALESCE($3, priorite)', [heure, priorite]);
        detail = { heure_prevue: heure, priorite };
        await notifier(c, pa.destination_id, 'secours_mise_a_jour', n, { priorite: n.priorite });
      } else if (a === 'signaler_arrivee') {
        if (pa.arrivee_signalee_le) throw new ErreurHttp(409, 'prealerte_statut_incompatible');
        n = await maj('arrivee_signalee_le = now()');
        await notifier(c, pa.destination_id, 'secours_arrivee', n);
        await require('./chrono').arriveeSignalee(c, pa, u);   // Chrono : H11 (heure de la position si elle a précédé)
      } else if (a === 'annuler') {
        n = await maj("statut = 'annulee'");
        await require('./reservations').liberer(c, pa.id, u.id || null, 'annulee');
        await notifier(c, pa.destination_id, 'secours_annulee', n);
      } else if (a === 'changer_destination') {
        return changerDestination(c, u, pa, b);
      } else throw new ErreurHttp(400, 'action_inconnue');
    } else {
      if (a === 'prendre_en_compte') {
        if (pa.prise_en_compte_le) throw new ErreurHttp(409, 'prealerte_statut_incompatible');
        n = await maj(`prise_en_compte_le = now(), prise_en_compte_par = $2, consultee_le = COALESCE(consultee_le, now()), recue_le = COALESCE(recue_le, now()), statut = $3`,
          [u.id, avancer('prise_en_compte')]);
      } else if (a === 'preparation' || a === 'preparation_terminee') {
        if (RANG[pa.statut] >= RANG[a]) throw new ErreurHttp(409, 'prealerte_statut_incompatible');
        n = await maj(`${a === 'preparation' ? 'preparation_le' : 'preparation_terminee_le'} = now(), prise_en_compte_le = COALESCE(prise_en_compte_le, now()),
          prise_en_compte_par = COALESCE(prise_en_compte_par, $2), statut = $3`, [u.id, a]);
      } else if (a === 'confirmer_service') {
        if (pa.service_statut !== 'a_confirmer') throw new ErreurHttp(409, 'prealerte_statut_incompatible');
        n = await maj(`service_statut = 'confirme', service_confirme_id = service_propose_id, service_confirme_par = $2, service_confirme_le = now()`, [u.id]);
      } else if (a === 'modifier_service') {
        if (pa.statut === 'arrivee') throw new ErreurHttp(409, 'prealerte_statut_incompatible');
        const sv = (await c.query('SELECT id, nom FROM services WHERE id = $1 AND etablissement_id = $2 AND actif', [entier(b.service_id), pa.destination_id])).rows[0];
        if (!sv) throw new ErreurHttp(404, 'service_introuvable');
        n = await maj(`service_statut = 'modifie', service_confirme_id = $2, service_confirme_par = $3, service_confirme_le = now()`, [sv.id, u.id]);
        detail = { service: sv.nom };
      } else if (a === 'refuser_service') {
        if (pa.service_statut !== 'a_confirmer') throw new ErreurHttp(409, 'prealerte_statut_incompatible');
        n = await maj(`service_statut = 'refuse', service_confirme_id = NULL, service_confirme_par = $2, service_confirme_le = now()`, [u.id]);
      } else if (a === 'confirmer_vehicule') {
        // L'hôpital indique l'unité réellement arrivée : seule la bonne unité confirme l'arrivée ; une autre est enregistrée sans rien fermer.
        if (pa.statut === 'arrivee') throw new ErreurHttp(409, 'prealerte_statut_incompatible');
        const vue = String(b.unite_numero || '').trim();
        if (!vue) throw new ErreurHttp(400, 'prealerte_invalide');
        const attendue = (await c.query('SELECT numero FROM unites_secours WHERE id = $1', [pa.unite_id])).rows[0].numero;
        if (vue.toUpperCase() !== attendue.toUpperCase()) {
          await evenement(c, pa, 'vehicule_different', u, { unite_attendue: attendue, unite_vue: vue.slice(0, 40) });
          return { ...pa, correspond: false, unite_attendue: attendue };
        }
        n = await maj("arrivee_confirmee_le = now(), statut = 'arrivee'");
        detail = { unite: attendue };
        await vehicules.fixer(c, pa.unite_id, 'a_l_hopital', { destinationId: pa.destination_id, source: 'arrivee_confirmee', utilisateurId: u.id || null });
        await require('./chrono').arriveeSignalee(c, pa, u);
      } else if (a === 'confirmer_remise') {
        if (pa.statut !== 'arrivee') throw new ErreurHttp(409, 'prealerte_statut_incompatible');
        n = await maj("remise_le = now(), cloturee_le = now(), statut = 'cloturee'");
        await require('./reservations').liberer(c, pa.id, u.id || null, 'remise_sans_installation');
        await require('./chrono').remise(c, pa, u);            // Chrono : H14 civière libérée
        // Patient reçu par l'urgence : l'ambulance redevient disponible d'elle-même (décision de Moustafa, 16 nov. 2026)
        await vehicules.fixer(c, pa.unite_id, 'disponible', { source: 'remise', utilisateurId: u.id || null });
      } else if (a === 'signaler_probleme') {
        const motif = String(b.probleme || '');
        if (!PROBLEMES.includes(motif)) throw new ErreurHttp(400, 'prealerte_invalide');
        await evenement(c, pa, 'probleme', u, { probleme: motif });
        return { ...pa, probleme: motif };
      } else throw new ErreurHttp(400, 'action_inconnue');
    }
    await evenement(c, n, a, u, detail);
    await emettre(c, n, `prealerte.${a}`);
    await journaliser(c, { etablissementId: n.destination_id, utilisateurId: u.id || null, action: ACTIONS_JOURNAL[a] || 'Préalerte mise à jour', detail: n.numero });
    return { ...n, correspond: a === 'confirmer_vehicule' ? true : undefined };
  }).finally(() => require('./flux').signaler());
}
/** Changement de destination décidé par les professionnels : l'ancienne est conservée (remplacée), la nouvelle est transmise. */
async function changerDestination(c, u, pa, b) {
  const dest = await exigerDestination(c, b.destination_id, u);
  if (dest.id === pa.destination_id) throw new ErreurHttp(409, 'prealerte_statut_incompatible');
  const ancienne = (await c.query(`UPDATE prealertes SET statut = 'remplacee', version = version + 1, modifie_le = now() WHERE id = $1 RETURNING *`, [pa.id])).rows[0];
  const heure = lireHeure(b) || pa.heure_prevue;
  const nv = (await c.query(`INSERT INTO prealertes (numero, organisation_id, unite_id, destination_id, priorite, categorie, equipage, heure_prevue, remplace_id, cree_par, demande_transport_id)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
  [await numero(c), pa.organisation_id, pa.unite_id, dest.id, pa.priorite, pa.categorie, pa.equipage, heure, pa.id, u.id || null, pa.demande_transport_id || null])).rows[0];
  await evenement(c, ancienne, 'destination_modifiee', u, { nouvelle: nv.numero, destination: dest.id });
  await evenement(c, nv, 'envoyee', u, { remplace: pa.numero, destination: dest.id, priorite: nv.priorite, categorie: nv.categorie, heure_prevue: heure });
  await proposerService(c, nv);
  await require('./reservations').liberer(c, pa.id, u.id || null, 'destination_modifiee');
  await require('./reservations').ouvrir(c, nv, u, null);
  await vehicules.fixer(c, pa.unite_id, 'transport_hopital', { destinationId: dest.id, source: 'prealerte', utilisateurId: u.id || null });
  await journaliser(c, { etablissementId: pa.destination_id, utilisateurId: u.id || null, action: 'Destination de préalerte modifiée', detail: `${pa.numero} → ${nv.numero}` });
  await journaliser(c, { etablissementId: dest.id, utilisateurId: u.id || null, action: 'Préalerte reçue', detail: `${nv.numero} · ${nv.priorite}` });
  await notifier(c, pa.destination_id, 'secours_destination_modifiee', ancienne);
  await emettre(c, ancienne, 'prealerte.remplacee'); await emettre(c, nv, 'prealerte.envoyee');
  await notifier(c, dest.id, nv.priorite === 'immediate' ? 'secours_prealerte_prioritaire' : 'secours_prealerte', nv, { priorite: nv.priorite });
  return { ...nv, remplace: ancienne.numero };
}

/**
 * Hôpitaux qui reçoivent les préalertes (Liaison Secours actif) dans la région de l'organisation, avec l'état déclaré de l'urgence.
 * Distance à vol d'oiseau depuis la position fournie (facultative) : une aide à la lecture, jamais un choix de destination.
 */
async function destinations(pool, u, q = {}) {
  const orgs = ROLES_SECOURS.includes(u.role) ? await organisationsDe(pool, u) : [];
  if (!orgs.length) throw new ErreurHttp(403, 'organisation_interdite');
  const cfgs = [...new Set(orgs.map((o) => o.config_id))];
  const hop = (await pool.query(`SELECT e.id, e.nom, e.ville, e.latitude, e.longitude, e.modules, e.type_etablissement, e.config_id, e.module_actif,
      e.urgence_statut_declare, e.urgence_statut_le, c.disponibilite_fraicheur_min,
      c.seuil_civieres_jaune, c.seuil_civieres_orange, c.seuil_civieres_rouge
    FROM etablissements e JOIN config_pays c ON c.id = e.config_id WHERE e.actif AND e.config_id = ANY($1) ORDER BY e.nom`, [cfgs])).rows
    .filter((e) => (e.type_etablissement || 'hopital') === 'hopital' && TE.moduleActif(e, 'liaison_secours'));
  const cv = require('./civieres');
  const stats = await cv.statsUrgence(pool, hop.map((e) => e.id));
  const lat = Number(q.latitude); const lon = Number(q.longitude);
  const ici = q.latitude != null && q.longitude != null && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 ? [lat, lon] : null;
  const km = (e) => {
    if (!ici || e.latitude == null) return null;
    const r = (x) => x * Math.PI / 180; const dLat = r(e.latitude - ici[0]); const dLon = r(e.longitude - ici[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(ici[0])) * Math.cos(r(e.latitude)) * Math.sin(dLon / 2) ** 2;
    return Math.round(6371 * 2 * Math.asin(Math.sqrt(h)) * 10) / 10;
  };
  return hop.map((e) => {
    const st = stats.get(e.id);
    return { id: e.id, nom: e.nom, ville: e.ville, latitude: e.latitude, longitude: e.longitude, distance_km: km(e),
      urgence: st ? { niveau: cv.niveauCivieres(st, e), civieres_libres: st.libres, taux: st.taux, source: 'arrimo_civieres', le: new Date().toISOString() } : null,
      statut_declare: declaration(e) };
  }).sort((a, b) => (a.distance_km ?? 1e9) - (b.distance_km ?? 1e9) || a.nom.localeCompare(b.nom));
}
/** Services actifs de l'hôpital, pour confirmer ou modifier la proposition d'OG. */
async function servicesHopital(pool, u, etabId) {
  const e = await exigerHopital(pool, u, etabId);
  return (await pool.query(`SELECT id, nom, attributs->'categories_secours' AS categories_secours, (attributs->>'secours_defaut')::boolean AS secours_defaut
    FROM services WHERE etablissement_id = $1 AND actif ORDER BY nom`, [e.id])).rows;
}
/** Statut déclaré de l'urgence avec sa fraîcheur : au-delà du seuil, la déclaration est marquée périmée (jamais présentée comme actuelle). */
function declaration(e) {
  if (!e.urgence_statut_declare) return null;
  const age = Math.round((Date.now() - new Date(e.urgence_statut_le).getTime()) / 60000);
  // Une fermeture déclarée reste valable jusqu'à l'heure de réouverture prévue (jamais « périmée » avant)
  const fermee = e.urgence_statut_declare === 'fermee_temporairement';
  return { statut: e.urgence_statut_declare, le: e.urgence_statut_le, age_min: age, perime: fermee ? false : age > (e.disponibilite_fraicheur_min || 15),
    reouverture_prevue_le: fermee ? e.reouverture_prevue_le || null : null, source: 'declaration_etablissement' };
}
const STATUTS_URGENCE = ['ouvert', 'capacite_limitee', 'saturation', 'delestage', 'fermee_temporairement'];
/** L'hôpital déclare le statut de son urgence (personne habilitée, journalisé). Une confirmation sans changement renouvelle l'heure. */
async function declarerUrgence(pool, u, b) {
  const e = await exigerHopital(pool, u, b.etablissement_id);
  if (!['coordonnateur', 'gestionnaire', 'admin_etab'].includes(u.role)) throw new ErreurHttp(403, 'role_insuffisant');
  const statut = String(b.statut || '');
  if (!STATUTS_URGENCE.includes(statut)) throw new ErreurHttp(400, 'statut_urgence_invalide');
  // Fermée temporairement (Urgences en direct, 20 nov. 2026) : heure de réouverture prévue obligatoire, dans les 14 jours
  let reouverture = null;
  if (statut === 'fermee_temporairement') {
    reouverture = new Date(b.reouverture_prevue_le);
    if (Number.isNaN(reouverture.getTime()) || reouverture <= new Date() || reouverture - Date.now() > 14 * 24 * 3600000) throw new ErreurHttp(400, 'reouverture_requise');
  }
  return transaction(pool, async (c) => {
    const r = (await c.query(`UPDATE etablissements SET urgence_statut_declare = $2, urgence_statut_le = now(), urgence_statut_par = $3, reouverture_prevue_le = $4 WHERE id = $1
      RETURNING urgence_statut_declare AS statut, urgence_statut_le AS le, reouverture_prevue_le`, [e.id, statut, u.id, reouverture])).rows[0];
    await journaliser(c, { etablissementId: e.id, utilisateurId: u.id, action: 'Statut de l’urgence déclaré', detail: reouverture ? `${statut} · réouverture ${reouverture.toISOString()}` : statut });
    return r;
  });
}
async function statutUrgence(pool, u, etabId) {
  const e = await exigerHopital(pool, u, etabId);
  const r = (await pool.query(`SELECT e.urgence_statut_declare, e.urgence_statut_le, e.reouverture_prevue_le, c.disponibilite_fraicheur_min, us.nom AS par
    FROM etablissements e JOIN config_pays c ON c.id = e.config_id LEFT JOIN utilisateurs us ON us.id = e.urgence_statut_par WHERE e.id = $1`, [e.id])).rows[0];
  return { declaration: declaration(r), par: r.par, seuil_min: r.disponibilite_fraicheur_min, statuts: STATUTS_URGENCE };
}
/** Unités de l'organisation de l'ambulancier, avec leur dernière position. */
async function unites(pool, u) {
  const orgs = await exigerAmbulance(pool, u);
  const params = [orgs.map((o) => o.id)];
  const droits = accesVehicules.concerne(u) ? ` AND ${accesVehicules.condition('o', 'un.id', params.push(u.id))}` : '';
  return (await pool.query(`SELECT un.id, un.numero, un.plaque, un.organisation_id, un.type_vehicule, o.nom AS organisation,
      (SELECT json_build_object('latitude', pu.latitude, 'longitude', pu.longitude, 'le', pu.enregistree_le) FROM positions_unites pu
        WHERE pu.unite_id = un.id ORDER BY pu.enregistree_le DESC LIMIT 1) AS position
    FROM unites_secours un JOIN organisations_secours o ON o.id = un.organisation_id WHERE un.organisation_id = ANY($1) AND un.actif${droits} ORDER BY un.numero`, params)).rows;
}
/** Position transmise par l'équipe (facultative : la préalerte fonctionne sans). */
async function position(pool, u, uniteId, b) {
  const orgs = await exigerAmbulance(pool, u);
  const un = (await pool.query('SELECT id, organisation_id FROM unites_secours WHERE id = $1 AND actif', [entier(uniteId)])).rows[0];
  if (!un || !orgs.some((o) => o.id === un.organisation_id)
    || !(await accesVehicules.autorise(pool, u, un.organisation_id, un.id))) throw new ErreurHttp(404, 'unite_introuvable');
  const lat = Number(b.latitude); const lon = Number(b.longitude);
  if (!(lat >= -90 && lat <= 90) || !(lon >= -180 && lon <= 180) || b.latitude == null || b.longitude == null) throw new ErreurHttp(400, 'position_invalide');
  const precision = b.precision_m == null ? null : Math.max(0, Math.round(Number(b.precision_m)) || 0);
  // Heure de la position prise par le téléphone (positions en attente rejouées après une coupure) : jamais dans le futur, 1 h au plus
  let heure = new Date();
  if (b.horodatage != null) {
    const h = new Date(b.horodatage);
    if (Number.isNaN(h.getTime()) || Date.now() - h > 3600000) throw new ErreurHttp(400, 'position_invalide');
    if (h <= heure) heure = h;   // horloge du téléphone en avance : heure de réception (jamais une heure future)
  }
  await transaction(pool, async (c) => {
    await c.query('INSERT INTO positions_unites (unite_id, latitude, longitude, precision_m, position_le) VALUES ($1, $2, $3, $4, $5)', [un.id, lat, lon, precision, heure]);
    await require('./chrono').traiterPosition(c, un, { latitude: lat, longitude: lon, heure, precision_m: precision });
  });
  const eta = await recalculerEta(pool, un.id, { latitude: lat, longitude: lon });
  // Transport organisé par le CCS : arrivée estimée vers la prochaine étape et préalertes à 10 / 5 min (§6)
  const pt = await require('./prealertes-transport').apresPosition(pool, un.id, { latitude: lat, longitude: lon }).catch(() => null);
  require('./flux').signaler();
  return { enregistree: true, ...(eta ? { eta } : {}), ...(pt ? { transport: pt } : {}) };
}
/**
 * Heure d'arrivée de la préalerte ouverte de l'unité, depuis la position transmise : temps de route OSRM, sinon distance à vol d'oiseau
 * (minutes inconnues). L'hôpital voit « DM-xxx arrive dans X min (Y km) ». Jamais une décision : une information.
 */
async function recalculerEta(pool, uniteId, pos) {
  const pa = (await pool.query(`SELECT p.id, e.latitude, e.longitude FROM prealertes p JOIN etablissements e ON e.id = p.destination_id
    WHERE p.unite_id = $1 AND p.statut = ANY($2) AND p.statut <> 'arrivee'`, [uniteId, OUVERTES])).rows[0];
  if (!pa || pa.latitude == null) return null;
  let r = null; let source = 'osrm';
  try { r = await require('./routage').itineraire(pos, pa); } catch { source = 'vol_oiseau'; }
  const km = r ? r.distance_km : (() => { const x = (v) => v * Math.PI / 180; const a = Math.sin(x(pa.latitude - pos.latitude) / 2) ** 2 + Math.cos(x(pos.latitude)) * Math.cos(x(pa.latitude)) * Math.sin(x(pa.longitude - pos.longitude) / 2) ** 2; return Math.round(6371 * 2 * Math.asin(Math.sqrt(a)) * 10) / 10; })();
  const eta = (await pool.query(`INSERT INTO eta_prealertes (prealerte_id, minutes, distance_km, source, position_le) VALUES ($1, $2, $3, $4, now())
    ON CONFLICT (prealerte_id) DO UPDATE SET minutes = EXCLUDED.minutes, distance_km = EXCLUDED.distance_km, source = EXCLUDED.source, position_le = EXCLUDED.position_le, calcule_le = now()
    RETURNING minutes, distance_km::float AS distance_km, source, calcule_le`, [pa.id, r ? r.duree_min : null, km, source])).rows[0];
  // Heure d'arrivée prévue mise à jour d'après le temps de route (l'équipage peut toujours la corriger)
  if (r) await pool.query("UPDATE prealertes SET heure_prevue = now() + make_interval(mins => $2), modifie_le = now() WHERE id = $1", [pa.id, r.duree_min]);
  return eta;
}
/** Positions conservées 24 h au plus. */
async function purgerPositions(pool) {
  return (await pool.query("DELETE FROM positions_unites WHERE enregistree_le < now() - interval '24 hours'")).rowCount;
}

module.exports = { exigerVisibilite, recalculerEta, creer, liste, fiche, agir, unites, destinations, declarerUrgence, statutUrgence, declaration, servicesHopital, etatPreparation, synthese, position, purgerPositions, PRIORITES, CATEGORIES, OUVERTES, ROLES_SECOURS, ROLES_AMBULANCE, ROLES_CCS };
