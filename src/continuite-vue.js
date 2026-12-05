'use strict';
/**
 * Continuité des soins — lectures transversales (cahier ultime du 4 déc. 2026, §5, §6, §8, §17, §18, §19, §21, §25).
 * Aucune copie de données : tout est lu dans les moteurs existants (résidents, tâches, parcours, interventions, incidents, événements).
 * - Résidents 360° : statut de présence avec niveau (confirmé, déclaré, prévisionnel, inconnu), source et heure de mise à jour.
 * - Ma journée : selon le métier (rôle et profil) ; l'entretien ne voit jamais d'information clinique ni de nom.
 * - Tableau de bord par type de milieu (RPA, CHSLD, RI/RTF simplifié, MDA) ; direction de groupe : établissements autorisés seulement.
 * - Relève : synthèse de transmission (numéros et références, jamais un texte libre).
 * - Vigilance : détections propres à la continuité, versées dans le moteur de suivi des alertes existant (dédoublonnage, accusé,
 *   escalade, résolution) — un seul moteur.
 * - Chrono : durées tirées du journal d'événements (heure réelle, heure de saisie, source, niveau) — un seul moteur.
 * - OG : réponses à partir des données autorisées, avec les sources ; jamais d'invention, jamais de diagnostic.
 * - Indicateurs de valeur : mesures réelles ; ce qui n'est pas mesurable automatiquement est indiqué « à mesurer sur le terrain ».
 */
const { ErreurHttp } = require('./db');
const K = require('./continuite-commun');
const TE = require('./types-etablissement');

const ABSENCES = ['absence_temporaire', 'en_transport', 'aux_urgences', 'hospitalise', 'localisation_non_confirmee', 'retour_annonce', 'retour_preparation'];
/** Présence affichée : la valeur enregistrée, sinon déduite du statut historique (niveau « confirmé » par le moteur des places). */
function presenceDe(r) {
  if (r.presence && !(r.presence === 'present' && ['hospitalise', 'absent'].includes(r.statut))) return { presence: r.presence, niveau: r.presence_niveau || 'confirme', source: r.presence_source, maj_le: r.presence_maj_le };
  const p = { present: 'present', absent: 'absence_temporaire', hospitalise: 'hospitalise', transfert_en_cours: 'transfert_preparation', sorti: 'sortie_definitive',
    transfere: 'sortie_definitive', preadmission: null, retour_a_reintegrer: 'de_retour' }[r.statut];
  return { presence: p ?? null, niveau: p ? 'confirme' : 'inconnu', source: 'statut du dossier', maj_le: r.modifie_le };
}
const parametres = (db, etabId) => require('./taches').lireParametres(db, etabId, 'continuite');

/* ---------------------------------------------------------------- Résidents 360° */
async function residents(pool, u, q = {}) {
  const e = await K.etabMilieu(pool, u, q.etablissement_id, { roles: K.SOIGNER });
  const ident = K.identiteAutorisee();
  const rows = (await pool.query(`SELECT r.id, r.reference, r.statut, r.presence, r.presence_niveau, r.presence_source, r.presence_maj_le, r.modifie_le, l.code AS chambre,
      ${ident ? 'r.prenom, r.nom' : 'NULL AS prenom, NULL AS nom'},
      (SELECT json_build_object('id', p.id, 'numero', p.numero, 'etape', p.etape) FROM parcours_hospitaliers p WHERE p.resident_id = r.id AND p.statut = 'ouvert') AS parcours,
      (SELECT count(*)::int FROM interventions i WHERE i.resident_id = r.id AND i.statut IN ('demandee', 'transmise', 'recue', 'acceptee', 'planifiee', 'en_cours', 'realisee', 'reportee', 'non_realisee')) AS interventions,
      (SELECT min(i.prevue_le) FROM interventions i WHERE i.resident_id = r.id AND i.statut IN ('acceptee', 'planifiee') AND i.prevue_le > now()) AS prochaine_intervention,
      (SELECT count(*)::int FROM taches_etab t WHERE t.resident_id = r.id AND t.statut IN ('a_faire', 'en_cours')) AS taches,
      (SELECT count(*)::int FROM incidents x WHERE x.resident_id = r.id AND x.statut <> 'clos') AS incidents
    FROM residents r LEFT JOIN lits l ON l.id = r.lit_id WHERE r.etablissement_id = $1 AND r.statut NOT IN ('sorti', 'transfere')
      AND ($2::text IS NULL OR r.reference ILIKE $2 ${ident ? 'OR r.nom ILIKE $2 OR r.prenom ILIKE $2' : ''}) ORDER BY ${ident ? 'r.nom, r.prenom' : 'r.reference'} LIMIT 500`,
  [e.id, q.q ? `%${String(q.q).slice(0, 60)}%` : null])).rows.map((r) => ({ ...r, ...presenceDe(r) }));
  const n = (f) => rows.filter(f).length;
  return { residents: rows, compteurs: { total: rows.length, presents: n((r) => ['present', 'de_retour', 'suivi_post_hospitalisation'].includes(r.presence)),
    absents: n((r) => ABSENCES.includes(r.presence)), hospitalises_confirmes: n((r) => r.presence === 'hospitalise' && r.niveau === 'confirme'),
    hospitalises_declares: n((r) => ['hospitalise', 'aux_urgences'].includes(r.presence) && r.niveau !== 'confirme'), localisation_non_confirmee: n((r) => r.presence === 'localisation_non_confirmee'),
    retours_prevus: n((r) => ['retour_annonce', 'retour_preparation'].includes(r.presence)), suivi_post: n((r) => r.presence === 'suivi_post_hospitalisation') },
  rappel: u.langue === 'en' ? 'An absence never makes the room available: the place is kept until the resident has left permanently.' : 'Une absence ne rend jamais la chambre disponible : la place reste conservée tant que le résident n’est pas sorti définitivement.' };
}
/** Fiche 360° : point d'entrée vers les modules autorisés (fiche existante + parcours, interventions, incidents, tâches, événements). */
async function resident360(pool, u, id) {
  const fiche = await require('./chsld').ficheResident(pool, u, K.entier(id));
  const rid = fiche.resident.id;
  await K.etabMilieu(pool, u, fiche.resident.etablissement_id, { roles: K.SOIGNER });
  const [parcours, interventions, incidents, evenements] = await Promise.all([
    pool.query(`SELECT p.id, p.numero, p.etape, p.statut, p.cree_le, p.clos_le, COALESCE(h.nom, p.hopital_libre) AS hopital FROM parcours_hospitaliers p LEFT JOIN etablissements h ON h.id = p.hopital_id WHERE p.resident_id = $1 ORDER BY p.cree_le DESC LIMIT 20`, [rid]),
    pool.query(`SELECT id, numero, titre, statut, portee, prevue_le, echeance FROM interventions WHERE resident_id = $1 ORDER BY (statut IN ('confirmee', 'annulee', 'refusee')), prevue_le NULLS LAST LIMIT 50`, [rid]),
    pool.query(`SELECT id, numero, type, statut, urgent, signale_le FROM incidents WHERE resident_id = $1 ORDER BY signale_le DESC LIMIT 20`, [rid]),
    pool.query(`SELECT type, objet, survenu_le, saisi_le, niveau, source, charge->>'numero' AS numero FROM evenements_metier WHERE resident_id = $1 ORDER BY survenu_le DESC, id DESC LIMIT 50`, [rid]),
  ]);
  return { ...fiche, presence: presenceDe(fiche.resident), parcours: parcours.rows, interventions: interventions.rows, incidents: incidents.rows, evenements: evenements.rows };
}

