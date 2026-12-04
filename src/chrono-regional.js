'use strict';
/**
 * Chrono régional (cahier n° 3 et addendum, 2 déc. 2026) : un NIVEAU de consultation du moteur Chrono existant (établissement, groupe,
 * réseau, région, province), jamais un second moteur. Lecture seule des tables existantes (lits, civières, NSA, demandes d'hébergement,
 * transports, préalertes, suivi des alertes, journal), agrégée par établissement en un petit nombre de requêtes (aucune boucle par patient).
 *
 * Permissions (contrôle côté serveur) :
 *  - gestionnaire du réseau : tous les niveaux ;
 *  - direction régionale : sa ou ses régions (utilisateur_directions) ;
 *  - direction ou coordination d'un établissement : sa région, si Chrono régional y est activé depuis SH (regions.chrono_regional),
 *    et son groupe ; AGRÉGÉ par défaut ; liste nominative seulement pour SES établissements.
 * Les petits effectifs NSA d'un autre établissement sont masqués (< 5). Une couverture partielle n'est jamais présentée comme complète :
 * nombre d'établissements connectés sur le total du périmètre. Une donnée ancienne est signalée, jamais lue comme « zéro patient ».
 * OG recommande avec ses données, leur date et ses limites ; aucune décision clinique, aucun transfert ni attribution automatique.
 */
const { ErreurHttp } = require('./db');
const { distanceKm } = require('./destinations');

const RESP = ['gestionnaire', 'direction_regionale', 'admin_etab', 'coordonnateur'];
const SEUIL_MASQUE = 5;
const ANCIEN_H = 12;          // aucune activité depuis 12 h : données anciennes
const NSA_LONG_J = 30;        // NSA prolongé
const CAUSES = ['absence_place', 'dossier_incomplet', 'validation_attente', 'evaluation_attente', 'transport_indisponible', 'transport_retarde',
  'chambre_non_preparee', 'ressources_indisponibles', 'communication_insuffisante', 'acceptation_attente', 'reception_non_confirmee', 'autre'];
// Délais potentiellement évitables (organisation) vs absence réelle de ressource : jamais une conclusion sur une personne
const EVITABLE = new Set(['dossier_incomplet', 'validation_attente', 'transport_retarde', 'chambre_non_preparee', 'communication_insuffisante', 'acceptation_attente', 'reception_non_confirmee']);
// Vrais pluriels (jamais « (s) ») : pl(n, 'civière libre', 'civières libres')
const pl = (n, un, plusieurs, fr = true) => `${n} ${(fr ? n <= 1 : n === 1) ? un : plusieurs}`;
const mediane = (xs) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); if (!s.length) return null; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };

/**
 * Réseau de partenaires (cahier Chrono du 3 déc. 2026) : établissements avec lesquels l'établissement a RÉELLEMENT échangé depuis 365 jours
 * (transferts, coordinations CHSLD ↔ hôpital, transports, demandes d'hébergement), dans la même province. Aucun registre parallèle.
 */
async function partenairesDe(pool, etabId) {
  const { filtreSql, provinceDe } = require('./province');
  const prov = await provinceDe(pool, etabId);
  return (await pool.query(`WITH x AS (
      SELECT CASE WHEN origine_id = $1 THEN destination_id ELSE origine_id END AS id FROM transferts WHERE (origine_id = $1 OR destination_id = $1) AND date_demande > now() - interval '365 days'
      UNION SELECT CASE WHEN origine_id = $1 THEN destination_id ELSE origine_id END FROM coordinations WHERE (origine_id = $1 OR destination_id = $1) AND cree_le > now() - interval '365 days'
      UNION SELECT CASE WHEN origine_id = $1 THEN destination_id ELSE origine_id END FROM demandes_transport WHERE (origine_id = $1 OR destination_id = $1) AND cree_le > now() - interval '365 days'
      UNION SELECT CASE WHEN etablissement_id = $1 THEN hopital_id ELSE etablissement_id END FROM demandes_hebergement WHERE (etablissement_id = $1 OR hopital_id = $1) AND cree_le > now() - interval '365 days')
    SELECT e.id FROM etablissements e JOIN x ON x.id = e.id WHERE e.actif AND e.id <> $1 AND ${filtreSql('e', 2)}`, [etabId, prov])).rows.map((r) => r.id);
}

/** Niveaux accessibles à l'utilisateur (sélecteur de l'espace Chrono). */
async function perimetres(pool, u) {
  if (!RESP.includes(u.role)) return { niveaux: [{ niveau: 'etablissement' }] };
  const niveaux = [{ niveau: 'etablissement' }];
  if (u.gestionnaire || u.role === 'gestionnaire') {
    const regs = (await pool.query(`SELECT r.id, r.code, r.nom, r.nom_en, r.pays, (SELECT count(*)::int FROM etablissements e WHERE e.region_id = r.id AND e.actif) AS n
      FROM regions r WHERE EXISTS (SELECT 1 FROM etablissements e WHERE e.region_id = r.id AND e.actif) ORDER BY r.code`)).rows;
    const provinces = [...new Set(regs.map((r) => r.code.split('-').slice(0, 2).join('-')))];
    const groupes = (await pool.query('SELECT g.id, g.code, g.nom FROM groupes_ressources g WHERE EXISTS (SELECT 1 FROM etablissements e WHERE e.groupe_id = g.id) ORDER BY g.nom')).rows;
    return { niveaux: [...niveaux, ...groupes.map((g) => ({ niveau: 'groupe', id: g.id, nom: g.nom })), ...regs.map((r) => ({ niveau: 'region', id: r.id, code: r.code, nom: r.nom, nom_en: r.nom_en, n: r.n })),
      ...provinces.map(province), { niveau: 'tout', nom: '*' }] };
  }
  if (u.role === 'direction_regionale') {
    const regs = (await pool.query(`SELECT DISTINCT r.id, r.code, r.nom, r.nom_en, r.chrono_provincial FROM utilisateur_directions ud JOIN directions_regionales d ON d.id = ud.direction_id AND d.actif
      JOIN regions r ON r.id = d.region_id WHERE ud.utilisateur_id = $1`, [u.id])).rows;
    return { niveaux: [...regs.map((r) => ({ niveau: 'region', id: r.id, code: r.code, nom: r.nom, nom_en: r.nom_en })), ...provincesDe(regs)] };
  }
  const regs = (await pool.query(`SELECT DISTINCT r.id, r.code, r.nom, r.nom_en, r.chrono_provincial FROM etablissements e JOIN regions r ON r.id = e.region_id
    WHERE e.id = ANY($1::int[]) AND r.chrono_regional`, [u.etabs || []])).rows;
  const groupes = (await pool.query(`SELECT DISTINCT g.id, g.nom FROM etablissements e JOIN groupes_ressources g ON g.id = e.groupe_id WHERE e.id = ANY($1::int[])`, [u.etabs || []])).rows;
  const reseaux = [];
  for (const id of (u.etabs || []).map(Number)) {
    const n = (await partenairesDe(pool, id)).length;
    if (n) reseaux.push({ niveau: 'reseau', id, nom: (await pool.query('SELECT nom FROM etablissements WHERE id = $1', [id])).rows[0]?.nom, n });
  }
  return { niveaux: [...niveaux, ...groupes.map((g) => ({ niveau: 'groupe', id: g.id, nom: g.nom })), ...reseaux, ...regs.map((r) => ({ niveau: 'region', id: r.id, code: r.code, nom: r.nom, nom_en: r.nom_en })), ...provincesDe(regs)] };
}
/** Niveau province : seulement si SH a activé « Chrono provincial » sur la région de l'utilisateur (case de la fiche région). */
const PROVINCES = { 'CA-QC': ['Québec', 'Quebec'], 'CA-ON': ['Ontario', 'Ontario'], 'CA-NB': ['Nouveau-Brunswick', 'New Brunswick'], 'CA-MB': ['Manitoba', 'Manitoba'] };
const province = (p) => ({ niveau: 'province', code: p, nom: PROVINCES[p]?.[0] || p, nom_en: PROVINCES[p]?.[1] || p });
function provincesDe(regs) {
  return [...new Set(regs.filter((r) => r.chrono_provincial).map((r) => r.code.split('-').slice(0, 2).join('-')))].map(province);
}

