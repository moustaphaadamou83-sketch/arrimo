'use strict';
/**
 * Trajectoires interétablissements (demande du 5 déc. 2026) : admissions et changements de milieu de vie entre RPA, RI, RTF, CHSLD
 * (public, privé conventionné, privé), maison des aînés, depuis un hôpital ou le domicile.
 *
 * Deux circuits, fixés par le genre de la destination (jamais par l'utilisateur) :
 * - « mah » (CHSLD public ou conventionné, RI, RTF, maison des aînés) : le mécanisme d'accès à l'hébergement (organisation de profil
 *   « mah », ou son logiciel par connecteur) évalue, autorise l'orientation, gère l'attente et attribue la place. Une RPA, un hôpital ou
 *   la destination ne peuvent jamais attribuer eux-mêmes une place publique.
 * - « direct » (RPA, CHSLD privé non conventionné) : la ressource confirme elle-même la place ; aucune étape MAH imposée.
 *
 * Étapes : demande → évaluation requise → évaluation réalisée → orientation autorisée → attente de place → place confirmée →
 * préparation → transport → réception → admission terminée (circuit direct : demande → place confirmée → …).
 * Refus, annulation, place déclinée (retour en attente), retards motivés : tous journalisés, tous des événements métier
 * (Chrono, Sillage, Vigilance, notifications, partenaires sous convention). Consentement de l'usager ou de son représentant exigé.
 * Les hospitalisations, retours, transferts entre CHSLD, orientations NSA et demandes de services restent dans leurs modules :
 * `vue` les classe par type de parcours sans rien dupliquer.
 * Aucune donnée clinique ; identité fictive en démo et recette seulement, jamais montrée aux partenaires ni dans le journal.
 */
const { transaction, ErreurHttp } = require('./db');
// Isolation stricte : l'utilisateur agit seulement pour ses propres établissements (jamais par la portée « gestionnaire » du réseau)
const peutAgirPour = (u, id) => (u.etabs || []).includes(Number(id));
const { changerEtat, journaliser } = require('./regles');
const { notifier } = require('./services');
const TE = require('./types-etablissement');
const K = require('./continuite-commun');
const EV = require('./evenements-metier');

const TYPES = ['admission_permanente', 'hebergement_temporaire', 'changement_milieu'];
const TYPES_PARCOURS = ['hospitalisation_urgente', 'hospitalisation_planifiee', 'retour_hospitalier', 'admission_permanente', 'hebergement_temporaire', 'changement_milieu', 'services_externes'];
const ETAPES = ['demande', 'evaluation_requise', 'evaluation_realisee', 'orientation_autorisee', 'attente_place', 'place_confirmee', 'preparation', 'transport', 'reception', 'admission_terminee'];
const ETAPES_MAH = ['evaluation_requise', 'evaluation_realisee', 'orientation_autorisee', 'attente_place'];
const CIRCUIT = { mah: ETAPES, direct: ETAPES.filter((e) => !ETAPES_MAH.includes(e)) };
const FACULTATIVES = ['attente_place'];            // l'attente est sautée quand une place est libre à l'orientation
const GENRES_MAH = ['chsld_public', 'chsld_conventionne', 'ri', 'rtf', 'maison_aines'];
const GENRES_DEST = [...GENRES_MAH, 'rpa', 'chsld_prive'];
const MOTIFS_REFUS = ['non_admissible', 'capacite_insuffisante', 'aucune_place', 'besoin_non_couvert', 'dossier_incomplet', 'choix_usager', 'autre'];
const MOTIFS_ANNULATION = ['choix_usager', 'etat_change', 'deces', 'doublon', 'consentement_retire', 'autre'];
const MOTIFS_RETARD = ['evaluation_en_attente', 'aucune_place', 'transport_indisponible', 'chambre_non_prete', 'documents_manquants', 'famille_indisponible', 'autre'];
// Délai d'attente d'une étape avant alerte Vigilance (heures) : réglage par défaut, indicatif
const DELAIS_H = { demande: 48, evaluation_requise: 120, evaluation_realisee: 72, orientation_autorisee: 72, attente_place: 24 * 45, place_confirmee: 72, preparation: 48, transport: 8, reception: 24 };
const EVT = { demande: 'TrajectoryRequested', place_confirmee: 'TrajectoryPlaceConfirmed', transport: 'TrajectoryDeparted', reception: 'TrajectoryReceived', admission_terminee: 'TrajectoryCompleted' };
const CLES_PARTENAIRES = ['id', 'numero', 'type', 'circuit', 'origine_genre', 'destination_genre', 'etape', 'statut', 'motif', 'retard_motif', 'retard_le', 'reference',
  'fin_prevue_le', 'cree_le', 'modifie_le', 'close_le', 'version', 'origine', 'destination', 'mah', 'origine_id', 'destination_id', 'mah_organisation_id'];

/** Genre d'un établissement pour les trajectoires (type local du moteur d'hébergement ; statut public / conventionné / privé du CHSLD). */
async function genre(db, e) {
  if (e.type_etablissement === 'hopital') return 'hopital';
  if (['rpa', 'ri', 'rtf', 'maison_aines'].includes(e.type_local_code)) return e.type_local_code;
  const p = (await db.query('SELECT statut_ressource FROM ressource_profils WHERE etablissement_id = $1', [e.id])).rows[0];
  const statut = p?.statut_ressource || (e.type_local_code === 'chsld_prive' ? 'prive' : 'public');
  return ({ public: 'chsld_public', conventionne: 'chsld_conventionne', prive: 'chsld_prive' })[statut];
}
const circuitDe = (g) => (GENRES_MAH.includes(g) ? 'mah' : 'direct');
const ETAB_SQL = 'SELECT id, nom, code, type_etablissement, type_local_code, module_actif, actif, modules, region_id FROM etablissements WHERE id = $1';