/* ---------------------------------------------------------------- Ma journée */
async function journee(pool, u, q = {}) {
  const e = await K.etabMilieu(pool, u, q.etablissement_id, { roles: [...K.SOIGNER, 'entretien'] });
  const moi = (await pool.query('SELECT id, role, profil, nom FROM utilisateurs WHERE id = $1', [u.id])).rows[0];
  const metier = moi.role === 'entretien' ? 'entretien' : moi.profil === 'prepose' ? 'prepose' : ['infirmier', 'infirmier_auxiliaire', 'infirmiere_praticienne', 'medecin'].includes(moi.profil) ? 'infirmiere'
    : ['admin_etab'].includes(moi.role) ? 'direction' : moi.role === 'coordonnateur' ? 'coordination' : 'soins';
  const taches = (await require('./taches').miennes(pool, u, { etablissement_id: e.id })).taches;
  if (metier === 'entretien') return { metier, taches, sections: {} };   // chambres et nettoyages seulement : rien de clinique
  const actif = (m) => TE.moduleActif(e, m);
  const [inter, parcours, incidents, retours] = await Promise.all([
    actif('interventions') ? pool.query(`SELECT i.id, i.numero, i.titre, i.statut, i.prevue_le, i.resident_ref, i.portee, i.acte_reserve FROM interventions i
      WHERE i.etablissement_id = $1 AND (i.statut IN ('acceptee', 'planifiee', 'en_cours', 'realisee', 'non_realisee') OR (i.statut = 'demandee' AND i.portee = 'interne')) AND (i.prevue_le::date <= current_date OR i.prevue_le IS NULL)
      AND (i.responsable_id = $2 OR (i.responsable_id IS NULL AND (i.assigne_role = $3 OR $4))) ORDER BY i.prevue_le NULLS LAST LIMIT 100`, [e.id, u.id, u.role, K.GERER.includes(u.role)]) : { rows: [] },
    actif('parcours_hospitaliers') ? pool.query(`SELECT p.id, p.numero, p.etape, p.resident_ref, p.retour_prevu_le FROM parcours_hospitaliers p WHERE p.etablissement_id = $1 AND p.statut = 'ouvert' ORDER BY p.modifie_le DESC LIMIT 100`, [e.id]) : { rows: [] },
    actif('incidents') ? pool.query(`SELECT id, numero, type, urgent, statut FROM incidents WHERE etablissement_id = $1 AND statut <> 'clos' AND (responsable_id = $2 OR responsable_id IS NULL) ORDER BY urgent DESC, signale_le LIMIT 50`, [e.id, u.id]) : { rows: [] },
    actif('parcours_hospitaliers') ? pool.query(`SELECT p.id, p.numero, p.resident_ref, p.retour_prevu_le, p.etape FROM parcours_hospitaliers p WHERE p.etablissement_id = $1 AND p.statut = 'ouvert'
      AND p.etape IN ('retour_annonce', 'retour_preparation', 'transport_retour') AND (p.retour_prevu_le IS NULL OR p.retour_prevu_le < current_date + 2) ORDER BY p.retour_prevu_le NULLS LAST`, [e.id]) : { rows: [] },
  ]);
  const prepose = metier === 'prepose';
  return { metier, taches, sections: {
    interventions: inter.rows.filter((i) => !prepose || !i.acte_reserve),     // préposé : jamais un acte réservé à confirmer
    absents: prepose ? [] : parcours.rows.filter((p) => !['signale', 'decision', 'fiche_liaison', 'transport', 'cloture'].includes(p.etape)),
    retours: retours.rows, incidents: incidents.rows,
    externes_en_attente: K.GERER.includes(u.role) && actif('coordination_externe') ? (await pool.query(`SELECT id, numero, titre, statut, cree_le FROM interventions WHERE etablissement_id = $1 AND portee = 'externe'
      AND statut IN ('demandee', 'transmise', 'recue') ORDER BY cree_le LIMIT 50`, [e.id])).rows : [] } };
}