/** Établissements du périmètre demandé, après contrôle des droits. */
async function etablissementsDe(pool, u, q) {
  const niveaux = (await perimetres(pool, u)).niveaux;
  const niveau = String(q.niveau || '');
  // Mon établissement (cartes de l'accueil) : seulement un de SES établissements ; même moteur, même calcul
  if (niveau === 'etablissement') {
    const id = Number(q.id);
    if (!(u.etabs || []).map(Number).includes(id) && !(u.gestionnaire || u.role === 'gestionnaire')) throw new ErreurHttp(403, 'perimetre_interdit');
    const etabs = (await pool.query(`SELECT e.id, e.code, e.nom, e.ville, e.type_etablissement, e.latitude, e.longitude, e.region_id, e.groupe_id, e.module_actif,
        e.urgence_statut_declare AS urgence_statut FROM etablissements e WHERE e.actif AND e.id = $1`, [id])).rows;
    if (!etabs.length) throw new ErreurHttp(404, 'etab_introuvable');
    return { niveau: { niveau: 'etablissement', id, nom: etabs[0].nom }, etabs };
  }
  if (niveau === 'reseau') {
    const id = Number(q.id);
    const ok = niveaux.find((n) => n.niveau === 'reseau' && Number(n.id) === id);
    if (!ok) throw new ErreurHttp(403, 'perimetre_interdit');
    const ids = [id, ...(await partenairesDe(pool, id))];
    const etabs = (await pool.query(`SELECT e.id, e.code, e.nom, e.ville, e.type_etablissement, e.latitude, e.longitude, e.region_id, e.groupe_id, e.module_actif,
        e.urgence_statut_declare AS urgence_statut FROM etablissements e WHERE e.actif AND e.id = ANY($1::int[]) ORDER BY e.nom`, [ids])).rows;
    return { niveau: ok, etabs };
  }
  const ok = niveaux.find((n) => n.niveau === niveau && (niveau === 'tout' || (niveau === 'province' ? n.code === q.code : Number(n.id) === Number(q.id))));
  if (!ok || niveau === 'etablissement') throw new ErreurHttp(403, 'perimetre_interdit');
  const cond = niveau === 'region' ? ['e.region_id = $1', Number(q.id)] : niveau === 'groupe' ? ['e.groupe_id = $1', Number(q.id)]
    : niveau === 'province' ? ['(SELECT r.code FROM regions r WHERE r.id = e.region_id) LIKE $1', `${q.code}-%`] : ['true OR $1::int IS NULL', null];
  const etabs = (await pool.query(`SELECT e.id, e.code, e.nom, e.ville, e.type_etablissement, e.latitude, e.longitude, e.region_id, e.groupe_id, e.module_actif,
      e.urgence_statut_declare AS urgence_statut FROM etablissements e WHERE e.actif AND ${cond[0]} ORDER BY e.nom`, [cond[1]])).rows;
  return { niveau: ok, etabs };
}

/**
 * Calcul partagé (performance, §30) : les consultations simultanées d'un même périmètre avec la même visibilité (langue, établissements
 * de l'utilisateur, accès complet) partagent un seul calcul, conservé 20 s (CHRONO_REGIONAL_CACHE_S). Les permissions sont vérifiées
 * à chaque appel AVANT le cache ; la date de calcul (« maintenant ») reste affichée.
 */
const CACHES = new WeakMap();
let generation = 0;   // incrémentée à chaque écriture opérationnelle (src/flux.js) : un calcul antérieur n'est plus servi
function invalider() { generation += 1; }
async function vue(pool, u, q = {}) {
  const ttl = Number(process.env.CHRONO_REGIONAL_CACHE_S ?? 20) * 1000;
  const { etabs } = await etablissementsDe(pool, u, q);   // refus 403 avant toute lecture du cache
  if (!ttl || q.sansCache) return calculerVue(pool, u, q);
  const ids = new Set(etabs.map((e) => e.id)); const voitTout = !!(u.gestionnaire || u.role === 'gestionnaire');
  const cle = JSON.stringify([generation, q.niveau, q.id ?? null, q.code ?? null, u.langue === 'en' ? 'en' : 'fr', voitTout, voitTout ? [] : (u.etabs || []).map(Number).filter((i) => ids.has(i)).sort((x, y) => x - y)]);
  if (!CACHES.has(pool)) CACHES.set(pool, new Map());
  const c = CACHES.get(pool); const now = Date.now();
  for (const [k, x] of c) if (now - x.t > ttl) c.delete(k);
  let x = c.get(cle);
  if (!x) { x = { t: now, p: calculerVue(pool, u, q) }; c.set(cle, x); x.p.catch(() => c.delete(cle)); }
  const r = await x.p;
  return { ...r, partage: now - x.t > 0 || undefined };
}