/** Établissement (milieu de vie ou hôpital) où l'utilisateur agit, avec le module Trajectoires activé depuis SH. */
async function etabActeur(db, u, etabId, roles = K.GERER) {
  const id = K.entier(etabId); if (!id) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'etablissement_id' });
  if (!peutAgirPour(u, id)) throw new ErreurHttp(403, 'etab_interdit');
  if (!roles.includes(u.role)) throw new ErreurHttp(403, 'role_insuffisant');
  const e = (await db.query(ETAB_SQL, [id])).rows[0];
  if (!e || !e.actif) throw new ErreurHttp(404, 'etab_introuvable');
  if (!e.module_actif) throw new ErreurHttp(403, 'module_inactif', { etab: e.nom });
  if (!TE.moduleActif(e, 'trajectoires')) throw new ErreurHttp(403, 'module_desactive', { module: 'trajectoires' });
  return e;
}
/** Organisations MAH de l'utilisateur (profil « mah » activé depuis SH). */
async function orgsMah(db, u) {
  return (await db.query(`SELECT o.id FROM utilisateur_organisations uo JOIN organisations_secours o ON o.id = uo.organisation_id
    WHERE uo.utilisateur_id = $1 AND o.actif AND 'mah' = ANY(o.profils)`, [u.id])).rows.map((x) => x.id);
}
/** Rôles de l'utilisateur sur une trajectoire : origine, destination (responsables seulement pour agir), MAH. */
async function acteurs(db, u, t, { lecture = false } = {}) {
  const roles = lecture ? K.SOIGNER : K.GERER; const a = new Set();
  if (t.origine_id && peutAgirPour(u, t.origine_id) && roles.includes(u.role)) a.add('origine');
  if (t.destination_id && peutAgirPour(u, t.destination_id) && roles.includes(u.role)) a.add('destination');
  if (t.mah_organisation_id && (await orgsMah(db, u)).includes(t.mah_organisation_id)) a.add('mah');
  return a;
}
const accesConnecteur = (cx, t) => cx && cx.organisation_id && cx.organisation_id === t.mah_organisation_id && (cx.portees || []).includes('mah');

/** Ce que voit chaque acteur : l'origine voit l'identité (démo, recette) ; les autres, la référence seulement. */
function vue(t, a) {
  const base = Object.fromEntries(CLES_PARTENAIRES.filter((k) => k in t).map((k) => [k, t[k]]));
  base.etapes_prevues = CIRCUIT[t.circuit];
  base.prochaine = prochaine(t);
  base.mes_roles = [...a];
  if (a.has('origine') && K.identiteAutorisee()) { base.identite = t.identite || null; base.resident_id = t.resident_id; }
  if (a.has('destination')) { base.lit_id = t.lit_id; base.resident_destination_id = t.resident_destination_id; }
  return base;
}
/** Prochaine étape attendue et son responsable. */
function prochaine(t) {
  if (t.statut !== 'en_cours') return null;
  const l = CIRCUIT[t.circuit]; const i = l.indexOf(t.etape);
  const etape = l[i + 1]; if (!etape) return null;
  return { etape, responsable: responsable(t, etape), facultative: FACULTATIVES.includes(etape) };
}
function responsable(t, etape) {
  if (ETAPES_MAH.includes(etape)) return 'mah';
  if (etape === 'place_confirmee') return t.circuit === 'mah' ? 'mah' : 'destination';
  if (etape === 'transport') return t.origine_id ? 'origine' : 'destination';
  return 'destination';
}

async function charger(db, id, verrou = false) {
  const t = (await db.query(`SELECT t.*, o.nom AS origine, d.nom AS destination, m.nom AS mah FROM trajectoires t LEFT JOIN etablissements o ON o.id = t.origine_id
    LEFT JOIN etablissements d ON d.id = t.destination_id LEFT JOIN organisations_secours m ON m.id = t.mah_organisation_id WHERE t.id = $1`, [K.entier(id)])).rows[0];
  if (!t) throw new ErreurHttp(404, 'trajectoire_introuvable');
  if (verrou) await db.query('SELECT 1 FROM trajectoires WHERE id = $1 FOR UPDATE', [t.id]);
  return t;
}

/* ------------------------------------------------------------------ événements, journal, notifications */
async function consigner(c, t, { etape, evenement = 'etape', acteur, u = null, organisationId = null, connecteurId = null, source = 'arrimo', motif = null, refExt = null, survenu = null }) {
  const etabActeurId = acteur === 'origine' ? t.origine_id : acteur === 'destination' ? t.destination_id : null;
  const e = (await c.query(`INSERT INTO trajectoire_etapes (trajectoire_id, etape, evenement, acteur, etablissement_id, organisation_id, connecteur_id, par, source, motif, reference_externe, survenu_le)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, COALESCE($12::timestamptz, now())) RETURNING *`,
  [t.id, etape, evenement, acteur, etabActeurId, organisationId, connecteurId, u?.id || null, source, motif, refExt, survenu])).rows[0];
  const type = evenement === 'refus' ? 'TrajectoryRefused' : evenement === 'annulation' ? 'TrajectoryCancelled' : evenement === 'retard' ? 'TrajectoryDelayed'
    : EVT[etape] || 'TrajectoryStepRecorded';
  const evs = [];
  // Un événement par établissement concerné (Chrono et Sillage de chacun) ; charge : numéros et codes seulement
  for (const etab of [...new Set([t.origine_id, t.destination_id].filter(Boolean))]) {
    const r = await EV.emettre(c, { type, objet: 'trajectoire', objet_id: t.id, etablissement_id: etab, resident_id: etab === t.origine_id ? t.resident_id : t.resident_destination_id,
      par: u?.id || null, survenu_le: e.survenu_le, source: source === 'connect' ? 'connect' : 'arrimo', cle: `traj:${t.id}:${e.id}:${etab}`,
      charge: { numero: t.numero, etape, evenement, circuit: t.circuit, type_trajectoire: t.type, motif } });
    if (!r.doublon) evs.push(r.evenement);
  }
  const libelle = { etape: `Trajectoire : ${etape}`, refus: 'Trajectoire refusée', annulation: 'Trajectoire annulée', retard: 'Trajectoire : retard signalé', place_declinee: 'Trajectoire : place déclinée' }[evenement];
  for (const etab of [...new Set([t.origine_id, t.destination_id].filter(Boolean))]) {
    await journaliser(c, { etablissementId: etab, utilisateurId: u?.id || null, action: libelle, detail: `${t.numero}${motif ? ` · ${motif}` : ''} · ${acteur}` });
    await notifier(c, etab, null, 'trajectoire_etape', { numero: t.numero, etape: evenement === 'etape' ? etape : evenement });
  }
  return evs;
}