/* ---------------------------------------------------------------- Tableau de bord par type */
async function tableau(pool, u, q = {}) {
  const e = await K.etabMilieu(pool, u, q.etablissement_id, { roles: K.SOIGNER });
  const type = e.type_local_code || 'chsld';
  const profil = ['ri', 'rtf'].includes(type) ? 'simplifie' : ['chsld', 'chsld_prive', 'maison_aines'].includes(type) ? 'soins_longue_duree' : type === 'rpa' ? 'rpa' : 'hebergement';
  const res = (await residents(pool, u, { etablissement_id: e.id })).compteurs;
  const one = async (sql, args = [e.id]) => (await pool.query(sql, args)).rows[0];
  const base = await one(`SELECT
      (SELECT count(*)::int FROM interventions WHERE etablissement_id = $1 AND prevue_le::date = current_date AND statut NOT IN ('annulee', 'refusee')) AS interventions_du_jour,
      (SELECT count(*)::int FROM interventions WHERE etablissement_id = $1 AND statut = 'realisee') AS interventions_a_confirmer,
      (SELECT count(*)::int FROM interventions WHERE etablissement_id = $1 AND portee = 'externe' AND statut IN ('demandee', 'transmise', 'recue')) AS demandes_externes,
      (SELECT count(*)::int FROM taches_etab WHERE etablissement_id = $1 AND statut IN ('a_faire', 'en_cours')) AS taches_en_attente,
      (SELECT count(*)::int FROM taches_etab WHERE etablissement_id = $1 AND statut IN ('a_faire', 'en_cours') AND echeance < now()) AS taches_en_retard,
      (SELECT count(*)::int FROM incidents WHERE etablissement_id = $1 AND statut <> 'clos') AS incidents,
      (SELECT count(*)::int FROM demandes_transport WHERE origine_id = $1 AND statut IN ('demandee', 'acceptee', 'en_route', 'pris_en_charge')) AS transports,
      (SELECT count(*)::int FROM suivis_alertes WHERE etablissement_id = $1 AND statut IN ('ouverte', 'accusee', 'en_action')) AS alertes`);
  const blocs = { residents: res, operations: base };
  if (profil === 'soins_longue_duree') {
    blocs.places = await one(`SELECT count(*) FILTER (WHERE l.etat = 'libre')::int AS disponibles, count(*) FILTER (WHERE l.etat = 'occupe')::int AS occupees,
      count(*) FILTER (WHERE l.etat = 'reserve')::int AS reservees, count(*) FILTER (WHERE l.entretien_statut IN ('a_nettoyer', 'en_cours') OR l.etat = 'nettoyage')::int AS en_preparation
      FROM lits l WHERE l.etablissement_id = $1 AND l.actif`);
    blocs.admissions = await one(`SELECT count(*) FILTER (WHERE statut NOT IN ('admise', 'refusee', 'annulee'))::int AS demandes_en_cours FROM demandes_hebergement WHERE etablissement_id = $1`);
    blocs.transmissions = await one(`SELECT (SELECT transmis_le FROM releves_equipe WHERE etablissement_id = $1 ORDER BY transmis_le DESC LIMIT 1) AS derniere_releve,
      (SELECT accuse_le IS NOT NULL FROM releves_equipe WHERE etablissement_id = $1 ORDER BY transmis_le DESC LIMIT 1) AS accusee`);
  }
  return { etablissement: { id: e.id, nom: e.nom, type: TE.nomCourt(e, u.langue) }, profil, blocs, genere_le: new Date().toISOString() };
}
/** Direction de groupe : établissements du groupe auxquels l'utilisateur a accès (jamais d'autres), indicateurs agrégés, aucun nom. */
async function groupe(pool, u, q = {}) {
  if (!['admin_etab', 'coordonnateur', 'gestionnaire'].includes(u.role)) throw new ErreurHttp(403, 'role_insuffisant');
  const id = K.entier(q.etablissement_id); if (!id) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'etablissement_id' });
  require('./auth').exigerEtablissement(u, id);
  const g = (await pool.query('SELECT groupe_id FROM etablissements WHERE id = $1', [id])).rows[0]?.groupe_id;
  const etabs = (await pool.query(`SELECT e.id, e.nom, e.type_local_code FROM etablissements e WHERE e.actif AND e.type_etablissement = 'chsld' AND e.id = ANY($1)
    AND ($2::int IS NULL OR e.groupe_id = $2 OR e.id = $3) ORDER BY e.nom`, [(u.etabs || []).map(Number), g || null, id])).rows;
  const lignes = [];
  for (const x of etabs) {
    const r = (await pool.query(`SELECT
        (SELECT count(*)::int FROM residents WHERE etablissement_id = $1 AND statut IN ('present', 'absent', 'hospitalise')) AS residents,
        (SELECT count(*)::int FROM parcours_hospitaliers WHERE etablissement_id = $1 AND statut = 'ouvert') AS parcours_ouverts,
        (SELECT count(*)::int FROM parcours_hospitaliers WHERE etablissement_id = $1 AND statut = 'ouvert' AND etape IN ('retour_annonce', 'retour_preparation', 'transport_retour')) AS retours_prevus,
        (SELECT count(*)::int FROM interventions WHERE etablissement_id = $1 AND portee = 'externe' AND statut IN ('demandee', 'transmise', 'recue')) AS demandes_externes,
        (SELECT count(*)::int FROM taches_etab WHERE etablissement_id = $1 AND statut IN ('a_faire', 'en_cours') AND echeance < now()) AS taches_en_retard,
        (SELECT count(*)::int FROM incidents WHERE etablissement_id = $1 AND statut <> 'clos') AS incidents`, [x.id])).rows[0];
    lignes.push({ etablissement: x.nom, id: x.id, type: TE.nomCourt(x, u.langue), ...r, chrono: await chrono(pool, u, { etablissement_id: x.id, jours: 30, interne: true }).then((c) => c.domaines).catch(() => null) });
  }
  return { groupe_id: g || null, etablissements: lignes, note: 'Comparaison opérationnelle pour améliorer les processus : jamais pour attribuer une faute à une personne ou à une équipe.' };
}