async function calculerVue(pool, u, q = {}) {
  const t0 = Date.now();
  const { niveau, etabs } = await etablissementsDe(pool, u, q);
  const L = u.langue === 'en' ? 'en' : 'fr'; const T = (fr, en) => (L === 'en' ? en : fr);
  const ids = etabs.map((e) => e.id); const siens = new Set((u.etabs || []).map(Number));
  const voitTout = u.gestionnaire || u.role === 'gestionnaire';
  const parId = (rows) => new Map(rows.map((r) => [r.etablissement_id, r]));
  const [lits, civ, nsa, dh, trs, pre, alertes, activite] = await Promise.all([
    pool.query(`SELECT etablissement_id, count(*)::int total, count(*) FILTER (WHERE etat = 'libre')::int libres,
        count(*) FILTER (WHERE etat = 'libre' AND ${require('./confirmation-validite').confirmeeSql('lits')})::int confirmees,
        count(*) FILTER (WHERE etat = 'reserve')::int reservees, count(*) FILTER (WHERE etat = 'nettoyage')::int preparation,
        count(*) FILTER (WHERE etat = 'indispo')::int indisponibles, count(*) FILTER (WHERE etat = 'occupe')::int occupes, max(disponibilite_confirmee_le) AS confirme_le
      FROM lits WHERE actif AND etablissement_id = ANY($1) GROUP BY 1`, [ids]),
    pool.query(`SELECT etablissement_id, count(*)::int total, count(*) FILTER (WHERE etat = 'occupee')::int occupees, count(*) FILTER (WHERE etat = 'libre')::int libres
      FROM civieres WHERE actif AND etablissement_id = ANY($1) GROUP BY 1`, [ids]),
    pool.query(`SELECT etablissement_id, nsa_orientation, extract(epoch FROM now() - nsa_depuis) / 86400 AS jours FROM lits
      WHERE actif AND etat = 'occupe' AND nsa_depuis IS NOT NULL AND etablissement_id = ANY($1)`, [ids]),
    pool.query(`SELECT etablissement_id, count(*) FILTER (WHERE statut IN ('recue', 'documents_manquants', 'en_verification'))::int attente,
        count(*) FILTER (WHERE statut IN ('place_proposee', 'acceptee'))::int prevues, count(*) FILTER (WHERE statut = 'acceptee' AND modifie_le < now() - interval '48 hours')::int acceptees_bloquees,
        min(cree_le) FILTER (WHERE statut IN ('recue', 'documents_manquants', 'en_verification')) AS plus_ancienne
      FROM demandes_hebergement WHERE etablissement_id = ANY($1) GROUP BY 1`, [ids]),
    pool.query(`SELECT d.id, d.numero, d.statut, d.origine_id, d.destination_id, d.unite_id, d.cree_le, d.heure_souhaitee, d.affectee_ccs_le, un.numero AS unite
      FROM demandes_transport d LEFT JOIN unites_secours un ON un.id = d.unite_id
      WHERE (d.origine_id = ANY($1) OR d.destination_id = ANY($1)) AND d.statut IN ('a_valider', 'demandee', 'acceptee', 'en_route', 'pris_en_charge')`, [ids]),
    pool.query(`SELECT destination_id AS etablissement_id, count(*)::int n FROM prealertes WHERE destination_id = ANY($1) AND statut NOT IN ('cloturee', 'annulee', 'remplacee') GROUP BY 1`, [ids]),
    pool.query(`SELECT etablissement_id, count(*) FILTER (WHERE escalade_niveau = 0)::int vigilance, count(*) FILTER (WHERE escalade_niveau > 0)::int escalade,
        count(*) FILTER (WHERE escalade_niveau > 0 AND statut = 'ouverte')::int escalade_sans_action, min(cree_le) FILTER (WHERE escalade_niveau > 0 AND statut = 'ouverte') AS plus_ancienne
      FROM suivis_alertes WHERE etablissement_id = ANY($1) AND statut IN ('ouverte', 'accusee', 'en_action') GROUP BY 1`, [ids]).catch(() => ({ rows: [] })),
    // Fraîcheur : dernière trace d'activité réelle (journal, changement d'état d'un lit ou d'une civière, confirmation de disponibilité)
    pool.query(`SELECT etablissement_id, max(d) AS derniere FROM (
        SELECT etablissement_id, max(date) d FROM journal WHERE etablissement_id = ANY($1) AND date > now() - interval '30 days' GROUP BY 1
        UNION ALL SELECT etablissement_id, max(GREATEST(etat_depuis, disponibilite_confirmee_le)) FROM lits WHERE etablissement_id = ANY($1) GROUP BY 1
        UNION ALL SELECT etablissement_id, max(etat_depuis) FROM civieres WHERE etablissement_id = ANY($1) GROUP BY 1) x GROUP BY 1`, [ids]),
  ]);
  const mL = parId(lits.rows); const mC = parId(civ.rows); const mD = parId(dh.rows); const mP = parId(pre.rows); const mA = parId(alertes.rows); const mJ = parId(activite.rows);
  const maintenant = Date.now();
  const masque = (n, id) => (voitTout || siens.has(id) || n === 0 || n >= SEUIL_MASQUE ? n : { masque: true, libelle: `< ${SEUIL_MASQUE}` });
  const lignes = etabs.map((e) => {
    const l = mL.get(e.id) || {}; const c = mC.get(e.id) || {}; const d = mD.get(e.id) || {}; const a = mA.get(e.id) || {};
    const n = nsa.rows.filter((x) => x.etablissement_id === e.id); const jours = n.map((x) => Math.floor(Number(x.jours)));
    const tr = trs.rows.filter((x) => x.origine_id === e.id || x.destination_id === e.id);
    const derniere = mJ.get(e.id)?.derniere || null;
    const ancien = !derniere || maintenant - new Date(derniere).getTime() > ANCIEN_H * 3600000;
    return { id: e.id, code: e.code, nom: e.nom, ville: e.ville, type: e.type_etablissement, region_id: e.region_id, latitude: e.latitude, longitude: e.longitude, connecte: !!e.module_actif, sien: siens.has(e.id),
      fraicheur: { derniere_activite: derniere, ancienne: ancien, confirme_le: l.confirme_le || null },
      urgences: c.total ? { civieres: c.total, occupees: c.occupees, libres: c.libres, taux: Math.round((c.occupees / c.total) * 100), ambulances_attendues: mP.get(e.id)?.n || 0, statut_declare: e.urgence_statut || null } : null,
      lits: l.total ? { total: l.total, libres: l.libres, confirmees: l.confirmees, reservees: l.reservees, preparation: l.preparation, indisponibles: l.indisponibles, occupes: l.occupes } : null,
      nsa: n.length || e.type_etablissement === 'hopital' ? { patients: masque(n.length, e.id), attente_chsld: masque(n.filter((x) => x.nsa_orientation === 'chsld').length, e.id),
        attente_readaptation: masque(n.filter((x) => x.nsa_orientation === 'readaptation').length, e.id), attente_domicile: masque(n.filter((x) => x.nsa_orientation === 'domicile').length, e.id),
        mediane_j: voitTout || siens.has(e.id) || n.length >= SEUIL_MASQUE ? mediane(jours) : null, journees_cumulees: voitTout || siens.has(e.id) || n.length >= SEUIL_MASQUE ? jours.reduce((s, x) => s + x, 0) : null,
        prolonges: masque(jours.filter((x) => x >= NSA_LONG_J).length, e.id) } : null,
      hebergement: d.attente != null ? { demandes_attente: d.attente, admissions_prevues: d.prevues, admissions_bloquees: d.acceptees_bloquees } : null,
      transports: { en_attente: tr.filter((x) => ['a_valider', 'demandee'].includes(x.statut)).length, actifs: tr.filter((x) => ['en_route', 'pris_en_charge'].includes(x.statut)).length,
        non_affectes: tr.filter((x) => x.statut === 'demandee' && !x.unite_id).length },
      interventions: { vigilance: a.vigilance || 0, escalade: a.escalade || 0 } };
  });
  const somme = (f) => lignes.reduce((s, x) => s + (Number(f(x)) || 0), 0);
  const masqueTotal = (n) => (voitTout || n === 0 || n >= SEUIL_MASQUE ? n : { masque: true, libelle: `< ${SEUIL_MASQUE}` });
  const nombre = (x) => (typeof x === 'number' ? x : 0);
  const totaux = {
    etablissements: lignes.length, connectes: lignes.filter((x) => x.connecte).length, anciens: lignes.filter((x) => x.connecte && x.fraicheur.ancienne).length,
    hopitaux: lignes.filter((x) => x.type === 'hopital').length, chsld: lignes.filter((x) => x.type === 'chsld').length, autres: lignes.filter((x) => !['hopital', 'chsld'].includes(x.type)).length,
    transporteurs: (await pool.query(`SELECT count(DISTINCT o.id)::int n FROM organisations_secours o WHERE o.actif AND o.region_id = ANY($1)`, [[...new Set(etabs.map((e) => e.region_id).filter(Boolean))]])).rows[0].n,
    lits_hopital: somme((x) => (x.type === 'hopital' ? x.lits?.total : 0)), lits_hopital_libres: somme((x) => (x.type === 'hopital' ? x.lits?.libres : 0)),
    civieres_libres: somme((x) => x.urgences?.libres), civieres_occupees: somme((x) => x.urgences?.occupees), ambulances_attendues: somme((x) => x.urgences?.ambulances_attendues),
    // Totaux NSA calculés sur les vrais nombres (3 déc. 2026 : la somme des valeurs masquées donnait 0) ; le total n'est masqué que s'il est lui-même petit
    nsa: masqueTotal(nsa.rows.length), nsa_attente_chsld: masqueTotal(nsa.rows.filter((x) => x.nsa_orientation === 'chsld').length),
    places_chsld_libres: somme((x) => (x.type !== 'hopital' ? x.lits?.libres : 0)), places_reservees: somme((x) => (x.type !== 'hopital' ? x.lits?.reservees : 0)),
    chambres_preparation: somme((x) => (x.type !== 'hopital' ? x.lits?.preparation : 0)), admissions_prevues: somme((x) => x.hebergement?.admissions_prevues),
    transports_attente: somme((x) => x.transports.en_attente), transports_actifs: somme((x) => x.transports.actifs),
    vigilance: somme((x) => x.interventions.vigilance), escalade: somme((x) => x.interventions.escalade),
  };
  // Centre d'intervention régional : blocages détectés (une entrée par fait et par établissement, jamais de doublon)
  const interventions = [];
  const nomDe = new Map(etabs.map((e) => [e.id, e.nom]));
  const ajouter = (type, cause, etabIds, depuis, priorite, action, reco, sources) => interventions.push({ id: `${type}:${etabIds.join('-')}`, type, cause, evitable: EVITABLE.has(cause),
    etablissements: etabIds.map((i) => nomDe.get(i)), detecte_depuis: depuis, duree_min: depuis ? Math.round((maintenant - new Date(depuis).getTime()) / 60000) : null, priorite,
    responsable: T(`Coordination de ${nomDe.get(etabIds[0])}`, `${nomDe.get(etabIds[0])} coordination`), action_attendue: action, recommandation: reco, sources });
  const chsldLibres = lignes.filter((x) => x.type !== 'hopital' && x.lits?.libres > 0);
  for (const x of lignes) {
    if (x.connecte && x.fraicheur.ancienne) ajouter('donnees_anciennes', 'communication_insuffisante', [x.id], x.fraicheur.derniere_activite, 'moyenne',
      T('Vérifier la connexion ou actualiser les capacités ; l’absence de données n’est pas une absence de patients.', 'Check the connection or refresh capacity; missing data is not an absence of patients.'), null, ['journal']);
    const prolong = nombre(x.nsa?.prolonges);
    if (x.type === 'hopital' && prolong) {
      const proche = chsldLibres.map((c) => ({ c, km: distanceKm(x, c) })).filter((y) => y.km != null).sort((a, b) => a.km - b.km)[0];
      ajouter('nsa_prolonge', proche ? 'acceptation_attente' : 'absence_place', [x.id], null, 'haute', T(`Revoir les ${prolong} dossiers NSA de plus de ${NSA_LONG_J} jours`, `Review the ${prolong} ALC files over ${NSA_LONG_J} days`),
        proche ? T(`Places libres déclarées à ${proche.c.nom} (${proche.km} km) : ${proche.c.lits.libres}. Proposition selon les règles officielles de placement.`, `Declared free beds at ${proche.c.nom} (${proche.km} km): ${proche.c.lits.libres}. Offer according to official placement rules.`)
          : T('Aucune place libre déclarée dans le périmètre : élargir la recherche aux régions autorisées.', 'No declared free bed in scope: widen the search to authorised regions.'), ['lits.nsa_depuis', 'lits (CHSLD)']);
    }
    if (x.hebergement?.admissions_bloquees) ajouter('admission_non_realisee', 'transport_indisponible', [x.id], null, 'haute',
      T(`Admissions acceptées non réalisées depuis plus de 48 h : ${x.hebergement.admissions_bloquees}. Confirmer le transport et la date d’arrivée`, `Accepted admissions not completed after 48 h: ${x.hebergement.admissions_bloquees}. Confirm transport and arrival date`), null, ['demandes_hebergement']);
    const dAtt = mD.get(x.id);
    if (x.type !== 'hopital' && x.lits?.libres > 0 && dAtt?.attente && dAtt.plus_ancienne && maintenant - new Date(dAtt.plus_ancienne).getTime() > 86400000)
      ajouter('place_non_exploitee', 'validation_attente', [x.id], dAtt.plus_ancienne, 'moyenne', T('Places libres et demandes en attente : traiter la plus ancienne demande selon l’ordre officiel', 'Free beds and waiting requests: process the oldest request in the official order'), null, ['lits', 'demandes_hebergement']);
    const a = mA.get(x.id);
    if (a?.escalade_sans_action) ajouter('escalade_non_traitee', 'acceptation_attente', [x.id], a.plus_ancienne, 'haute', T('Escalade sans accusé de réception : désigner un responsable', 'Escalation not acknowledged: assign someone responsible'), null, ['suivis_alertes']);
    if (x.urgences && x.urgences.taux >= 90) {
      const alt = lignes.filter((y) => y.id !== x.id && y.urgences?.libres > 0 && !['saturation', 'delestage'].includes(y.urgences.statut_declare)).map((y) => ({ y, km: distanceKm(x, y) })).filter((z) => z.km != null).sort((p, r) => p.km - r.km).slice(0, 3);
      ajouter('urgence_saturee', 'ressources_indisponibles', [x.id], null, 'haute', T(`Urgence à ${x.urgences.taux} % (${pl(x.urgences.libres, 'civière libre', 'civières libres')}, ${pl(x.urgences.ambulances_attendues, 'ambulance annoncée', 'ambulances annoncées')})`, `ED at ${x.urgences.taux}% (${pl(x.urgences.libres, 'free stretcher', 'free stretchers', false)}, ${pl(x.urgences.ambulances_attendues, 'ambulance announced', 'ambulances announced', false)})`),
        alt.length ? T(`Urgences avec civières libres à proximité : ${alt.map((z) => `${z.y.nom} (${z.km} km, ${z.y.urgences.libres})`).join(' ; ')}. Les règles de destination ambulancière et les décisions cliniques s’appliquent.`, `Nearby EDs with free stretchers: ${alt.map((z) => `${z.y.nom} (${z.km} km, ${z.y.urgences.libres})`).join('; ')}. Ambulance destination rules and clinical decisions apply.`) : null, ['civieres', 'prealertes']);
    }
  }
  for (const d of trs.rows) {
    const age = maintenant - new Date(d.cree_le).getTime(); const retard = d.heure_souhaitee && ['demandee', 'acceptee'].includes(d.statut) && maintenant - new Date(d.heure_souhaitee).getTime() > 30 * 60000;
    if (d.statut === 'demandee' && !d.unite_id && age > 30 * 60000) ajouter('transport_non_affecte', 'transport_indisponible', [d.origine_id].filter((i) => ids.includes(i)).length ? [d.origine_id] : [d.destination_id], d.cree_le, 'moyenne', T(`Transport ${d.numero} sans véhicule affecté`, `Transport ${d.numero} with no vehicle assigned`), T('Le CCS ou le transporteur habilité affecte le véhicule.', 'Dispatch or the authorised carrier assigns the vehicle.'), ['demandes_transport']);
    else if (retard) ajouter('transport_retard', 'transport_retarde', [d.origine_id].filter((i) => ids.includes(i)).length ? [d.origine_id] : [d.destination_id], d.heure_souhaitee, 'moyenne', T(`Transport ${d.numero} en retard sur l’heure prévue`, `Transport ${d.numero} late against its planned time`), null, ['demandes_transport']);
  }
  const nomEtab = new Map(etabs.map((e) => [e.id, e.nom]));
  const transports = trs.rows.map((d) => ({ id: d.id, numero: d.numero, statut: d.statut, origine: nomEtab.get(d.origine_id) || '—', destination: nomEtab.get(d.destination_id) || '—',
    unite: d.unite || null, attente_min: Math.round((maintenant - new Date(d.cree_le).getTime()) / 60000), heure_souhaitee: d.heure_souhaitee,
    retard: !!(d.heure_souhaitee && ['demandee', 'acceptee'].includes(d.statut) && maintenant - new Date(d.heure_souhaitee).getTime() > 30 * 60000),
    non_affecte: d.statut === 'demandee' && !d.unite_id })).sort((a, b) => Number(b.retard) - Number(a.retard) || b.attente_min - a.attente_min).slice(0, 200);
  const unique = [...new Map(interventions.map((i) => [i.id, i])).values()];
  const causes = Object.fromEntries(CAUSES.map((c) => [c, unique.filter((i) => i.cause === c).length]));
  // Correspondance NSA ↔ places : agrégée (aucun nom) ; la proposition reste aux responsables du placement
  const correspondances = lignes.filter((x) => x.type === 'hopital' && nombre(x.nsa?.attente_chsld) > 0).map((x) => {
    const pl = chsldLibres.map((c) => ({ id: c.id, nom: c.nom, libres: c.lits.libres, confirmees: c.lits.confirmees, km: distanceKm(x, c) })).filter((y) => y.km != null).sort((a, b) => a.km - b.km).slice(0, 3);
    return { hopital: x.nom, hopital_id: x.id, nsa_attente_chsld: x.nsa.attente_chsld, places: pl };
  });
  // Annuaire opérationnel (cahier du 3 déc. 2026) : distance à vol d'oiseau et temps ESTIMÉ depuis l'établissement de référence
  // (le premier établissement de l'utilisateur dans le périmètre), niveau de pression ; jamais présentés comme un itinéraire vérifié.
  const ref = lignes.find((x) => siens.has(x.id)) || null;
  for (const x of lignes) {
    const km = ref && x.id !== ref.id ? distanceKm(ref, x) : null;
    x.distance_km = km; x.minutes_estimees = km == null ? null : Math.round((km / 70) * 60 + 5);
    const occ = x.lits?.total ? (x.lits.occupes + x.lits.reservees) / x.lits.total : null;
    // Hébergement : un établissement plein est normal (séjour) ; la pression ne monte que si aucune place n'est libre ET des demandes attendent
    if (x.type !== 'hopital') x.pression = !x.lits ? 'inconnue' : x.lits.libres === 0 && x.hebergement?.demandes_attente ? 'orange' : x.lits.libres === 0 ? 'jaune' : 'vert';
    else {
      const taux = x.urgences ? x.urgences.taux / 100 : occ;
      x.pression = taux == null ? 'inconnue' : taux >= 0.9 ? 'rouge' : taux >= 0.8 ? 'orange' : taux >= 0.65 ? 'jaune' : 'vert';
    }
  }
  const regionsIds = [...new Set(etabs.map((e) => e.region_id).filter(Boolean))];
  const organisations = (await pool.query(`SELECT o.id, o.nom, o.type, o.profils, r.nom AS region,
      count(u.id) FILTER (WHERE u.actif)::int AS vehicules,
      count(u.id) FILTER (WHERE u.actif AND COALESCE(ev.etat, 'disponible') = 'disponible')::int AS disponibles,
      count(u.id) FILTER (WHERE u.actif AND ev.etat IN ('en_route', 'transport_hopital', 'sur_place', 'affecte', 'en_mission'))::int AS en_mission,
      count(u.id) FILTER (WHERE u.actif AND ev.etat IN ('immobilise', 'hors_service', 'a_l_hopital', 'remise'))::int AS immobilises,
      max(ev.modifie_le) AS actualise_le
    FROM organisations_secours o LEFT JOIN regions r ON r.id = o.region_id LEFT JOIN unites_secours u ON u.organisation_id = o.id LEFT JOIN etats_vehicules ev ON ev.unite_id = u.id
    WHERE o.actif AND o.region_id = ANY($1) GROUP BY o.id, r.nom ORDER BY o.type, o.nom`, [regionsIds])).rows;
  // Prévisions (2, 6, 12, 24 h, 7 jours) : libres actuels + sorties PRÉVUES enregistrées − admissions prévues ; une estimation explicable
  const sorties = (await pool.query(`SELECT e.type_etablissement = 'hopital' AS hop, h,
      count(l.id) FILTER (WHERE l.etat = 'occupe' AND l.sortie_prevue <= now() + make_interval(hours => h))::int AS sorties
    FROM unnest(ARRAY[2, 6, 12, 24, 168]) h CROSS JOIN lits l JOIN etablissements e ON e.id = l.etablissement_id
    WHERE l.actif AND l.etablissement_id = ANY($1) GROUP BY 1, 2`, [ids])).rows;
  const prevue = (hop, h) => sorties.find((x) => x.hop === hop && x.h === h)?.sorties || 0;
  const previsions = { source: T('Sorties prévues saisies dans Arrimo, admissions acceptées et ambulances annoncées ; estimation, pas une garantie.', 'Planned discharges entered in Arrimo, accepted admissions and announced ambulances; an estimate, not a guarantee.'),
    horizons: [2, 6, 12, 24, 168].map((hh) => ({ heures: hh,
      lits_hopital_libres: Math.max(0, totaux.lits_hopital_libres + prevue(true, hh) - (hh <= 2 ? totaux.ambulances_attendues : 0)), sorties_hopital: prevue(true, hh),
      places_libres: Math.max(0, totaux.places_chsld_libres + prevue(false, hh) - totaux.admissions_prevues), sorties_hebergement: prevue(false, hh) })),
    risque: lignes.filter((x) => x.pression === 'rouge').map((x) => x.nom) };
  return { maintenant: new Date(maintenant).toISOString(), niveau, reference: ref ? { id: ref.id, nom: ref.nom } : null, organisations, previsions, couverture: { connectes: totaux.connectes, total: totaux.etablissements,
      note: T(`Couverture : ${totaux.connectes} établissements connectés sur ${totaux.etablissements} dans ce périmètre. Les chiffres ne couvrent que les établissements connectés.`,
        `Coverage: ${totaux.connectes} connected facilities out of ${totaux.etablissements} in this scope. Figures cover connected facilities only.`) },
    totaux, etablissements: lignes, interventions: unique.sort((a, b) => (a.priorite === 'haute' ? 0 : 1) - (b.priorite === 'haute' ? 0 : 1)), causes, correspondances, transports,
    mesure_ms: Date.now() - t0 };
}