/* ------------------------------------------------------------------ création */
async function creer(pool, u, b = {}, { connecteur = null } = {}) {
  if (!TYPES.includes(b.type)) throw new ErreurHttp(400, 'type_trajectoire_invalide');
  const c0 = b.consentement || {};
  if (!['usager', 'representant'].includes(c0.par)) throw new ErreurHttp(400, 'consentement_requis');
  const consentLe = c0.le ? K.date(c0.le, 'consentement.le') : new Date();
  if (b.type === 'hebergement_temporaire' && !/^\d{4}-\d{2}-\d{2}$/.test(String(b.fin_prevue_le || ''))) throw new ErreurHttp(400, 'fin_prevue_requise');
  const cle = b.cle ? String(b.cle) : null;
  if (cle && !/^[A-Za-z0-9_-]{8,64}$/.test(cle)) throw new ErreurHttp(400, 'cle_invalide');
  if (cle) { const d = (await pool.query('SELECT id FROM trajectoires WHERE cle_idempotence = $1', [cle])).rows[0]; if (d) return { ...(await lire(pool, u, d.id)), rejoue: true }; }
  // Origine : milieu de vie (résident présent), hôpital (lit occupé) ou domicile (demande portée par le MAH)
  let origine = null; let origineGenre = 'domicile'; let resident = null; let litHop = null; let reference; let identite = null;
  const mahs = await orgsMah(pool, u);
  if (b.origine === 'domicile') {
    if (!mahs.includes(K.entier(b.mah_organisation_id))) throw new ErreurHttp(403, 'demande_domicile_reservee_mah');
    reference = K.texte(b.reference, 40); if (!reference || reference.length < 3) throw new ErreurHttp(400, 'reference_requise');
  } else {
    origine = await etabActeur(pool, u, b.etablissement_id);
    origineGenre = await genre(pool, origine); if (origineGenre.startsWith('chsld')) origineGenre = 'chsld';
    if (origine.type_etablissement === 'hopital') {
      litHop = (await pool.query('SELECT id, etat, patient_ref, etablissement_id FROM lits WHERE id = $1', [K.entier(b.lit_id)])).rows[0];
      if (!litHop || litHop.etablissement_id !== origine.id) throw new ErreurHttp(404, 'lit_introuvable');
      if (litHop.etat !== 'occupe' || !litHop.patient_ref) throw new ErreurHttp(409, 'lit_non_occupe');
      reference = litHop.patient_ref;
    } else {
      resident = (await pool.query('SELECT * FROM residents WHERE id = $1', [K.entier(b.resident_id)])).rows[0];
      if (!resident || resident.etablissement_id !== origine.id) throw new ErreurHttp(404, 'resident_introuvable');
      if (resident.statut !== 'present') throw new ErreurHttp(409, 'resident_statut_incompatible');
      reference = resident.reference;
    }
  }
  if ((origine?.type_etablissement === 'hopital' || !origine) && K.identiteAutorisee() && b.identite) {
    const i = b.identite; const dn = String(i.date_naissance || '').slice(0, 10);
    if (!K.texte(i.prenom, 60) || !K.texte(i.nom, 60) || !/^\d{4}-\d{2}-\d{2}$/.test(dn)) throw new ErreurHttp(400, 'identite_invalide');
    identite = { prenom: K.texte(i.prenom, 60), nom: K.texte(i.nom, 60), date_naissance: dn };
  }
  // Destination : genre demandé ; le circuit en découle
  let dest = null; let destGenre = b.destination_genre;
  if (b.destination_id) {
    dest = (await pool.query(ETAB_SQL, [K.entier(b.destination_id)])).rows[0];
    if (!dest || !dest.actif || !dest.module_actif || dest.type_etablissement !== 'chsld') throw new ErreurHttp(404, 'destination_introuvable');
    destGenre = await genre(pool, dest);
  }
  if (!GENRES_DEST.includes(destGenre)) throw new ErreurHttp(400, 'destination_genre_invalide');
  const circuit = circuitDe(destGenre);
  let mahId = null;
  if (circuit === 'mah') {
    mahId = K.entier(b.mah_organisation_id);
    const m = mahId && (await pool.query(`SELECT id FROM organisations_secours WHERE id = $1 AND actif AND 'mah' = ANY(profils)`, [mahId])).rows[0];
    if (!m) throw new ErreurHttp(400, 'mah_requis');
    dest = null;   // la destination souhaitée n'est qu'une préférence : seul le MAH attribue la place
  } else {
    if (!dest) throw new ErreurHttp(400, 'destination_requise');
    if (!TE.moduleActif(dest, 'trajectoires')) throw new ErreurHttp(409, 'destination_sans_trajectoires');
    if (origine && dest.id === origine.id) throw new ErreurHttp(400, 'destination_identique');
    // Autorisation de partage : convention « transferts » active entre l'origine et la ressource privée
    if (origine && !(await require('./reseau-coordination').conventionActive(pool, origine.id, { etablissement_id: dest.id }, 'transferts'))) throw new ErreurHttp(403, 'convention_absente', { service: 'transferts' });
  }
  const res = await transaction(pool, async (c) => {
    if (resident) {
      const r = (await c.query('SELECT statut FROM residents WHERE id = $1 FOR UPDATE', [resident.id])).rows[0];
      if (r.statut !== 'present') throw new ErreurHttp(409, 'resident_statut_incompatible');
      const deja = (await c.query(`SELECT numero FROM trajectoires WHERE resident_id = $1 AND statut = 'en_cours'`, [resident.id])).rows[0];
      if (deja) throw new ErreurHttp(409, 'trajectoire_deja_ouverte', { numero: deja.numero });
    }
    const t = (await c.query(`INSERT INTO trajectoires (numero, type, circuit, origine_id, origine_genre, destination_id, destination_genre, mah_organisation_id, resident_id, hopital_lit_id,
        reference, identite, consentement_par, consentement_le, consentement_saisi_par, fin_prevue_le, cle_idempotence, cree_par)
      VALUES ('TR-' || lpad(nextval('trajectoire_seq')::text, 5, '0'), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $14) RETURNING *`,
    [b.type, circuit, origine?.id || null, origineGenre, dest?.id || null, destGenre, mahId, resident?.id || null, litHop?.id || null, reference, identite,
      c0.par, consentLe, u.id, b.type === 'hebergement_temporaire' ? b.fin_prevue_le : null, cle])).rows[0];
    const acteur = origine ? 'origine' : connecteur ? 'connecteur' : 'mah';
    const evs = await consigner(c, t, { etape: 'demande', acteur, u, organisationId: origine ? null : mahId, source: connecteur ? 'connect' : 'arrimo' });
    if (resident) await K.mouvement(c, resident, 'transfert_prepare', u, `Trajectoire ${t.numero} (${b.type}) ; consentement : ${c0.par}`, { autre: dest?.id });
    if (dest) await notifier(c, dest.id, null, 'trajectoire_demande', { numero: t.numero, origine: origine?.nom || 'domicile' });
    return { t, evs };
  });
  await EV.diffuser(pool, res.evs);
  return lire(pool, u, res.t.id);
}