/* ---------------------------------------------------------------- Relève */
/** Section « continuité » de la synthèse de relève : références et numéros seulement. */
async function sectionReleve(db, etabId) {
  const q = async (sql) => (await db.query(sql, [etabId]).catch(() => ({ rows: [] }))).rows;
  const enCours = await q(`SELECT numero, resident_ref, etape FROM parcours_hospitaliers WHERE etablissement_id = $1 AND statut = 'ouvert' ORDER BY modifie_le DESC`);
  const absents = await q(`SELECT reference, presence FROM residents WHERE etablissement_id = $1 AND presence = ANY('{absence_temporaire,en_transport,aux_urgences,hospitalise,localisation_non_confirmee,retour_annonce,retour_preparation}'::text[])`);
  const retours = enCours.filter((p) => ['retour_annonce', 'retour_preparation', 'transport_retour'].includes(p.etape));
  const externes = await q(`SELECT numero, statut FROM interventions WHERE etablissement_id = $1 AND portee = 'externe' AND statut IN ('demandee', 'transmise', 'recue')`);
  const nonConfirmees = await q(`SELECT numero, statut FROM interventions WHERE etablissement_id = $1 AND (statut IN ('realisee', 'non_realisee') OR (statut IN ('acceptee', 'planifiee') AND prevue_le < now()))`);
  const incidents = await q(`SELECT numero, type, urgent FROM incidents WHERE etablissement_id = $1 AND statut <> 'clos'`);
  return { situations: enCours, absents, retours, demandes_externes: externes, interventions_a_verifier: nonConfirmees, incidents,
    compteurs: { situations: enCours.length, absents: absents.length, retours: retours.length, demandes_externes: externes.length, interventions_a_verifier: nonConfirmees.length, incidents: incidents.length } };
}