/** Liste nominative NSA (paginée) : seulement les établissements de l'utilisateur ; jamais la région entière. */
async function nsaNominatif(pool, u, q = {}) {
  const { etabs } = await etablissementsDe(pool, u, q);
  const permis = etabs.map((e) => e.id).filter((id) => (u.etabs || []).map(Number).includes(id));
  if (!permis.length) return { lignes: [], total: 0, page: 1, note: 'acces_nominatif_limite' };
  const page = Math.max(1, Number(q.page) || 1); const par = 50;
  const total = (await pool.query(`SELECT count(*)::int n FROM lits WHERE actif AND etat = 'occupe' AND nsa_depuis IS NOT NULL AND etablissement_id = ANY($1)`, [permis])).rows[0].n;
  const lignes = (await pool.query(`SELECT l.patient_ref AS reference, e.nom AS hopital, un.nom AS unite, l.code AS lit, l.nsa_depuis, l.nsa_orientation,
      floor(extract(epoch FROM now() - l.nsa_depuis) / 86400)::int AS jours,
      (SELECT dh.numero || ' · ' || dh.statut FROM demandes_hebergement dh WHERE dh.hopital_lit_id = l.id ORDER BY dh.id DESC LIMIT 1) AS demande
    FROM lits l JOIN etablissements e ON e.id = l.etablissement_id LEFT JOIN unites un ON un.id = l.unite_id
    WHERE l.actif AND l.etat = 'occupe' AND l.nsa_depuis IS NOT NULL AND l.etablissement_id = ANY($1) ORDER BY l.nsa_depuis LIMIT $2 OFFSET $3`, [permis, par, (page - 1) * par])).rows;
  return { lignes, total, page, pages: Math.ceil(total / par) };
}