/* ------------------------------------------------------------------ lecture */
async function lire(pool, u, id) {
  const t = await charger(pool, id);
  const a = await acteurs(pool, u, t, { lecture: true });
  if (!a.size) throw new ErreurHttp(404, 'trajectoire_introuvable');   // isolation : aucune existence révélée
  const etapes = (await pool.query(`SELECT e.etape, e.evenement, e.acteur, e.source, e.motif, e.survenu_le, x.nom AS etablissement, o.nom AS organisation
    FROM trajectoire_etapes e LEFT JOIN etablissements x ON x.id = e.etablissement_id LEFT JOIN organisations_secours o ON o.id = e.organisation_id
    WHERE e.trajectoire_id = $1 ORDER BY e.survenu_le, e.id`, [t.id])).rows;
  return { ...vue(t, a), historique: etapes, alerte: alerte(t) };
}
function alerte(t) {
  if (t.statut !== 'en_cours') return null;
  const h = (Date.now() - new Date(t.modifie_le).getTime()) / 3600000;
  const limite = DELAIS_H[t.etape];
  if (t.retard_motif) return { niveau: 'retard', motif: t.retard_motif, depuis: t.retard_le };
  return limite && h > limite ? { niveau: 'depassement', etape: t.etape, heures: Math.round(h), limite_h: limite } : null;
}
async function liste(pool, u, q = {}) {
  let rows;
  if (q.mah) {
    const orgs = await orgsMah(pool, u); if (!orgs.length) throw new ErreurHttp(403, 'profil_mah_requis');
    rows = (await pool.query(`SELECT id FROM trajectoires WHERE mah_organisation_id = ANY($1) AND (statut = 'en_cours' OR close_le > now() - interval '30 days') ORDER BY id DESC LIMIT 200`, [orgs])).rows;
  } else {
    const e = await etabActeur(pool, u, q.etablissement_id, K.SOIGNER);
    rows = (await pool.query(`SELECT id FROM trajectoires WHERE (origine_id = $1 OR destination_id = $1) AND (statut = 'en_cours' OR close_le > now() - interval '30 days') ORDER BY id DESC LIMIT 200`, [e.id])).rows;
  }
  const out = [];
  for (const r of rows) out.push(await lire(pool, u, r.id));
  return { trajectoires: out, types: TYPES, circuits: CIRCUIT, motifs: { refus: MOTIFS_REFUS, annulation: MOTIFS_ANNULATION, retard: MOTIFS_RETARD } };
}
/** Destinations possibles pour un circuit direct (convention « transferts » active) et ressources publiques (orientation par le MAH). */
async function options(pool, u, etabId) {
  const e = await etabActeur(pool, u, etabId);
  const rows = (await pool.query(`SELECT id, nom, code, type_etablissement, type_local_code, module_actif, actif, modules, (SELECT count(*)::int FROM lits l WHERE l.etablissement_id = x.id AND l.etat = 'libre' AND l.actif) AS places_libres
    FROM etablissements x WHERE type_etablissement = 'chsld' AND actif AND module_actif AND id <> $1 ORDER BY nom`, [e.id])).rows;
  const RC = require('./reseau-coordination'); const directes = [];
  for (const d of rows) {
    if (!TE.moduleActif(d, 'trajectoires')) continue;
    const g = await genre(pool, d);
    if (circuitDe(g) === 'direct' && await RC.conventionActive(pool, e.id, { etablissement_id: d.id }, 'transferts')) directes.push({ id: d.id, nom: d.nom, genre: g, places_libres: d.places_libres });
  }
  const mah = (await pool.query(`SELECT id, nom FROM organisations_secours WHERE actif AND 'mah' = ANY(profils) ORDER BY nom`)).rows;
  return { genre_origine: await genre(pool, e), destinations_directes: directes, mecanismes: mah, genres_mah: GENRES_MAH, types: TYPES };
}
/** Ressources que le MAH peut attribuer (genre public ou conventionné, module actif) : places libres en nombre seulement. */
async function ressourcesMah(pool, u, id) {
  const t = await charger(pool, id); const a = await acteurs(pool, u, t);
  if (!a.has('mah')) throw new ErreurHttp(404, 'trajectoire_introuvable');
  const rows = (await pool.query(`SELECT id, nom, type_etablissement, type_local_code, module_actif, actif, modules, (SELECT count(*)::int FROM lits l WHERE l.etablissement_id = x.id AND l.etat = 'libre' AND l.actif) AS places_libres
    FROM etablissements x WHERE type_etablissement = 'chsld' AND actif AND module_actif AND id IS DISTINCT FROM $1 ORDER BY nom`, [t.origine_id])).rows;
  const out = [];
  for (const d of rows) { const g = await genre(pool, d); if (g === t.destination_genre && TE.moduleActif(d, 'trajectoires')) out.push({ id: d.id, nom: d.nom, genre: g, places_libres: d.places_libres }); }
  return { ressources: out };
}

/* ------------------------------------------------------------------ étapes et actions */
/**
 * Étape suivante ou action (refuser, annuler, decliner_place, retard). `cx` = connecteur MAH (intégration externe), sinon utilisateur.
 */