/* ---------------------------------------------------------------- Vigilance (détections versées dans le moteur existant) */
async function detecter(pool, etabId, ajouter) {
  const e = (await pool.query('SELECT id, type_etablissement, modules FROM etablissements WHERE id = $1', [etabId])).rows[0];
  if (!e || e.type_etablissement !== 'chsld') return;
  const s = await parametres(pool, etabId);
  const h = (x) => Math.round((Date.now() - new Date(x).getTime()) / 60000);
  const base = (genre, id, ressource, depuis) => ({ genre, ressource_id: id, ressource, unite: 'Continuité', chambre: null, depuis, duree_min: h(depuis) });
  if (TE.moduleActif(e, 'parcours_hospitaliers')) {
    const ps = (await pool.query(`SELECT p.id, p.numero, p.resident_ref, p.etape, p.retour_prevu_le, p.modifie_le,
        (SELECT max(saisi_le) FROM parcours_informations i WHERE i.parcours_id = p.id) AS derniere,
        (SELECT max(survenu_le) FROM parcours_informations i WHERE i.parcours_id = p.id AND i.etape = 'depart') AS depart
      FROM parcours_hospitaliers p WHERE p.etablissement_id = $1 AND p.statut = 'ouvert'`, [etabId])).rows;
    for (const p of ps) {
      if (p.etape === 'depart' && p.depart && h(p.depart) > s.arrivee_confirmation_h * 60) ajouter({ ...base('parcours', p.id, p.numero, p.depart), type: 'arrivee_non_confirmee', niveau: 'modere',
        titre: `${p.numero} (${p.resident_ref}) — arrivée à l’hôpital non confirmée ${Math.round(h(p.depart) / 60)} h après le départ.`, evenement: 'Départ confirmé vers l’hôpital',
        seuil: { valeur_min: s.arrivee_confirmation_h * 60, regle: 'Seuil indicatif réglable (Paramètres du module continuité).' },
        cause: { nature: 'hypothese', texte: 'Information non reçue ou non consignée : ne signifie pas que le résident n’est pas arrivé.' }, action: 'Relancer l’hôpital et consigner la réponse avec sa source.' });
      if (['arrivee_urgences', 'hospitalisation', 'suivi'].includes(p.etape) && p.derniere && h(p.derniere) > s.information_ancienne_h * 60) ajouter({ ...base('parcours', p.id, p.numero, p.derniere),
        type: 'information_ancienne', niveau: 'faible', titre: `${p.numero} (${p.resident_ref}) — dernière information reçue il y a ${Math.round(h(p.derniere) / 60)} h.`, evenement: 'Dernière information consignée',
        seuil: { valeur_min: s.information_ancienne_h * 60, regle: 'Information devenue ancienne (seuil réglable).' }, cause: { nature: 'fait', texte: 'Aucune nouvelle information depuis le seuil.' },
        action: 'Obtenir une mise à jour auprès de l’hôpital (appel, Passerelle) et la consigner.' });
      if (['retour_annonce', 'retour_preparation'].includes(p.etape) && p.retour_prevu_le && new Date(p.retour_prevu_le).getTime() - Date.now() < s.retour_preparation_h * 3600000) {
        const n = (await pool.query(`SELECT count(*) FILTER (WHERE statut IN ('en_attente', 'a_verifier'))::int n FROM retour_preparation WHERE parcours_id = $1`, [p.id])).rows[0].n;
        if (n) ajouter({ ...base('parcours', p.id, p.numero, p.modifie_le), type: 'retour_sans_preparation', niveau: new Date(p.retour_prevu_le) < new Date() ? 'eleve' : 'modere',
          titre: `${p.numero} (${p.resident_ref}) — retour prévu, ${n} élément(s) de préparation non confirmé(s).`, evenement: 'Retour annoncé',
          seuil: { valeur_min: s.retour_preparation_h * 60, regle: 'Retour dans la fenêtre réglable avec une préparation incomplète.' },
          cause: { nature: 'fait', texte: 'Éléments du tableau de préparation en attente ou à vérifier.' }, action: 'Compléter le tableau de préparation ; signaler aux responsables ce qui manque (le tableau n’autorise ni n’interdit une sortie).' });
      }
    }
  }
  // Trajectoires interétablissements (5 déc. 2026) : étapes dépassées et retards signalés
  if (TE.moduleActif(e, 'trajectoires')) await require('./trajectoires').detecter(pool, etabId, ajouter, base);
  if (TE.moduleActif(e, 'interventions')) {
    const is = (await pool.query(`SELECT id, numero, statut, portee, prevue_le, realisee_le, modifie_le, cree_le FROM interventions WHERE etablissement_id = $1
      AND statut IN ('demandee', 'transmise', 'recue', 'acceptee', 'planifiee', 'realisee', 'non_realisee')`, [etabId])).rows;
    for (const i of is) {
      if (i.statut === 'realisee' && i.realisee_le && h(i.realisee_le) > s.confirmation_intervention_h * 60) ajouter({ ...base('intervention', i.id, i.numero, i.realisee_le), type: 'confirmation_manquante', niveau: 'faible',
        titre: `${i.numero} — réalisation déclarée, non confirmée par l’établissement.`, evenement: 'Réalisation déclarée', seuil: { valeur_min: s.confirmation_intervention_h * 60, regle: 'Confirmation attendue (seuil réglable).' },
        cause: { nature: 'fait', texte: 'Aucune confirmation enregistrée.' }, action: 'Vérifier et confirmer, ou consigner la non-réalisation.' });
      if (['acceptee', 'planifiee'].includes(i.statut) && i.prevue_le && h(i.prevue_le) > s.intervention_retard_h * 60) ajouter({ ...base('intervention', i.id, i.numero, i.prevue_le), type: 'intervention_non_confirmee', niveau: 'modere',
        titre: `${i.numero} — prévue il y a ${Math.round(h(i.prevue_le) / 60)} h, aucune confirmation de réalisation.`, evenement: 'Heure prévue de l’intervention',
        seuil: { valeur_min: s.intervention_retard_h * 60, regle: 'Intervention non confirmée après l’heure prévue (seuil réglable).' },
        cause: { nature: 'hypothese', texte: 'Réalisée sans confirmation, en retard, ou non réalisée.' }, action: 'Vérifier auprès de l’intervenant ; confirmer, reporter ou réaffecter.' });
      if (i.statut === 'non_realisee') ajouter({ ...base('intervention', i.id, i.numero, i.modifie_le), type: 'intervention_non_realisee', niveau: 'modere',
        titre: `${i.numero} — intervention non réalisée, à réaffecter.`, evenement: 'Non-réalisation consignée', seuil: { valeur_min: 0, regle: 'Toute intervention non réalisée est suivie.' },
        cause: { nature: 'fait', texte: 'Motif consigné dans l’historique de l’intervention.' }, action: 'Réaffecter ou reprogrammer ; informer les personnes concernées.' });
      if (i.portee === 'externe' && ['demandee', 'transmise', 'recue'].includes(i.statut) && h(i.cree_le) > s.reponse_externe_h * 60) ajouter({ ...base('intervention', i.id, i.numero, i.cree_le),
        type: 'demande_externe_sans_reponse', niveau: 'modere', titre: `${i.numero} — demande au partenaire sans réponse depuis ${Math.round(h(i.cree_le) / 60)} h.`, evenement: 'Demande transmise',
        seuil: { valeur_min: s.reponse_externe_h * 60, regle: 'Réponse du partenaire attendue (seuil réglable).' }, cause: { nature: 'fait', texte: 'Aucune acceptation ni refus enregistré.' },
        action: 'Relancer le partenaire ou chercher une autre ressource disponible (disponibilité vérifiée).' });
    }
  }
  // Tâches non attribuées (ni personne, ni rôle) : personne n'en est responsable
  for (const t of (await pool.query(`SELECT id, cree_le FROM taches_etab WHERE etablissement_id = $1 AND statut = 'a_faire' AND assigne_a IS NULL AND assigne_role IS NULL AND cree_le < now() - interval '30 minutes'`, [etabId])).rows) {
    ajouter({ ...base('tache', t.id, `Tâche ${t.id}`, t.cree_le), type: 'tache_non_attribuee', niveau: 'faible', titre: `Tâche n° ${t.id} — aucune personne ni aucun rôle responsable.`, evenement: 'Création de la tâche',
      seuil: { valeur_min: 30, regle: 'Tâche sans responsable depuis 30 min.' }, cause: { nature: 'fait', texte: 'Ni personne ni rôle attribué.' }, action: 'Attribuer la tâche dans Personnel et tâches.' });
  }
}