/** Toutes les heures : instantané agrégé du jour pour chaque région active (un par jour, mis à jour) ; base des rapports et tendances. */
async function instantanes(pool) {
  const regs = (await pool.query(`SELECT r.id FROM regions r WHERE EXISTS (SELECT 1 FROM etablissements e WHERE e.region_id = r.id AND e.actif AND e.module_actif)`)).rows;
  const sys = { id: null, role: 'gestionnaire', gestionnaire: true, etabs: [], langue: 'fr' };
  let n = 0;
  for (const r of regs) {
    const v = await vue(pool, sys, { niveau: 'region', id: r.id }).catch(() => null); if (!v) continue;
    await pool.query(`INSERT INTO chrono_regional_instantanes (region_id, jour, totaux, causes, interventions) VALUES ($1, (now() AT TIME ZONE 'America/Toronto')::date, $2, $3, $4)
      ON CONFLICT (region_id, jour) DO UPDATE SET totaux = EXCLUDED.totaux, causes = EXCLUDED.causes, interventions = EXCLUDED.interventions, maj_le = now()`,
    [r.id, JSON.stringify(v.totaux), JSON.stringify(v.causes), v.interventions.length]); n += 1;
  }
  return n;
}

/**
 * Rapport régional (quotidien, hebdomadaire, mensuel, trimestriel ou personnalisé) : situation actuelle + tendance des instantanés de la
 * période (premier, dernier, moyenne). Chiffres mesurés seulement ; aucune estimation de gain présentée comme mesurée. Région seulement.
 */