async function agir(pool, u, id, b = {}, { connecteur: cx = null } = {}) {
  const t0 = await charger(pool, id);
  const a = cx ? new Set(accesConnecteur(cx, t0) ? ['mah'] : []) : await acteurs(pool, u, t0);
  if (!a.size) throw new ErreurHttp(404, 'trajectoire_introuvable');
  // Un module coupé par SH bloque l'établissement concerné (jamais l'autre partie)
  for (const r of ['origine', 'destination']) {
    const eid = r === 'origine' ? t0.origine_id : t0.destination_id;
    if (a.has(r) && eid) { const e = (await pool.query(ETAB_SQL, [eid])).rows[0]; if (!TE.moduleActif(e, 'trajectoires')) a.delete(r); }
  }
  if (!a.size) throw new ErreurHttp(403, 'module_desactive', { module: 'trajectoires' });
  const source = cx ? 'connect' : (['appel', 'courriel', 'sur_place', 'autre'].includes(b.source) ? b.source : 'arrimo');
  const survenu = b.survenu_le ? K.date(b.survenu_le, 'survenu_le') : null;
  const refExt = cx ? String(b.reference_externe || '') : null;
  if (cx && !/^[A-Za-z0-9_.:-]{1,64}$/.test(refExt)) throw new ErreurHttp(400, 'reference_externe_requise');
  const action = b.action || 'etape';
  const res = await transaction(pool, async (c) => {
    if (cx) {   // idempotence de l'intégration : un message reçu deux fois n'a aucun second effet
      const d = (await c.query('SELECT 1 FROM trajectoire_etapes WHERE connecteur_id = $1 AND reference_externe = $2', [cx.id, refExt])).rowCount;
      if (d) return { doublon: true, evs: [] };
    }
    const t = await charger(c, id, true);
    K.versionAttendue(t, b.version);
    if (t.statut !== 'en_cours') throw new ErreurHttp(409, 'trajectoire_close');
    const orgId = a.has('mah') ? t.mah_organisation_id : null;
    const base = { u: cx ? null : u, organisationId: orgId, connecteurId: cx?.id || null, source, refExt, survenu };
    const maj = async (sets, vals) => (await c.query(`UPDATE trajectoires SET ${sets}, version = version + 1, modifie_le = now() WHERE id = $1 RETURNING *`, [t.id, ...vals])).rows[0];
    let n; let evs = [];
    if (action === 'etape') {
      const l = CIRCUIT[t.circuit]; const i = l.indexOf(t.etape); const j = l.indexOf(b.etape);
      if (j < 0) throw new ErreurHttp(400, ETAPES.includes(b.etape) ? 'etape_hors_circuit' : 'etape_inconnue', { circuit: t.circuit });
      const sautees = l.slice(i + 1, j);
      if (j <= i || sautees.some((x) => !FACULTATIVES.includes(x))) throw new ErreurHttp(409, 'etape_hors_ordre', { attendue: l[i + 1] });
      const qui = responsable(t, b.etape);
      if (!a.has(qui)) throw new ErreurHttp(403, qui === 'mah' ? 'etape_reservee_mah' : `etape_reservee_${qui}`, { etape: b.etape });
      let destId = t.destination_id; let litId = t.lit_id; const extra = { etape: b.etape, acteur: cx ? 'connecteur' : qui, ...base };
      if (b.etape === 'place_confirmee' && t.circuit === 'mah') {
        // Attribution par le MAH : ressource du genre orienté, module actif ; la destination en est avertie
        const d = (await c.query(ETAB_SQL, [K.entier(b.destination_id)])).rows[0];
        if (!d || !d.actif || !d.module_actif || d.type_etablissement !== 'chsld' || d.id === t.origine_id) throw new ErreurHttp(404, 'destination_introuvable');
        if ((await genre(c, d)) !== t.destination_genre) throw new ErreurHttp(409, 'destination_genre_different', { attendu: t.destination_genre });
        if (!TE.moduleActif(d, 'trajectoires')) throw new ErreurHttp(409, 'destination_sans_trajectoires');
        destId = d.id;
      }
      if (b.etape === 'preparation') {
        const lit = (await c.query('SELECT etablissement_id FROM lits WHERE id = $1', [K.entier(b.lit_id)])).rows[0];
        if (!lit || lit.etablissement_id !== t.destination_id) throw new ErreurHttp(404, 'lit_introuvable');
        // Usager venant d'un hôpital ou du domicile : dossier d'accueil ouvert en préadmission (référence de la ressource, jamais celle de l'hôpital)
        let ref = t.reference;
        if (!t.resident_id) {
          require('./chsld').exigerFictifs();
          const i = t.identite || {}; if (!i.prenom) throw new ErreurHttp(409, 'identite_a_saisir');
          const pre = (await c.query(`INSERT INTO residents (etablissement_id, reference, prenom, nom, date_naissance, statut, cree_par)
            VALUES ($1, 'R-' || lpad(nextval('resident_seq')::text, 5, '0'), $2, $3, $4, 'preadmission', $5) RETURNING *`, [t.destination_id, i.prenom, i.nom, i.date_naissance, u.id])).rows[0];
          await K.mouvement(c, pre, 'preadmission', u, `Trajectoire ${t.numero} (${t.reference})`, { autre: t.origine_id });
          await c.query('UPDATE trajectoires SET resident_destination_id = $2 WHERE id = $1', [t.id, pre.id]);
          ref = pre.reference;
        }
        const lr = await changerEtat(c, pool, u.id, K.entier(b.lit_id), 'reserve', { versionAttendue: b.version_lit, patientRef: ref, detail: `Accueil prévu (${t.numero})` });
        if (!t.resident_id) await c.query('UPDATE residents SET lit_id = $2 WHERE id = (SELECT resident_destination_id FROM trajectoires WHERE id = $1)', [t.id, lr.id]);
        litId = lr.id;
        await K.tache(c, t.destination_id, u, { type: 'preparation_chambre', titre: `Préparer ${lr.code} pour l’accueil de ${ref} (${t.numero})`, lit_id: lr.id, assigne_role: 'entretien', origine_type: 'transfert', origine_id: t.id });
      }
      if (b.etape === 'transport') {
        if (b.demande_transport_id) {
          const dt = (await c.query('SELECT origine_id FROM demandes_transport WHERE id = $1', [K.entier(b.demande_transport_id)])).rows[0];
          if (!dt || dt.origine_id !== t.origine_id) throw new ErreurHttp(404, 'demande_transport_introuvable');
          await c.query('UPDATE trajectoires SET demande_transport_id = $2 WHERE id = $1', [t.id, K.entier(b.demande_transport_id)]);
        }
        if (t.resident_id) {
          const r = (await c.query('SELECT * FROM residents WHERE id = $1 FOR UPDATE', [t.resident_id])).rows[0];
          if (t.type === 'hebergement_temporaire') {
            // Hébergement temporaire : la place d'origine est conservée
            await c.query(`UPDATE residents SET statut = 'absent', version = version + 1, modifie_le = now() WHERE id = $1`, [r.id]);
            await K.mouvement(c, r, 'absence', u, `Hébergement temporaire (${t.numero}) ; place conservée`, { autre: t.destination_id });
          } else {
            const ancien = r.lit_id ? await changerEtat(c, pool, u.id, r.lit_id, 'nettoyage', { detail: `Départ de ${r.reference} (${t.numero})` }) : null;
            if (ancien) await K.tache(c, r.etablissement_id, u, { type: 'entretien', titre: `Nettoyer ${ancien.code} après le départ de ${r.reference}`, lit_id: ancien.id, assigne_role: 'entretien', origine_type: 'transfert', origine_id: t.id });
            await c.query(`UPDATE residents SET statut = 'transfert_en_cours', lit_id = NULL, version = version + 1, modifie_le = now() WHERE id = $1`, [r.id]);
            await K.mouvement(c, r, 'transfert_sortant', u, `Départ confirmé (${t.numero})`, { autre: t.destination_id });
          }
          await K.presence(c, r.id, 'en_transport', { u, source: 'arrimo' });
        }
        if (t.hopital_lit_id) {
          const lit = (await c.query('SELECT id, etat, patient_ref FROM lits WHERE id = $1', [t.hopital_lit_id])).rows[0];
          if (lit.etat === 'occupe' && lit.patient_ref === t.reference) await changerEtat(c, pool, u.id, lit.id, 'nettoyage', { detail: `Départ vers ${t.destination} (${t.numero})` });
        }
      }
      if (b.etape === 'reception') {
        require('./chsld').exigerFictifs();
        if (!t.lit_id) throw new ErreurHttp(409, 'lit_non_prepare');
        const pret = (await c.query(`SELECT 1 FROM taches_etab WHERE lit_id = $1 AND type IN ('preparation_chambre', 'entretien') AND statut IN ('a_faire', 'en_cours')`, [t.lit_id])).rowCount;
        if (pret) throw new ErreurHttp(409, 'chambre_non_prete');
        const l = await changerEtat(c, pool, u.id, t.lit_id, 'occupe', { detail: `Arrivée de ${t.reference} (${t.numero})` });
        let nouveau;
        if (t.resident_id) {
          nouveau = (await c.query(`INSERT INTO residents (etablissement_id, reference, prenom, nom, nom_usage, date_naissance, dossier_officiel, langue, telephone, courriel, accessibilite, statut, lit_id, admis_le, cree_par)
            SELECT $2, reference, prenom, nom, nom_usage, date_naissance, dossier_officiel, langue, telephone, courriel, accessibilite, 'present', $3, now(), $4 FROM residents WHERE id = $1 RETURNING *`,
          [t.resident_id, t.destination_id, l.id, u.id])).rows[0];
          await c.query(`INSERT INTO identites_liens (resident_source_id, resident_cible_id, methode, confirme_par) VALUES ($1, $2, 'transfert', $3) ON CONFLICT DO NOTHING`, [t.resident_id, nouveau.id, u.id]);
          if (t.type !== 'hebergement_temporaire') {
            const r = (await c.query(`UPDATE residents SET statut = 'transfere', version = version + 1, modifie_le = now() WHERE id = $1 RETURNING *`, [t.resident_id])).rows[0];
            await K.mouvement(c, r, 'transfert_sortant', u, `Réception confirmée par ${t.destination} (${t.numero})`, { autre: t.destination_id });
          }
        } else {
          const rd = (await c.query('SELECT resident_destination_id FROM trajectoires WHERE id = $1', [t.id])).rows[0].resident_destination_id;
          if (!rd) throw new ErreurHttp(409, 'identite_a_saisir');
          nouveau = (await c.query(`UPDATE residents SET statut = 'present', lit_id = $2, admis_le = now(), version = version + 1, modifie_le = now() WHERE id = $1 RETURNING *`, [rd, l.id])).rows[0];
        }
        await K.mouvement(c, nouveau, 'transfert_entrant', u, `Arrivée confirmée (${t.numero})`, { autre: t.origine_id });
        await c.query('UPDATE trajectoires SET resident_destination_id = $2 WHERE id = $1', [t.id, nouveau.id]);
        t.resident_destination_id = nouveau.id;
      }
      const fin = b.etape === 'admission_terminee';
      n = await maj(`etape = $2, destination_id = $3, lit_id = $4, statut = $5, close_le = ${fin ? 'now()' : 'close_le'}, retard_motif = NULL, retard_le = NULL`,
        [b.etape, destId, litId, fin ? 'terminee' : 'en_cours']);
      if (fin && t.resident_id && t.type === 'hebergement_temporaire') await c.query(`UPDATE residents SET presence = 'absence_temporaire' WHERE id = $1`, [t.resident_id]);
      evs = await consigner(c, { ...n, resident_destination_id: n.resident_destination_id }, extra);
      if (b.etape === 'place_confirmee' && destId) await notifier(c, destId, null, 'trajectoire_place', { numero: t.numero });
    } else if (action === 'refuser') {
      if (!MOTIFS_REFUS.includes(b.motif)) throw new ErreurHttp(400, 'motif_requis');
      // MAH : non-admissibilité, absence de ressource ; destination (circuit direct) : avant la préparation
      const qui = a.has('mah') && t.circuit === 'mah' && !['preparation', 'transport', 'reception'].includes(t.etape) ? 'mah'
        : a.has('destination') && t.circuit === 'direct' && ['demande'].includes(t.etape) ? 'destination' : null;
      if (!qui) throw new ErreurHttp(403, 'refus_non_autorise', { etape: t.etape });
      n = await maj("statut = 'refusee', motif = $2, close_le = now()", [b.motif]);
      await liberer(c, pool, u, t);
      evs = await consigner(c, n, { etape: t.etape, evenement: 'refus', acteur: cx ? 'connecteur' : qui, motif: b.motif, ...base });
    } else if (action === 'decliner_place') {
      // Circuit MAH : la ressource attribuée ne peut pas accueillir ; la demande retourne en attente de place (jamais perdue)
      if (t.circuit !== 'mah' || !a.has('destination') || !['place_confirmee', 'preparation'].includes(t.etape)) throw new ErreurHttp(409, 'declin_impossible');
      if (!MOTIFS_REFUS.includes(b.motif)) throw new ErreurHttp(400, 'motif_requis');
      await liberer(c, pool, u, t);
      n = await maj("etape = 'attente_place', destination_id = NULL, lit_id = NULL", []);
      evs = await consigner(c, { ...t, ...n, destination_id: t.destination_id }, { etape: 'attente_place', evenement: 'place_declinee', acteur: 'destination', motif: b.motif, ...base });
    } else if (action === 'annuler') {
      if (!MOTIFS_ANNULATION.includes(b.motif)) throw new ErreurHttp(400, 'motif_requis');
      if (!a.has('origine') && !a.has('mah')) throw new ErreurHttp(403, 'annulation_non_autorisee');
      if (['transport', 'reception'].includes(t.etape)) throw new ErreurHttp(409, 'annulation_apres_depart');
      n = await maj("statut = 'annulee', motif = $2, close_le = now()", [b.motif]);
      await liberer(c, pool, u, t);
      evs = await consigner(c, n, { etape: t.etape, evenement: 'annulation', acteur: cx ? 'connecteur' : a.has('origine') ? 'origine' : 'mah', motif: b.motif, ...base });
    } else if (action === 'retard') {
      if (!MOTIFS_RETARD.includes(b.motif)) throw new ErreurHttp(400, 'motif_requis');
      n = await maj('retard_motif = $2, retard_le = now()', [b.motif]);
      evs = await consigner(c, n, { etape: t.etape, evenement: 'retard', acteur: cx ? 'connecteur' : [...a][0], motif: b.motif, ...base });
    } else throw new ErreurHttp(400, 'action_inconnue');
    return { n, evs };
  });
  if (res.doublon) return { doublon: true };
  await EV.diffuser(pool, res.evs);
  const court = { numero: res.n.numero, etape: res.n.etape, statut: res.n.statut, version: res.n.version };
  // Une ressource qui décline la place n'a plus accès à la trajectoire : réponse courte, sans rien révéler de plus
  return cx || action === 'decliner_place' ? court : lire(pool, u, id);
}
/** Libère ce qui était réservé (lit d'accueil réservé, résident d'origine « transfert préparé ») ; rien n'est supprimé. */
async function liberer(c, pool, u, t) {
  if (t.lit_id) {
    const l = (await c.query('SELECT etat FROM lits WHERE id = $1', [t.lit_id])).rows[0];
    if (l?.etat === 'reserve') await changerEtat(c, pool, u?.id || null, t.lit_id, 'libre', { detail: `${t.numero} : accueil annulé` });
    await c.query(`UPDATE taches_etab SET statut = 'annulee', version = version + 1 WHERE origine_type = 'transfert' AND origine_id = $1 AND lit_id = $2 AND statut IN ('a_faire', 'en_cours')`, [t.id, t.lit_id]);
  }
  // Dossier d'accueil en préadmission (usager venant d'un hôpital ou du domicile) : clos, jamais supprimé
  await c.query(`UPDATE residents SET statut = 'sorti', lit_id = NULL, version = version + 1, modifie_le = now() WHERE id = (SELECT resident_destination_id FROM trajectoires WHERE id = $1) AND statut = 'preadmission'`, [t.id]);
  await c.query(`UPDATE trajectoires SET resident_destination_id = NULL WHERE id = $1 AND resident_id IS NULL`, [t.id]);
}