/* ---------------------------------------------------------------- Chrono (domaines de la continuité, un seul moteur) */
// Domaines : [événement de départ, événement(s) d'arrivée, objet]
const DOMAINES = {
  avant_urgence: ['IncidentReported', ['TransferRequested'], 'parcours'],
  transfert: ['TransferRequested', ['ResidentDeparted'], 'parcours'],
  transport: ['ResidentDeparted', ['HospitalArrivalConfirmed'], 'parcours'],
  attente_information: ['ResidentDeparted', ['HospitalArrivalConfirmed', 'HospitalAdmissionConfirmed', 'InformationRecorded'], 'parcours'],
  hospitalisation_connue: ['HospitalAdmissionConfirmed', ['DischargeAnnounced'], 'parcours'],
  retour_hospitalier: ['DischargeAnnounced', ['ResidentReturned'], 'parcours'],
  suivi_post_hospitalisation: ['ResidentReturned', ['ServicesResumed', 'PathwayClosed'], 'parcours'],
  interventions: ['InterventionRequested', ['InterventionCompleted'], 'intervention'],
  coordination_externe: ['InterventionRequested', ['InterventionAccepted', 'InterventionRefused'], 'intervention'],
};
const quantile = (t, q) => (t.length ? t[Math.min(t.length - 1, Math.floor(q * t.length))] : null);
async function chrono(pool, u, q = {}) {
  const id = K.entier(q.etablissement_id);
  if (!q.interne) await K.etabMilieu(pool, u, id, { roles: K.SOIGNER });
  const jours = Math.min(Math.max(Number(q.jours) || 30, 1), 365);
  const evs = (await pool.query(`SELECT type, objet, objet_id, survenu_le, saisi_le, niveau, source, charge->>'portee' AS portee FROM evenements_metier
    WHERE etablissement_id = $1 AND survenu_le > now() - make_interval(days => $2) ORDER BY survenu_le, id`, [id, jours])).rows;
  const par = new Map();
  for (const e of evs) { const k = `${e.objet}:${e.objet_id}`; if (!par.has(k)) par.set(k, []); par.get(k).push(e); }
  const domaines = {};
  for (const [nom, [debut, fins, objet]] of Object.entries(DOMAINES)) {
    const durees = []; const enCours = []; let declarees = 0;
    for (const [k, l] of par) {
      if (!k.startsWith(`${objet}:`)) continue;
      const d = l.find((x) => x.type === debut); if (!d) continue;
      if (nom === 'coordination_externe' && d.portee !== 'externe') continue;
      const f = l.find((x) => fins.includes(x.type) && new Date(x.survenu_le) >= new Date(d.survenu_le));
      if (f) { durees.push((new Date(f.survenu_le) - new Date(d.survenu_le)) / 60000); if (f.niveau !== 'confirme' || d.niveau !== 'confirme') declarees += 1; }
      else enCours.push({ objet: k, depuis: d.survenu_le, duree_min: Math.round((Date.now() - new Date(d.survenu_le)) / 60000), source: d.source, niveau: d.niveau });
    }
    durees.sort((a, b) => a - b);
    domaines[nom] = { mesures: durees.length, mediane_min: durees.length ? Math.round(quantile(durees, 0.5)) : null, p90_min: durees.length ? Math.round(quantile(durees, 0.9)) : null,
      dont_non_confirmees: declarees, en_cours: enCours.length, en_cours_detail: q.interne ? undefined : enCours.slice(0, 20) };
  }
  // Tâches et préparation de chambre : moteur des tâches (création → fait)
  const t = (await pool.query(`SELECT type, percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (fait_le - cree_le)) / 60) AS med, count(*)::int AS n FROM taches_etab
    WHERE etablissement_id = $1 AND statut = 'faite' AND fait_le > now() - make_interval(days => $2) GROUP BY type`, [id, jours])).rows;
  const tache = (f) => { const x = t.filter(f); const n = x.reduce((s, y) => s + y.n, 0); return { mesures: n, mediane_min: n ? Math.round(x.reduce((s, y) => s + Number(y.med) * y.n, 0) / n) : null }; };
  domaines.taches = tache(() => true); domaines.preparation_chambre = tache((x) => x.type === 'preparation_chambre');
  const adm = (await pool.query(`SELECT count(*)::int n, percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (admis_le - cree_le)) / 60) AS med FROM residents
    WHERE etablissement_id = $1 AND admis_le > now() - make_interval(days => $2) AND admis_le > cree_le`, [id, jours])).rows[0];
  domaines.admissions = { mesures: adm.n, mediane_min: adm.n ? Math.round(Number(adm.med)) : null };
  return { etablissement_id: id, periode_jours: jours, domaines, seuils: await parametres(pool, id),
    note: 'Durées calculées sur l’heure réelle des événements ; « non confirmées » = au moins une borne déclarée. Indicateurs d’amélioration des processus, jamais d’attribution de faute.' };
}
/** Durées en cours pour Chrono universel (même lecture). */
async function chronoEnCours(pool, etabId) {
  const c = await chrono(pool, null, { etablissement_id: etabId, jours: 30, interne: true });
  return Object.fromEntries(Object.entries(c.domaines).map(([k, v]) => [k, { en_cours: v.en_cours ?? 0, mediane_min: v.mediane_min }]));
}