async function rapport(pool, u, q = {}) {
  const { niveau } = await etablissementsDe(pool, u, q);
  if (niveau.niveau !== 'region') throw new ErreurHttp(400, 'parametre_invalide', { nom: 'niveau' });
  const jours = { quotidien: 1, hebdomadaire: 7, mensuel: 30, trimestriel: 91 }[q.periode] || Math.min(Math.max(Number(q.jours) || 7, 1), 366);
  const actuel = await vue(pool, u, q);
  const serie = (await pool.query(`SELECT jour, totaux, causes, interventions FROM chrono_regional_instantanes WHERE region_id = $1 AND jour > (now() AT TIME ZONE 'America/Toronto')::date - $2::int ORDER BY jour`, [niveau.id, jours])).rows;
  const cles = ['nsa', 'nsa_attente_chsld', 'civieres_occupees', 'civieres_libres', 'lits_hopital_libres', 'places_chsld_libres', 'admissions_prevues', 'transports_attente', 'escalade'];
  const tendance = Object.fromEntries(cles.map((k) => { const v = serie.map((s) => Number(s.totaux?.[k]) || 0);
    return [k, v.length ? { premier: v[0], dernier: v[v.length - 1], moyenne: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10, mesures: v.length } : null]; }));
  let avant_apres = null;
  if (q.reference && /^\d{4}-\d{2}-\d{2}$/.test(String(q.reference))) {
    const tous = (await pool.query('SELECT jour::text AS jour, totaux FROM chrono_regional_instantanes WHERE region_id = $1 ORDER BY jour', [niveau.id])).rows;
    const moy = (rows, k) => (rows.length ? Math.round((rows.reduce((s, r) => s + (Number(r.totaux?.[k]) || 0), 0) / rows.length) * 10) / 10 : null);
    const av = tous.filter((r) => r.jour < q.reference); const ap = tous.filter((r) => r.jour >= q.reference);
    avant_apres = { reference: q.reference, jours_avant: av.length, jours_apres: ap.length,
      indicateurs: Object.fromEntries(cles.map((k) => { const a = moy(av, k); const b = moy(ap, k); return [k, { avant: a, apres: b, ecart: a != null && b != null ? Math.round((b - a) * 10) / 10 : null }]; })),
      note: u.langue === 'en' ? 'Averages of measured daily snapshots before and after the reference date. Not a causal estimate.' : 'Moyennes des instantanés quotidiens mesurés avant et après la date de référence. Ce n’est pas une estimation de causalité.' };
  }
  return { avant_apres, periode: q.periode || 'personnalise', jours, genere_le: new Date().toISOString(), niveau, couverture: actuel.couverture, totaux: actuel.totaux, causes: actuel.causes,
    interventions: actuel.interventions, tendance, serie: serie.map((s) => ({ jour: s.jour, interventions: s.interventions, nsa: s.totaux?.nsa, escalade: s.totaux?.escalade })),
    note: u.langue === 'en' ? 'Measured figures only (daily snapshots of connected facilities). Estimated gains are never shown as measured.' : 'Chiffres mesurés seulement (instantanés quotidiens des établissements connectés). Un gain estimé n’est jamais présenté comme mesuré.' };
}