/* ------------------------------------------------------------------ intégration MAH externe (connecteur de portée « mah ») */
/** Le logiciel du MAH transmet une étape, un refus ou une attribution : mêmes règles que l'interface ; idempotent par reference_externe. */
async function recevoirMah(pool, cx, b = {}) {
  if (!(cx.portees || []).includes('mah') || !cx.organisation_id) throw new ErreurHttp(403, 'portee_mah_requise');
  // Journal des échanges (messages_connecteur) : appliqué, ignoré (doublon) ou rejeté avec son code ; jamais de donnée personnelle
  const trace = (statut, detail) => pool.query(`INSERT INTO messages_connecteur (connecteur_id, identifiant, evenement, statut, detail) VALUES ($1, $2, 'mah_trajectoire', $3, $4)
    ON CONFLICT (connecteur_id, identifiant) DO NOTHING`, [cx.id, `mah:${String(b.reference_externe || '').slice(0, 64)}:${statut}`, statut, String(detail).slice(0, 200)]).catch(() => {});
  try {
    const t = (await pool.query('SELECT id FROM trajectoires WHERE numero = $1', [String(b.numero || '')])).rows[0];
    if (!t) throw new ErreurHttp(404, 'trajectoire_introuvable');
    const r = await agir(pool, null, t.id, b, { connecteur: cx });
    await trace(r.doublon ? 'ignore' : 'applique', `${b.numero} · ${b.action || 'etape'} ${b.etape || ''}`);
    return r;
  } catch (e) { await trace('rejete', `${b.numero || '?'} · ${e.code || 'erreur'}`); throw e; }
}