/* ---------------------------------------------------------------- Indicateurs de valeur (§25) */
async function valeur(pool, u, q = {}) {
  const e = await K.etabMilieu(pool, u, q.etablissement_id, { roles: K.GERER });
  const jours = Math.min(Math.max(Number(q.jours) || 30, 1), 365);
  const r = (await pool.query(`SELECT
      (SELECT count(*)::int FROM evenements_metier WHERE etablissement_id = $1 AND saisi_le > now() - make_interval(days => $2)) AS evenements,
      (SELECT COALESCE(sum((SELECT count(*) FROM jsonb_object_keys(consommateurs))), 0)::int FROM evenements_metier WHERE etablissement_id = $1 AND saisi_le > now() - make_interval(days => $2)) AS mises_a_jour_automatiques,
      (SELECT count(*)::int FROM interventions WHERE etablissement_id = $1 AND statut = 'realisee') AS interventions_non_confirmees,
      (SELECT count(*)::int FROM taches_etab WHERE etablissement_id = $1 AND statut = 'a_faire' AND assigne_a IS NULL AND assigne_role IS NULL) AS taches_non_attribuees,
      (SELECT count(*)::int FROM interventions WHERE etablissement_id = $1 AND portee = 'externe' AND statut IN ('demandee', 'transmise', 'recue') AND cree_le < now() - interval '4 hours') AS demandes_sans_reponse,
      (SELECT count(*)::int FROM parcours_hospitaliers p WHERE p.etablissement_id = $1 AND p.cree_le > now() - make_interval(days => $2)
        AND EXISTS (SELECT 1 FROM evenements_metier a WHERE a.objet = 'parcours' AND a.objet_id = p.id AND a.type = 'ResidentReturned')) AS retours,
      (SELECT count(*)::int FROM parcours_hospitaliers p WHERE p.etablissement_id = $1 AND p.cree_le > now() - make_interval(days => $2) AND NOT p.retour_imprevu
        AND EXISTS (SELECT 1 FROM evenements_metier a JOIN evenements_metier b ON b.objet = a.objet AND b.objet_id = a.objet_id AND b.type = 'ResidentReturned'
          WHERE a.objet = 'parcours' AND a.objet_id = p.id AND a.type = 'DischargeAnnounced' AND b.survenu_le - a.survenu_le >= interval '2 hours')) AS retours_prepares_avance,
      (SELECT count(*)::int FROM parcours_hospitaliers p WHERE p.etablissement_id = $1 AND p.cree_le > now() - make_interval(days => $2) AND p.retour_imprevu) AS retours_imprevus,
      (SELECT count(*)::int FROM evenements_metier WHERE etablissement_id = $1 AND type = 'ServicesResumed' AND saisi_le > now() - make_interval(days => $2)) AS services_repris,
      (SELECT count(*)::int FROM evenements_metier WHERE etablissement_id = $1 AND type = 'TransportAssigned' AND saisi_le > now() - make_interval(days => $2)) AS transports_confirmes,
      (SELECT count(*)::int FROM parcours_informations i JOIN parcours_hospitaliers p ON p.id = i.parcours_id WHERE p.etablissement_id = $1 AND i.source = 'passerelle' AND i.saisi_le > now() - make_interval(days => $2)) AS informations_liaison_recues,
      (SELECT count(*)::int FROM releves_equipe WHERE etablissement_id = $1 AND accuse_le IS NULL AND transmis_le > now() - make_interval(days => $2) AND transmis_le < now() - interval '2 hours') AS ruptures_transmission,
      (SELECT count(*)::int FROM incidents WHERE etablissement_id = $1 AND signale_le > now() - make_interval(days => $2)) AS incidents,
      (SELECT count(DISTINCT incident_id)::int FROM incident_actions a JOIN incidents i ON i.id = a.incident_id WHERE i.etablissement_id = $1 AND a.le > now() - make_interval(days => $2)) AS incidents_avec_actions`,
  [e.id, jours])).rows[0];
  return { periode_jours: jours, mesures: r,
    a_mesurer_sur_le_terrain: ['Temps consacré à la coordination', 'Temps administratif par transfert', 'Nombre d’appels nécessaires', 'Temps de préparation du retour', 'Temps consacré aux transmissions',
      'Transferts potentiellement évitables, réhospitalisations, événements indésirables (avec les professionnels)'],
    avertissement: 'Ces mesures décrivent l’activité enregistrée. Aucune amélioration clinique n’est attribuée à Arrimo sans comparaison avec une situation de référence et validation par les professionnels.' };
}