/** Exploration d'un établissement du périmètre (province → région → établissement → service) : lits par service, agrégés, sans patient. */
async function detailEtablissement(pool, u, etabId, q = {}) {
  const { etabs } = await etablissementsDe(pool, u, q);
  if (!etabs.some((e) => Number(e.id) === Number(etabId))) throw new ErreurHttp(403, 'perimetre_interdit');
  const services = (await pool.query(`SELECT t.code, CASE WHEN $2 = 'en' THEN COALESCE(t.nom_en, t.nom) ELSE t.nom END AS nom, count(*)::int total, count(*) FILTER (WHERE l.etat = 'libre')::int libres,
      count(*) FILTER (WHERE l.etat = 'occupe')::int occupes, count(*) FILTER (WHERE l.etat = 'reserve')::int reserves,
      count(*) FILTER (WHERE l.etat IN ('nettoyage', 'indispo'))::int indisponibles, count(*) FILTER (WHERE l.nsa_depuis IS NOT NULL)::int nsa
    FROM lits l JOIN types_unite t ON t.id = l.type_id WHERE l.actif AND l.etablissement_id = $1 GROUP BY t.code, t.nom, t.nom_en, t.ordre ORDER BY t.ordre, t.nom`, [etabId, u.langue === 'en' ? 'en' : 'fr'])).rows;
  const siens = new Set((u.etabs || []).map(Number)); const voitTout = u.gestionnaire || u.role === 'gestionnaire';
  // Petits effectifs NSA masqués hors de ses établissements (même règle que la vue régionale)
  for (const s of services) if (!voitTout && !siens.has(Number(etabId)) && s.nsa > 0 && s.nsa < SEUIL_MASQUE) s.nsa = { masque: true, libelle: `< ${SEUIL_MASQUE}` };
  return { etablissement_id: Number(etabId), services };
}

/**
 * Recherche de capacité (cahier du 3 déc. 2026) : lits ou places LIBRES d'un type donné dans le périmètre autorisé, avec la distance,
 * le temps estimé, l'heure de libération et la fraîcheur de la confirmation. Une disponibilité non confirmée depuis 24 h n'est jamais
 * présentée comme garantie. Aucune réservation ni attribution : la demande suit les procédures officielles.
 */