/* ------------------------------------------------------------------ vue unifiée des parcours (sans duplication) */
/** Tous les parcours en cours de l'établissement, classés par type : chaque ligne renvoie à son module d'origine. */
async function vueParcours(pool, u, etabId) {
  const e = await etabActeur(pool, u, etabId, K.SOIGNER);
  const L = [];
  const add = (type, module, numero, etape, depuis, partenaire) => L.push({ type, module, numero, etape, depuis, partenaire });
  for (const t of (await pool.query(`SELECT t.numero, t.type, t.etape, t.modifie_le, o.nom AS o, d.nom AS d FROM trajectoires t LEFT JOIN etablissements o ON o.id = t.origine_id
    LEFT JOIN etablissements d ON d.id = t.destination_id WHERE (t.origine_id = $1 OR t.destination_id = $1) AND t.statut = 'en_cours'`, [e.id])).rows) add(t.type, 'trajectoires', t.numero, t.etape, t.modifie_le, t.o === e.nom ? t.d : t.o);
  if (e.type_etablissement === 'chsld') {
    for (const p of (await pool.query(`SELECT numero, etape, urgence_911, nature, modifie_le, COALESCE(h.nom, hopital_libre) AS h FROM parcours_hospitaliers p LEFT JOIN etablissements h ON h.id = p.hopital_id
      WHERE p.etablissement_id = $1 AND p.statut = 'ouvert'`, [e.id])).rows) {
      const type = p.etape.startsWith('retour') || ['transport_retour', 'arrivee_retour', 'reprise_services'].includes(p.etape) ? 'retour_hospitalier' : p.nature === 'planifiee' ? 'hospitalisation_planifiee' : 'hospitalisation_urgente';
      add(type, 'parcours_hospitaliers', p.numero, p.etape, p.modifie_le, p.h);
    }
    for (const co of (await pool.query(`SELECT c.numero, c.type, c.statut, c.modifie_le, o.nom AS o, d.nom AS d FROM coordinations c JOIN etablissements o ON o.id = c.origine_id JOIN etablissements d ON d.id = c.destination_id
      WHERE (c.origine_id = $1 OR c.destination_id = $1) AND c.statut IN ('preparee', 'envoyee', 'acceptee', 'en_cours')`, [e.id])).rows) {
      add({ hospitalisation: 'hospitalisation_urgente', retour: 'retour_hospitalier', transfert_chsld: 'changement_milieu', transfert_hopital: 'hospitalisation_urgente' }[co.type], 'coordinations', co.numero, co.statut, co.modifie_le, co.o === e.nom ? co.d : co.o);
    }
    for (const d of (await pool.query(`SELECT numero, statut, provenance, modifie_le FROM demandes_hebergement WHERE etablissement_id = $1 AND statut NOT IN ('admise', 'refusee', 'annulee')`, [e.id])).rows) add('admission_permanente', 'demandes_hebergement', d.numero, d.statut, d.modifie_le, d.provenance);
    for (const i of (await pool.query(`SELECT i.numero, i.statut, i.modifie_le, COALESCE(o.nom, x.nom, i.partenaire_libre) AS p FROM interventions i LEFT JOIN organisations_secours o ON o.id = i.partenaire_organisation_id
      LEFT JOIN etablissements x ON x.id = i.partenaire_etablissement_id WHERE i.etablissement_id = $1 AND i.portee = 'externe' AND i.statut NOT IN ('realisee', 'confirmee', 'refusee', 'annulee', 'non_realisee')`, [e.id])).rows) add('services_externes', 'interventions', i.numero, i.statut, i.modifie_le, i.p);
  } else {
    for (const d of (await pool.query(`SELECT d.numero, d.statut, d.modifie_le, x.nom FROM demandes_hebergement d JOIN etablissements x ON x.id = d.etablissement_id WHERE d.hopital_id = $1 AND d.statut NOT IN ('admise', 'refusee', 'annulee')`, [e.id])).rows) add('admission_permanente', 'demandes_hebergement', d.numero, d.statut, d.modifie_le, d.nom);
    for (const co of (await pool.query(`SELECT c.numero, c.type, c.statut, c.modifie_le, o.nom AS o FROM coordinations c JOIN etablissements o ON o.id = c.origine_id
      WHERE c.destination_id = $1 AND c.type IN ('hospitalisation', 'transfert_hopital') AND c.statut IN ('envoyee', 'acceptee', 'en_cours')`, [e.id])).rows) add('hospitalisation_urgente', 'coordinations', co.numero, co.statut, co.modifie_le, co.o);
    for (const co of (await pool.query(`SELECT c.numero, c.statut, c.modifie_le, d.nom AS d FROM coordinations c JOIN etablissements d ON d.id = c.destination_id
      WHERE c.origine_id = $1 AND c.type = 'retour' AND c.statut IN ('preparee', 'envoyee', 'acceptee', 'en_cours')`, [e.id])).rows) add('retour_hospitalier', 'coordinations', co.numero, co.statut, co.modifie_le, co.d);
  }
  const parType = Object.fromEntries(TYPES_PARCOURS.map((t) => [t, L.filter((x) => x.type === t).length]));
  return { etablissement: e.nom, types: TYPES_PARCOURS, par_type: parType, parcours: L.sort((a, b) => new Date(b.depuis) - new Date(a.depuis)) };
}