/* ---------------------------------------------------------------- OG (copilote opérationnel) */
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Réponses d'OG sur la continuité ; null si la question ne la concerne pas. Sources internes affichées ; aucune invention. */
async function og(pool, u, etabId, question, L = 'fr') {
  const e = (await pool.query('SELECT id, type_etablissement, modules, type_local_code, nom FROM etablissements WHERE id = $1', [etabId])).rows[0];
  if (!e || e.type_etablissement !== 'chsld' || u.role === 'entretien') return null;
  const q = norm(question); const en = L === 'en';
  const rep = (texte, sources, intention) => ({ mode: 'local', reponse: texte, sources, intentions: [intention], verifiable: true });
  const liste = (rows, f) => (rows.length ? rows.map(f).join(' ; ') : (en ? 'none' : 'aucun'));
  // Trajectoires interétablissements (5 déc. 2026) : numéros et étapes, aucune identité
  if (/(trajectoire|changement de milieu|mecanisme d.acces|\bmah\b|attente de place|pathway|placement)/.test(q) && TE.moduleActif(e, 'trajectoires')) {
    const l = await require('./trajectoires').og(pool, u, etabId).catch(() => []);
    return rep(`${en ? 'Open pathways' : 'Trajectoires en cours'} : ${liste(l, (x) => x)}.`, l.map((x) => `trajectoire:${x.split(' ')[0]}`), 'trajectoires');
  }
  if (/(hospitalis|a l.hopital|in hospital|hospitali[sz]ed)/.test(q) && !/retour/.test(q)) {
    const r = (await residents(pool, u, { etablissement_id: etabId })).residents.filter((x) => ['hospitalise', 'aux_urgences'].includes(x.presence));
    const conf = r.filter((x) => x.niveau === 'confirme');
    return rep(en ? `Hospitalised (confirmed): ${conf.length}. ${liste(conf, (x) => x.reference)}. Declared or unconfirmed: ${r.length - conf.length}.`
      : `Résidents hospitalisés (confirmé) : ${conf.length}. ${liste(conf, (x) => x.reference)}. Déclarés ou non confirmés : ${r.length - conf.length}${r.length - conf.length ? ` (${liste(r.filter((x) => x.niveau !== 'confirme'), (x) => `${x.reference}, ${x.niveau}`)})` : ''}.`,
    r.map((x) => `resident:${x.reference}`), 'continuite_hospitalises');
  }
  if (/(retour|return)/.test(q)) {
    const p = (await pool.query(`SELECT numero, resident_ref, retour_prevu_le, etape, retour_niveau FROM parcours_hospitaliers WHERE etablissement_id = $1 AND statut = 'ouvert'
      AND etape IN ('retour_annonce', 'retour_preparation', 'transport_retour') ORDER BY retour_prevu_le NULLS LAST`, [etabId])).rows;
    // Retours coordonnés avec un hôpital relié à Arrimo (moteur de coordination existant) : même liste, source « Arrimo (hôpital) »
    p.push(...(await pool.query(`SELECT numero, resident_ref, retour_prevu_le, statut AS etape, 'confirme' AS retour_niveau FROM coordinations WHERE destination_id = $1 AND type = 'retour'
      AND statut IN ('envoyee', 'acceptee', 'en_cours') ORDER BY retour_prevu_le NULLS LAST`, [etabId])).rows);
    const auj = /(aujourd|today|ce jour)/.test(q) ? p.filter((x) => x.retour_prevu_le && new Date(x.retour_prevu_le).toDateString() === new Date().toDateString()) : p;
    return rep(en ? `Returns to prepare: ${auj.length}. ${liste(auj, (x) => `${x.numero} (${x.resident_ref}, ${x.retour_niveau || 'unknown'})`)}.`
      : `Retours à préparer : ${auj.length}. ${liste(auj, (x) => `${x.numero} (${x.resident_ref}, ${x.retour_prevu_le ? new Date(x.retour_prevu_le).toLocaleString('fr-CA') : 'date inconnue'}, ${x.retour_niveau || 'inconnu'})`)}.`,
    auj.map((x) => `parcours:${x.numero}`), 'continuite_retours');
  }
  if (/(intervention).*(confirm)|(non confirm|unconfirmed)/.test(q)) {
    const i = (await pool.query(`SELECT numero, statut, resident_ref FROM interventions WHERE etablissement_id = $1 AND (statut IN ('realisee', 'non_realisee') OR (statut IN ('acceptee', 'planifiee') AND prevue_le < now()))`, [etabId])).rows;
    return rep(en ? `Interventions to check: ${i.length}. ${liste(i, (x) => `${x.numero} (${x.statut})`)}.` : `Interventions non confirmées : ${i.length}. ${liste(i, (x) => `${x.numero} (${x.statut})`)}.`, i.map((x) => `intervention:${x.numero}`), 'continuite_interventions');
  }
  if (/(transport)/.test(q) && /(attente|waiting|pending|en attente)/.test(q)) {
    const t = (await pool.query(`SELECT numero, statut FROM demandes_transport WHERE origine_id = $1 AND statut IN ('demandee', 'acceptee', 'en_route', 'pris_en_charge') ORDER BY cree_le`, [etabId])).rows;
    const i = (await pool.query(`SELECT numero, statut FROM interventions WHERE etablissement_id = $1 AND type_service = 'transport' AND statut IN ('demandee', 'transmise', 'recue', 'acceptee', 'planifiee')`, [etabId])).rows;
    return rep(en ? `Pending transports: ${t.length + i.length}. ${liste([...t, ...i], (x) => `${x.numero} (${x.statut})`)}.` : `Transports en attente : ${t.length + i.length}. ${liste([...t, ...i], (x) => `${x.numero} (${x.statut})`)}.`,
      [...t, ...i].map((x) => `transport:${x.numero}`), 'continuite_transports');
  }
  if (/(transmettre|releve|equipe du soir|equipe de nuit|handover|evening shift|night shift)/.test(q)) {
    const s = await sectionReleve(pool, etabId);
    const t = (await pool.query(`SELECT count(*)::int n, count(*) FILTER (WHERE echeance < now())::int r FROM taches_etab WHERE etablissement_id = $1 AND statut IN ('a_faire', 'en_cours')`, [etabId])).rows[0];
    return rep(en ? `To hand over: ${t.n} open task(s) (${t.r} overdue), ${s.compteurs.situations} pathway(s) in progress, ${s.compteurs.retours} return(s), ${s.compteurs.demandes_externes} external request(s), ${s.compteurs.incidents} incident(s). Prepare the handover in Staff and tasks; you validate it.`
      : `À transmettre : ${t.n} tâche(s) ouverte(s) (${t.r} en retard), ${s.compteurs.situations} parcours en cours, ${s.compteurs.retours} retour(s) prévu(s), ${s.compteurs.demandes_externes} demande(s) externe(s) en attente, ${s.compteurs.incidents} incident(s) à suivre. Préparez la relève dans Personnel et tâches ; vous la validez.`,
    ['taches', 'parcours', 'interventions', 'incidents'], 'continuite_releve');
  }
  if (/(blocage|bottleneck|delai|ralenti|cette semaine|this week)/.test(q) && /(coordination|semaine|week|blocage|bottleneck)/.test(q)) {
    const c = await chrono(pool, u, { etablissement_id: etabId, jours: 7, interne: true });
    const top = Object.entries(c.domaines).filter(([, v]) => v.mediane_min != null || v.en_cours).sort((a, b) => (b[1].en_cours || 0) - (a[1].en_cours || 0) || (b[1].mediane_min || 0) - (a[1].mediane_min || 0)).slice(0, 3);
    return rep(en ? `Main coordination delays (7 days): ${liste(top, ([k, v]) => `${k}: median ${v.mediane_min ?? '—'} min, ${v.en_cours || 0} in progress`)}. Indicators to improve processes, never to blame a person.`
      : `Principaux blocages de coordination (7 jours) : ${liste(top, ([k, v]) => `${k.replace(/_/g, ' ')} : médiane ${v.mediane_min ?? '—'} min, ${v.en_cours || 0} en cours`)}. Indicateurs d’amélioration des processus, jamais d’attribution de faute.`,
    ['chrono:continuite'], 'continuite_blocages');
  }
  return null;
}

module.exports = { presenceDe, residents, resident360, journee, tableau, groupe, sectionReleve, detecter, chrono, chronoEnCours, valeur, og, DOMAINES };