async function rechercherCapacite(pool, u, q = {}) {
  const { etabs } = await etablissementsDe(pool, u, q);
  const ids = etabs.map((e) => e.id); const siens = new Set((u.etabs || []).map(Number));
  const ref = etabs.find((e) => siens.has(e.id)) || null;
  const types = (await pool.query(`SELECT DISTINCT t.code, t.nom, t.nom_en, t.ordre FROM lits l JOIN types_unite t ON t.id = l.type_id WHERE l.actif AND l.etablissement_id = ANY($1) ORDER BY t.ordre`, [ids])).rows;
  const type = String(q.type || '');
  if (!type) return { types, resultats: [] };
  const rows = (await pool.query(`SELECT l.etablissement_id, count(*)::int libres, count(*) FILTER (WHERE ${require('./confirmation-validite').confirmeeSql('l')})::int confirmees,
      min(l.etat_depuis) AS libre_depuis, max(l.disponibilite_confirmee_le) AS confirme_le
    FROM lits l JOIN types_unite t ON t.id = l.type_id WHERE l.actif AND l.etat = 'libre' AND t.code = $2 AND l.etablissement_id = ANY($1) GROUP BY 1`, [ids, type])).rows;
  const bientot = (await pool.query(`SELECT l.etablissement_id, min(l.sortie_prevue) AS prochaine FROM lits l JOIN types_unite t ON t.id = l.type_id
    WHERE l.actif AND l.etat = 'occupe' AND l.sortie_prevue > now() AND t.code = $2 AND l.etablissement_id = ANY($1) GROUP BY 1`, [ids, type])).rows;
  const parEtab = new Map(etabs.map((e) => [e.id, e]));
  const resultats = [...new Set([...rows.map((r) => r.etablissement_id), ...bientot.map((r) => r.etablissement_id)])].map((id) => {
    const e = parEtab.get(id); const r = rows.find((x) => x.etablissement_id === id) || {}; const b = bientot.find((x) => x.etablissement_id === id);
    const km = ref && ref.id !== id ? distanceKm(ref, e) : null;
    return { id, nom: e.nom, type: e.type_etablissement, ville: e.ville, libres: r.libres || 0, confirmees: r.confirmees || 0, garantie: false,
      fraicheur: r.confirmees > 0 ? 'confirmee_24h' : r.confirme_le ? 'ancienne' : 'non_confirmee',   // clé historique : « confirmation encore valide » (durée de l'établissement)
      libre_depuis: r.libre_depuis || null, prochaine_liberation: b?.prochaine || null, distance_km: km, minutes_estimees: km == null ? null : Math.round((km / 70) * 60 + 5),
      validation: 'demande_a_transmettre' };
  }).sort((a, b) => (b.libres > 0) - (a.libres > 0) || (a.distance_km ?? 9999) - (b.distance_km ?? 9999));
  return { types, type, reference: ref ? { id: ref.id, nom: ref.nom } : null, resultats,
    note: u.langue === 'en' ? 'Declared availability, not a reservation. Distances and times are straight-line estimates. Send the request through the official procedure.'
      : 'Disponibilité déclarée, pas une réservation. Distances et temps : estimations à vol d’oiseau. Transmettre la demande selon la procédure officielle.' };
}

/**
 * Cartes « Chrono — Intelligence territoriale » de l'accueil (cahier du 3 déc. 2026) : un résumé par périmètre, calculé par le MÊME moteur
 * (vue, en cache partagé). Un périmètre non activé est signalé comme tel, jamais rempli de chiffres inventés.
 */
async function accueil(pool, u, etabId) {
  const id = Number(etabId);
  if (!Number.isSafeInteger(id) || id < 1) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'etablissement_id' });
  if (!(u.etabs || []).map(Number).includes(id) && !(u.gestionnaire || u.role === 'gestionnaire')) throw new ErreurHttp(403, 'etab_interdit');
  const autorise = RESP.includes(u.role);
  const niveaux = autorise ? (await perimetres(pool, u)).niveaux : [];
  const e = (await pool.query(`SELECT e.nom, e.groupe_id, e.region_id, r.code AS region_code, r.chrono_regional, r.chrono_provincial FROM etablissements e LEFT JOIN regions r ON r.id = e.region_id WHERE e.id = $1`, [id])).rows[0] || {};
  const prov = e.region_code ? e.region_code.split('-').slice(0, 2).join('-') : null;
  const choix = {
    etablissement: { niveau: 'etablissement', id, nom: e.nom },
    groupe: niveaux.find((n) => n.niveau === 'groupe' && Number(n.id) === Number(e.groupe_id)) || null,
    reseau: niveaux.find((n) => n.niveau === 'reseau' && Number(n.id) === id) || null,
    region: niveaux.find((n) => n.niveau === 'region' && Number(n.id) === Number(e.region_id)) || null,
    province: niveaux.find((n) => n.niveau === 'province' && n.code === prov) || null,
  };
  const raison = (k) => (!autorise ? 'role' : k === 'groupe' ? (e.groupe_id ? 'role' : 'aucun_groupe') : k === 'reseau' ? 'aucun_partenaire'
    : k === 'region' ? (e.chrono_regional ? 'role' : 'non_active') : k === 'province' ? (e.chrono_provincial ? 'role' : 'non_active') : null);
  const cartes = await Promise.all(Object.entries(choix).map(async ([k, n]) => {
    if (!n) return { perimetre: k, actif: false, raison: raison(k) };
    try {
      const v = await vue(pool, u, { niveau: n.niveau, id: n.id, code: n.code });
      const t = v.totaux; const regions = new Set(v.etablissements.map((x) => x.region_id).filter(Boolean)).size;
      return { perimetre: k, actif: true, cible: { niveau: n.niveau, id: n.id ?? null, code: n.code ?? null, nom: n.nom ?? null },
        totaux: { etablissements: t.etablissements, connectes: t.connectes, anciens: t.anciens, hopitaux: t.hopitaux, chsld: t.chsld, autres: t.autres, transporteurs: t.transporteurs,
          lits_hopital_libres: t.lits_hopital_libres, places_chsld_libres: t.places_chsld_libres, places_reservees: t.places_reservees, chambres_preparation: t.chambres_preparation,
          civieres_libres: t.civieres_libres, civieres_occupees: t.civieres_occupees, ambulances_attendues: t.ambulances_attendues, nsa: t.nsa, admissions_prevues: t.admissions_prevues,
          transports_attente: t.transports_attente, transports_actifs: t.transports_actifs, vigilance: t.vigilance, escalade: t.escalade, regions },
        interventions: (v.interventions || []).length, recommandation: (v.interventions || []).find((x) => x.recommandation)?.recommandation || null, calcule_le: v.maintenant };
    } catch (err) { return { perimetre: k, actif: false, raison: err.statut === 403 ? 'role' : 'indisponible' }; }
  }));
  return { etablissement_id: id, cartes };
}

function brancher(api, pool, route) {
  api.get('/chrono/regional/capacites', route((req) => rechercherCapacite(pool, req.utilisateur, req.query)));
  api.get('/chrono/regional/accueil', route((req) => accueil(pool, req.utilisateur, req.query.etablissement_id)));
  api.get('/chrono/regional/etablissement/:id', route((req) => detailEtablissement(pool, req.utilisateur, Number(req.params.id), req.query)));
  api.get('/chrono/regional/rapport', route((req) => rapport(pool, req.utilisateur, req.query)));
  api.get('/chrono/regional/perimetres', route((req) => perimetres(pool, req.utilisateur)));
  api.get('/chrono/regional', route((req) => vue(pool, req.utilisateur, req.query)));
  api.get('/chrono/regional/nsa', route((req) => nsaNominatif(pool, req.utilisateur, req.query)));
}
module.exports = { invalider, rechercherCapacite, accueil, partenairesDe, perimetres, vue, nsaNominatif, instantanes, rapport, detailEtablissement, brancher, CAUSES };