/* ------------------------------------------------------------------ Vigilance et OG */
/** Alertes Vigilance : étape qui dépasse son délai, retard signalé (origine et destination). */
async function detecter(pool, etabId, ajouter, base) {
  const rows = (await pool.query(`SELECT * FROM trajectoires WHERE (origine_id = $1 OR destination_id = $1) AND statut = 'en_cours'`, [etabId])).rows;
  for (const t of rows) {
    const al = alerte(t); if (!al) continue;
    const retard = al.niveau === 'retard';
    ajouter({ ...base('trajectoire', t.id, t.numero, al.depuis || t.modifie_le), type: retard ? 'trajectoire_retard' : 'trajectoire_etape_depassee', niveau: retard ? 'modere' : 'faible',
      titre: retard ? `${t.numero} (${t.reference}) — retard signalé : ${al.motif}.` : `${t.numero} (${t.reference}) — étape « ${t.etape} » sans suite depuis ${al.heures} h.`,
      evenement: retard ? 'Retard signalé' : `Étape « ${t.etape} »`, seuil: { valeur_min: (al.limite_h || 0) * 60, regle: 'Délai indicatif par étape de la trajectoire.' },
      cause: { nature: 'fait', texte: retard ? 'Motif de retard consigné par un acteur de la trajectoire.' : 'Aucune étape suivante consignée dans le délai.' },
      action: `Relancer le responsable de l’étape suivante (${prochaine(t)?.responsable || '—'}) et consigner la réponse.` });
  }
}
/** OG : trajectoires en cours, regroupées par étape ; aucune identité. */
async function og(pool, u, etabId) {
  const e = await etabActeur(pool, u, etabId, K.SOIGNER);
  const rows = (await pool.query(`SELECT numero, etape, circuit, retard_motif FROM trajectoires WHERE (origine_id = $1 OR destination_id = $1) AND statut = 'en_cours' ORDER BY id`, [e.id])).rows;
  return rows.map((t) => `${t.numero} : ${t.etape}${t.circuit === 'mah' ? ' (MAH)' : ''}${t.retard_motif ? ` · retard ${t.retard_motif}` : ''}`);
}

module.exports = { TYPES, TYPES_PARCOURS, ETAPES, ETAPES_MAH, CIRCUIT, GENRES_MAH, MOTIFS_REFUS, MOTIFS_ANNULATION, MOTIFS_RETARD,
  genre, circuitDe, creer, lire, liste, options, ressourcesMah, agir, recevoirMah, vueParcours, detecter, og };
