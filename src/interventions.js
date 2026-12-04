'use strict';
/**
 * Soins et interventions + Coordination externe (cahier ultime du 4 déc. 2026, §7, §14, §15). UN moteur :
 * une intervention externe EST une demande adressée à un partenaire (CLSC, agence, infirmière mobile, médecin, pharmacie, laboratoire,
 * transporteur, hôpital…). Pas de second module « demandes » sous un autre nom.
 *
 * Cycle : Demandée → (Transmise → Reçue) → Acceptée → Planifiée → En cours → Réalisée → Confirmée ; états refusée, annulée, reportée,
 * non réalisée. Chaque intervention a un responsable (personne ou rôle), une échéance, un statut et un historique.
 * - Partenaire connecté (organisation ou établissement Arrimo) : convention de partage « interventions » obligatoire ; il agit lui-même.
 * - Partenaire non connecté : l'établissement consigne ses réponses (appel, courriel) ou lui ouvre un accès Passerelle nominatif.
 * - Acte réservé : seulement une personne habilitée (profil professionnel ; jamais préposé, réception ni entretien).
 * - Priorité clinique : définie ou validée par un professionnel habilité ; OG n'invente ni prescription ni priorité.
 * - Une confirmation numérique n'est pas une preuve de réalisation clinique.
 */
const { ErreurHttp, transaction } = require('./db');
const K = require('./continuite-commun');
const EV = require('./evenements-metier');
const RC = require('./reseau-coordination');

const TYPES = ['soins_infirmiers', 'visite_medicale', 'aide_domicile', 'readaptation', 'pharmacie', 'laboratoire', 'transport', 'evaluation', 'accompagnement', 'entretien', 'autre'];
const MOTIFS = ['capacite_insuffisante', 'hors_territoire', 'service_non_offert', 'resident_absent', 'resident_hospitalise', 'refus_resident', 'intervenant_absent', 'reporte_partenaire', 'doublon', 'plus_necessaire', 'autre'];
const OUVERTS = ['demandee', 'transmise', 'recue', 'acceptee', 'planifiee', 'en_cours', 'realisee', 'reportee', 'non_realisee'];
// Transitions permises (de → vers) ; « qui » : etab (émetteur), partenaire, ou les deux
const TRANSITIONS = {
  transmettre: { de: ['demandee'], vers: 'transmise', qui: 'etab', ev: null },
  recevoir: { de: ['transmise'], vers: 'recue', qui: 'les_deux', ev: null },
  accepter: { de: ['demandee', 'transmise', 'recue'], vers: 'acceptee', qui: 'les_deux', ev: 'InterventionAccepted' },
  refuser: { de: ['demandee', 'transmise', 'recue'], vers: 'refusee', qui: 'les_deux', ev: 'InterventionRefused', motif: true },
  planifier: { de: ['demandee', 'acceptee', 'reportee', 'non_realisee', 'planifiee'], vers: 'planifiee', qui: 'les_deux', ev: 'InterventionScheduled' },
  demarrer: { de: ['acceptee', 'planifiee'], vers: 'en_cours', qui: 'les_deux', ev: 'InterventionStarted', acte: true },
  realiser: { de: ['acceptee', 'planifiee', 'en_cours'], vers: 'realisee', qui: 'les_deux', ev: 'InterventionCompleted', acte: true },
  non_realiser: { de: ['acceptee', 'planifiee', 'en_cours'], vers: 'non_realisee', qui: 'les_deux', ev: 'InterventionNotDone', motif: true },
  reporter: { de: ['demandee', 'transmise', 'recue', 'acceptee', 'planifiee'], vers: 'reportee', qui: 'les_deux', ev: 'InterventionPostponed', motif: true },
  annuler: { de: ['demandee', 'transmise', 'recue', 'acceptee', 'planifiee', 'reportee', 'non_realisee'], vers: 'annulee', qui: 'etab', ev: 'InterventionCancelled', motif: true },
  confirmer: { de: ['realisee'], vers: 'confirmee', qui: 'etab', ev: 'InterventionConfirmed' },
};
/** Modèles d'interventions (gain de temps) : jamais une prescription ; l'acte réservé reste à valider par un professionnel. */
const MODELES = [
  { code: 'visite_infirmiere_clsc', fr: 'Visite infirmière (CLSC)', en: 'Nursing visit (CLSC)', type_service: 'soins_infirmiers', portee: 'externe', acte_reserve: true },
  { code: 'prelevement_laboratoire', fr: 'Prélèvement (laboratoire)', en: 'Sample collection (lab)', type_service: 'laboratoire', portee: 'externe', acte_reserve: true },
  { code: 'livraison_pharmacie', fr: 'Livraison de la pharmacie', en: 'Pharmacy delivery', type_service: 'pharmacie', portee: 'externe', acte_reserve: false },
  { code: 'visite_medicale', fr: 'Visite médicale', en: 'Physician visit', type_service: 'visite_medicale', portee: 'externe', acte_reserve: true },
  { code: 'aide_hygiene', fr: 'Aide à l’hygiène', en: 'Hygiene assistance', type_service: 'aide_domicile', portee: 'interne', acte_reserve: false },
  { code: 'accompagnement_rdv', fr: 'Accompagnement à un rendez-vous', en: 'Escort to an appointment', type_service: 'accompagnement', portee: 'interne', acte_reserve: false },
  { code: 'readaptation', fr: 'Séance de réadaptation', en: 'Rehabilitation session', type_service: 'readaptation', portee: 'externe', acte_reserve: false },
  { code: 'transport_rdv', fr: 'Transport vers un rendez-vous', en: 'Transport to an appointment', type_service: 'transport', portee: 'externe', acte_reserve: false },
];

const numero = async (c) => (await c.query(`SELECT 'IN-' || lpad(nextval('intervention_seq')::text, 5, '0') AS n`)).rows[0].n;
async function historique(c, i, de, vers, u, extra = {}) {
  await c.query('INSERT INTO intervention_historique (intervention_id, de, vers, motif, commentaire, par, par_organisation) VALUES ($1, $2, $3, $4, $5, $6, $7)',
    [i.id, de, vers, extra.motif || null, extra.commentaire || null, u?.id || null, extra.organisation || null]);
}
const chargeEv = (i) => ({ numero: i.numero, resident_ref: i.resident_ref, type_service: i.type_service, portee: i.portee, partenaire_etablissement_id: i.partenaire_etablissement_id });

/** Personne responsable valide : active, de l'établissement ; pour un acte réservé, habilitée. */
async function verifierResponsable(db, etabId, id, acteReserve) {
  if (!id) return null;
  const x = (await db.query(`SELECT x.id, x.role, x.profil, x.nom FROM utilisateurs x JOIN utilisateur_etablissements ue ON ue.utilisateur_id = x.id AND ue.etablissement_id = $2
    WHERE x.id = $1 AND x.actif`, [id, etabId])).rows[0];
  if (!x) throw new ErreurHttp(404, 'objet_introuvable');
  if (acteReserve && !K.peutActeReserve(x)) throw new ErreurHttp(409, 'acte_reserve_non_habilite');
  return x;
}

/* ---------------------------------------------------------------- création */
async function creer(pool, u, b = {}) {
  const e = await K.etabMilieu(pool, u, b.etablissement_id, { module: 'interventions' });
  const modele = b.modele ? MODELES.find((m) => m.code === b.modele) : null;
  if (b.modele && !modele) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'modele' });
  const portee = b.portee || modele?.portee || 'interne'; if (!['interne', 'externe'].includes(portee)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'portee' });
  const type = b.type_service || modele?.type_service; if (!TYPES.includes(type)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'type_service' });
  const titre = K.texte(b.titre, 160) || (modele && (u.langue === 'en' ? modele.en : modele.fr)); if (!titre || titre.length < 2) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'titre' });
  const acte = b.acte_reserve != null ? b.acte_reserve === true : !!modele?.acte_reserve;
  const priorite = b.priorite || 'routine'; if (!['routine', 'prioritaire', 'urgente'].includes(priorite)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'priorite' });
  // Priorité autre que routine : définie ou validée par un professionnel habilité (jamais par un rôle administratif ni par OG)
  const moi = (await pool.query('SELECT id, role, profil FROM utilisateurs WHERE id = $1', [u.id])).rows[0];
  if (priorite !== 'routine' && !K.peutActeReserve(moi) && !['coordonnateur', 'admin_etab'].includes(u.role)) throw new ErreurHttp(403, 'priorite_professionnel_requis');
  if (portee === 'externe' && modele?.portee === 'interne' && !b.type_service) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'portee' });
  if (portee === 'externe') await K.etabMilieu(pool, u, e.id, { module: 'coordination_externe' });
  const po = K.entier(b.partenaire_organisation_id); const pe = K.entier(b.partenaire_etablissement_id); const libre = K.texte(b.partenaire_libre, 120);
  if (portee === 'externe' && !po && !pe && !libre) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'partenaire' });
  if (portee === 'externe' && (po || pe)) await RC.exigerConvention(pool, e.id, po ? { organisation_id: po } : { etablissement_id: pe }, 'interventions');
  const resp = await verifierResponsable(pool, e.id, K.entier(b.responsable_id), acte && portee === 'interne');
  const assigne = ['coordonnateur', 'equipe_soins', 'admin_etab', 'entretien'].includes(b.assigne_role) ? b.assigne_role : null;
  if (acte && assigne === 'entretien') throw new ErreurHttp(409, 'acte_reserve_non_habilite');
  const prevue = K.date(b.prevue_le, 'prevue_le'); const echeance = K.date(b.echeance, 'echeance') || prevue;
  const rec = b.recurrence || null; if (rec && !['quotidienne', 'hebdomadaire'].includes(rec)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'recurrence' });
  if (rec && !prevue) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'prevue_le' });
  const occ = rec ? Math.min(Math.max(Number(b.occurrences) || 1, 1), rec === 'quotidienne' ? 30 : 12) : 1;
  const cle = b.cle == null || b.cle === '' ? null : String(b.cle);
  if (cle && !/^[A-Za-z0-9_-]{8,64}$/.test(cle)) throw new ErreurHttp(400, 'cle_idempotence_invalide');
  const res = await transaction(pool, async (c) => {
    if (cle) {
      const deja = (await c.query('SELECT * FROM interventions WHERE etablissement_id = $1 AND cle_idempotence = $2', [e.id, cle])).rows[0];
      if (deja) return { crees: [deja], evenements: [], rejoue: true };
    }
    let r = null;
    if (b.resident_id) {
      r = (await c.query(`SELECT id, reference, statut FROM residents WHERE id = $1 AND etablissement_id = $2`, [K.entier(b.resident_id), e.id])).rows[0];
      if (!r) throw new ErreurHttp(404, 'resident_introuvable');
      if (['sorti', 'transfere'].includes(r.statut)) throw new ErreurHttp(409, 'resident_statut_incompatible');
    }
    const parcours = K.entier(b.parcours_id);
    if (parcours && !(await c.query('SELECT 1 FROM parcours_hospitaliers WHERE id = $1 AND etablissement_id = $2', [parcours, e.id])).rowCount) throw new ErreurHttp(404, 'parcours_introuvable');
    const serie = occ > 1 ? `S-${Date.now().toString(36)}` : null; const pas = rec === 'quotidienne' ? 86400000 : 7 * 86400000;
    const crees = []; const evs = [];
    // Partenaire connecté : la demande lui est transmise par Arrimo (statut « transmise ») ; sinon elle reste « demandée » jusqu'à la consignation
    const statut0 = portee === 'externe' && (po || pe) ? 'transmise' : 'demandee';
    for (let k = 0; k < occ; k += 1) {
      const decal = (d) => (d ? new Date(d.getTime() + k * pas) : null);
      const i = (await c.query(`INSERT INTO interventions (numero, etablissement_id, resident_id, resident_ref, portee, type_service, titre, consignes, partenaire_organisation_id,
          partenaire_etablissement_id, partenaire_libre, responsable_id, assigne_role, acte_reserve, priorite, priorite_validee_par, statut, prevue_le, echeance, serie, recurrence,
          parcours_id, incident_id, modele, cle_idempotence, cree_par)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26) RETURNING *`,
      [await numero(c), e.id, r?.id || null, r?.reference || null, portee, type, titre, K.texte(b.consignes, 500), po, pe, po || pe ? null : libre, resp?.id || null, assigne, acte,
        priorite, priorite !== 'routine' ? u.id : null, statut0, decal(prevue), decal(echeance), serie, rec, parcours, K.entier(b.incident_id), modele?.code || null, k === 0 ? cle : null, u.id])).rows[0];
      await historique(c, i, null, statut0, u, { commentaire: statut0 === 'transmise' ? 'Transmise au partenaire par Arrimo' : null });
      evs.push((await EV.emettre(c, { type: 'InterventionRequested', objet: 'intervention', objet_id: i.id, resident_id: i.resident_id, etablissement_id: e.id, par: u.id,
        discriminant: 'creation', charge: chargeEv(i) })).evenement);
      crees.push(i);
    }
    await K.journal(c, e.id, u, 'Intervention demandée', `${crees[0].numero}${occ > 1 ? ` (+${occ - 1})` : ''} · ${type} · ${portee}`);
    return { crees, evenements: evs };
  });
  await EV.diffuser(pool, res.evenements);
  return res.crees.length === 1 ? { ...res.crees[0], rejoue: res.rejoue || undefined } : { serie: res.crees[0].serie, interventions: res.crees };
}

/* ---------------------------------------------------------------- transitions */
/** Côté de l'utilisateur pour une intervention : émetteur (établissement), partenaire connecté, ou aucun (refus). */
async function coteDe(db, u, i) {
  if ((u.etabs || []).map(Number).includes(i.etablissement_id) && u.role !== 'entretien') return 'etab';
  if (i.partenaire_etablissement_id && (u.etabs || []).map(Number).includes(i.partenaire_etablissement_id) && u.role !== 'entretien') return 'partenaire';
  if (i.partenaire_organisation_id) {
    const orgs = (await db.query('SELECT organisation_id FROM utilisateur_organisations WHERE utilisateur_id = $1', [u.id])).rows.map((x) => x.organisation_id);
    if (orgs.includes(i.partenaire_organisation_id)) return 'partenaire';
  }
  return null;
}
async function agir(pool, u, id, b = {}) {
  const i0 = (await pool.query('SELECT * FROM interventions WHERE id = $1', [K.entier(id)])).rows[0];
  if (!i0) throw new ErreurHttp(404, 'intervention_introuvable');
  const cote = await coteDe(pool, u, i0);
  if (!cote) throw new ErreurHttp(404, 'intervention_introuvable');   // jamais révéler l'existence d'une intervention d'un autre établissement
  if (cote === 'etab') await K.etabMilieu(pool, u, i0.etablissement_id, { module: 'interventions' });
  else await RC.exigerConvention(pool, i0.etablissement_id, i0.partenaire_organisation_id ? { organisation_id: i0.partenaire_organisation_id } : { etablissement_id: i0.partenaire_etablissement_id }, 'interventions');
  const t = TRANSITIONS[b.action];
  if (!t) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'action' });
  if (t.qui === 'etab' && cote !== 'etab') throw new ErreurHttp(403, 'role_insuffisant');
  // Partenaire connecté : c'est lui qui accepte, refuse et réalise ; l'établissement ne consigne ces réponses que pour un partenaire non connecté
  const connecte = !!(i0.partenaire_organisation_id || i0.partenaire_etablissement_id);
  if (cote === 'etab' && connecte && ['recevoir', 'accepter', 'refuser'].includes(b.action)) throw new ErreurHttp(409, 'reponse_reservee_partenaire');
  const motif = b.motif || null;
  if (t.motif && !MOTIFS.includes(motif)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'motif' });
  if (t.acte && i0.acte_reserve && i0.portee === 'interne') {
    const moi = (await pool.query('SELECT id, role, profil FROM utilisateurs WHERE id = $1', [u.id])).rows[0];
    if (!K.peutActeReserve(moi)) throw new ErreurHttp(409, 'acte_reserve_non_habilite');
  }
  const prevue = b.action === 'planifier' ? K.date(b.prevue_le, 'prevue_le') : null;
  if (b.action === 'planifier' && !prevue && !i0.prevue_le) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'prevue_le' });
  const orgNom = cote === 'partenaire' && i0.partenaire_organisation_id ? (await pool.query('SELECT nom FROM organisations_secours WHERE id = $1', [i0.partenaire_organisation_id])).rows[0]?.nom : null;
  const res = await transaction(pool, async (c) => {
    const i = (await c.query('SELECT * FROM interventions WHERE id = $1 FOR UPDATE', [i0.id])).rows[0];
    K.versionAttendue(i, b.version);
    if (i.statut === t.vers && b.action !== 'planifier') return { intervention: i, deja: true, evenements: [] };   // double clic : aucun second effet
    if (!t.de.includes(i.statut)) throw new ErreurHttp(409, 'intervention_statut_incompatible', { statut: i.statut });
    const n = (await c.query(`UPDATE interventions SET statut = $2, motif = CASE WHEN $3::text IS NOT NULL THEN $3 WHEN $2 IN ('planifiee', 'acceptee') THEN NULL ELSE motif END,
        prevue_le = COALESCE($4, prevue_le), realisee_le = CASE WHEN $2 = 'realisee' THEN now() ELSE realisee_le END,
        confirmee_le = CASE WHEN $2 = 'confirmee' THEN now() ELSE confirmee_le END, confirmee_par = CASE WHEN $2 = 'confirmee' THEN $5::int ELSE confirmee_par END,
        version = version + 1, modifie_le = now() WHERE id = $1 RETURNING *`, [i.id, t.vers, motif, prevue, u.id])).rows[0];
    await historique(c, i, i.statut, t.vers, u, { motif, commentaire: K.texte(b.commentaire, 300), organisation: orgNom });
    const evs = [];
    if (t.ev) {
      const essentiels = [];
      if (t.vers === 'non_realisee') essentiels.push(['taches', (cc) => K.tache(cc, i.etablissement_id, u, { type: 'relance', titre: `Vérifier et réaffecter l’intervention ${i.numero}${i.resident_ref ? ` (${i.resident_ref})` : ''}`,
        resident_id: i.resident_id, assigne_role: 'coordonnateur', echeance: new Date(Date.now() + 2 * 3600000), origine_type: 'intervention', origine_id: i.id })]);
      if (t.vers === 'refusee' && i.portee === 'externe') essentiels.push(['taches', (cc) => K.tache(cc, i.etablissement_id, u, { type: 'relance', titre: `Trouver une autre ressource pour ${i.numero} (refusée par le partenaire)`,
        resident_id: i.resident_id, assigne_role: 'coordonnateur', echeance: new Date(Date.now() + 4 * 3600000), origine_type: 'demande_externe', origine_id: i.id })]);
      if (['confirmee', 'annulee'].includes(t.vers)) essentiels.push(['taches', (cc) => cc.query(`UPDATE taches_etab SET statut = 'faite', fait_le = now(), fait_par = $2, version = version + 1
        WHERE origine_type IN ('intervention', 'demande_externe') AND origine_id = $1 AND statut IN ('a_faire', 'en_cours')`, [i.id, u.id])]);
      const ev = await EV.emettre(c, { type: t.ev, cle: `intervention:${i.id}:${t.vers}:${n.version}`, objet: 'intervention', objet_id: i.id, resident_id: i.resident_id,
        etablissement_id: i.etablissement_id, par: u.id, source: cote === 'partenaire' ? 'partenaire' : 'arrimo', charge: { ...chargeEv(i), motif } }, essentiels);
      evs.push(ev.evenement);
    }
    await K.journal(c, i.etablissement_id, u, 'Intervention', `${i.numero} · ${i.statut} → ${t.vers}${motif ? ` · ${motif}` : ''}${orgNom ? ' · partenaire' : ''}`);
    return { intervention: n, evenements: evs };
  });
  await EV.diffuser(pool, res.evenements);
  const avert = t.vers === 'confirmee' ? 'Confirmation administrative de réalisation : elle ne constitue pas une preuve de réalisation clinique.' : undefined;
  return { ...res.intervention, deja: res.deja || undefined, avertissement: avert };
}
/** Réaffectation et affectation multiple (responsable) : une ou plusieurs interventions à une personne habilitée, ou au rôle. */
async function affecter(pool, u, b = {}) {
  const ids = [...new Set([].concat(b.ids || []).map(K.entier).filter(Boolean))].slice(0, 100);
  if (!ids.length) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'ids' });
  const e = await K.etabMilieu(pool, u, b.etablissement_id, { module: 'interventions', roles: K.GERER });
  return transaction(pool, async (c) => {
    const lignes = (await c.query(`SELECT * FROM interventions WHERE id = ANY($1) AND etablissement_id = $2 FOR UPDATE`, [ids, e.id])).rows;
    if (lignes.length !== ids.length) throw new ErreurHttp(404, 'intervention_introuvable');
    const resp = K.entier(b.responsable_id);
    for (const i of lignes) {
      if (!OUVERTS.includes(i.statut) || i.statut === 'realisee') throw new ErreurHttp(409, 'intervention_statut_incompatible', { statut: i.statut });
      await verifierResponsable(c, e.id, resp, i.acte_reserve && i.portee === 'interne');
    }
    const role = ['coordonnateur', 'equipe_soins', 'admin_etab', 'entretien'].includes(b.assigne_role) ? b.assigne_role : null;
    if (role === 'entretien' && lignes.some((i) => i.acte_reserve)) throw new ErreurHttp(409, 'acte_reserve_non_habilite');
    const n = (await c.query(`UPDATE interventions SET responsable_id = $2, assigne_role = COALESCE($3, assigne_role), version = version + 1, modifie_le = now() WHERE id = ANY($1) RETURNING *`, [ids, resp, role])).rows;
    for (const i of lignes) await historique(c, i, i.statut, i.statut, u, { commentaire: resp ? 'Réaffectée à une personne' : 'Remise à la file du rôle' });
    await K.journal(c, e.id, u, 'Interventions affectées', `${n.length} intervention(s)`);
    require('./flux').signaler();
    return { interventions: n };
  });
}

/* ---------------------------------------------------------------- lecture */
const COLONNES = `i.*, COALESCE(po.nom, pe.nom, i.partenaire_libre) AS partenaire, x.nom AS responsable,
  (i.partenaire_organisation_id IS NOT NULL OR i.partenaire_etablissement_id IS NOT NULL) AS partenaire_connecte`;
async function liste(pool, u, q = {}) {
  const e = await K.etabMilieu(pool, u, q.etablissement_id, { module: 'interventions', roles: [...K.SOIGNER] });
  const conds = ['i.etablissement_id = $1']; const vals = [e.id];
  const add = (sql, v) => { vals.push(v); conds.push(sql.replace('?', `$${vals.length}`)); };
  const vue = q.vue || 'ouvertes';
  if (vue === 'jour') { /* requête dédiée ci-dessous */ } else if (vue === 'ouvertes') conds.push(`i.statut IN ('demandee', 'transmise', 'recue', 'acceptee', 'planifiee', 'en_cours', 'realisee', 'reportee', 'non_realisee')`);
  else if (vue === 'a_verifier') conds.push(`(i.statut IN ('realisee', 'non_realisee') OR (i.statut IN ('acceptee', 'planifiee', 'en_cours') AND i.prevue_le < now() - interval '2 hours'))`);
  else if (vue === 'externes') conds.push(`i.portee = 'externe' AND i.statut NOT IN ('confirmee', 'annulee')`);
  else if (vue !== 'toutes') throw new ErreurHttp(400, 'parametre_invalide', { nom: 'vue' });
  if (q.portee) { if (!['interne', 'externe'].includes(q.portee)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'portee' }); add('i.portee = ?', q.portee); }
  if (q.responsable === 'moi') { vals.push(u.id, u.role); conds.push(`(i.responsable_id = $${vals.length - 1} OR (i.responsable_id IS NULL AND i.assigne_role = $${vals.length}))`); }
  if (q.resident_id) add('i.resident_id = ?', K.entier(q.resident_id));
  // « Jour » : la date du jour vaut pour les deux comparaisons (paramètre unique)
  const sql = vue === 'jour'
    ? `SELECT ${COLONNES} FROM interventions i LEFT JOIN organisations_secours po ON po.id = i.partenaire_organisation_id LEFT JOIN etablissements pe ON pe.id = i.partenaire_etablissement_id
       LEFT JOIN utilisateurs x ON x.id = i.responsable_id WHERE i.etablissement_id = $1 AND i.statut NOT IN ('annulee', 'refusee')
       AND (i.prevue_le::date = current_date OR (i.statut IN ('realisee', 'non_realisee', 'confirmee') AND i.modifie_le::date = current_date)) ORDER BY i.prevue_le NULLS LAST, i.id`
    : `SELECT ${COLONNES} FROM interventions i LEFT JOIN organisations_secours po ON po.id = i.partenaire_organisation_id LEFT JOIN etablissements pe ON pe.id = i.partenaire_etablissement_id
       LEFT JOIN utilisateurs x ON x.id = i.responsable_id WHERE ${conds.join(' AND ')} ORDER BY i.prevue_le NULLS LAST, i.id LIMIT 500`;
  const rows = (await pool.query(sql, vue === 'jour' ? [e.id] : vals)).rows;
  const n = (f) => rows.filter(f).length;
  return { interventions: rows, modeles: MODELES, types: TYPES, motifs: MOTIFS,
    compteurs: { total: rows.length, a_confirmer: n((i) => i.statut === 'realisee'), non_realisees: n((i) => i.statut === 'non_realisee'),
      sans_reponse: n((i) => ['transmise', 'demandee'].includes(i.statut) && i.portee === 'externe'), reportees: n((i) => i.statut === 'reportee') } };
}
async function detail(pool, u, id) {
  const i = (await pool.query(`SELECT ${COLONNES} FROM interventions i LEFT JOIN organisations_secours po ON po.id = i.partenaire_organisation_id
    LEFT JOIN etablissements pe ON pe.id = i.partenaire_etablissement_id LEFT JOIN utilisateurs x ON x.id = i.responsable_id WHERE i.id = $1`, [K.entier(id)])).rows[0];
  if (!i) throw new ErreurHttp(404, 'intervention_introuvable');
  const cote = await coteDe(pool, u, i);
  if (!cote) throw new ErreurHttp(404, 'intervention_introuvable');
  const hist = (await pool.query(`SELECT h.de, h.vers, h.motif, h.commentaire, h.le, x.nom AS par, h.par_organisation FROM intervention_historique h LEFT JOIN utilisateurs x ON x.id = h.par
    WHERE h.intervention_id = $1 ORDER BY h.le, h.id`, [i.id])).rows;
  if (cote === 'partenaire') return { intervention: vuePartenaire(i), historique: hist.map(({ par, ...h }) => h), cote };
  return { intervention: i, historique: hist, evenements: await EV.fil(pool, 'intervention', i.id), cote };
}
/** Ce que voit un partenaire : informations minimales nécessaires (référence, jamais le nom ; aucune donnée clinique). */
const vuePartenaire = (i) => ({ id: i.id, numero: i.numero, statut: i.statut, type_service: i.type_service, titre: i.titre, consignes: i.consignes, resident_ref: i.resident_ref,
  prevue_le: i.prevue_le, echeance: i.echeance, priorite: i.priorite, acte_reserve: i.acte_reserve, motif: i.motif, version: i.version, etablissement: i.etablissement_nom, ville: i.ville });
/** Boîte de réception d'un partenaire connecté (organisation de soins à domicile, CLSC, agence, ou établissement partenaire). */
async function partenaire(pool, u, q = {}) {
  let org = K.entier(q.organisation_id); const etab = K.entier(q.etablissement_id);
  // Intervenant d'une seule organisation : sa boîte par défaut (aucun paramètre à connaître)
  if (!org && !etab) org = (await pool.query('SELECT organisation_id FROM utilisateur_organisations WHERE utilisateur_id = $1 ORDER BY organisation_id LIMIT 1', [u.id])).rows[0]?.organisation_id || null;
  let cond; let val;
  if (org) {
    const orgs = (await pool.query('SELECT organisation_id FROM utilisateur_organisations WHERE utilisateur_id = $1', [u.id])).rows.map((x) => x.organisation_id);
    if (!orgs.includes(org)) throw new ErreurHttp(403, 'organisation_interdite');
    cond = 'i.partenaire_organisation_id = $1'; val = org;
  } else if (etab) {
    if (!(u.etabs || []).map(Number).includes(etab) || u.role === 'entretien') throw new ErreurHttp(403, 'etab_interdit');
    cond = 'i.partenaire_etablissement_id = $1'; val = etab;
  } else throw new ErreurHttp(400, 'parametre_invalide', { nom: 'organisation_id' });
  const rows = (await pool.query(`SELECT i.*, e.nom AS etablissement_nom, e.ville FROM interventions i JOIN etablissements e ON e.id = i.etablissement_id
    WHERE ${cond} AND i.statut NOT IN ('confirmee', 'annulee') ORDER BY i.prevue_le NULLS LAST, i.id LIMIT 300`, [val])).rows;
  // Convention encore active : une convention suspendue retire immédiatement l'accès aux demandes
  const visibles = [];
  for (const i of rows) if (await RC.conventionActive(pool, i.etablissement_id, org ? { organisation_id: org } : { etablissement_id: etab }, 'interventions')) visibles.push(vuePartenaire(i));
  return { interventions: visibles, a_repondre: visibles.filter((i) => ['transmise', 'recue'].includes(i.statut)).length };
}

/* ---------------------------------------------------------------- disponibilités des partenaires */
async function disponibilites(pool, u, q = {}) {
  const e = await K.etabMilieu(pool, u, q.etablissement_id, { module: 'interventions' });
  return (await pool.query(`SELECT d.*, COALESCE(o.nom, d.partenaire_libre) AS partenaire, x.nom AS confirmee_par_nom FROM partenaires_disponibilites d
    LEFT JOIN organisations_secours o ON o.id = d.partenaire_organisation_id LEFT JOIN utilisateurs x ON x.id = d.confirmee_par
    WHERE d.etablissement_id = $1 AND d.au > now() ORDER BY d.du LIMIT 200`, [e.id])).rows;
}
async function declarerDisponibilite(pool, u, b = {}) {
  const e = await K.etabMilieu(pool, u, b.etablissement_id, { module: 'interventions' });
  const du = K.date(b.du, 'du'); const au = K.date(b.au, 'au');
  if (!du || !au || au <= du) throw new ErreurHttp(400, 'plage_invalide');
  if (!TYPES.includes(b.type_service)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'type_service' });
  if (!['appel', 'courriel', 'passerelle', 'arrimo', 'autre'].includes(b.source)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'source' });
  const po = K.entier(b.partenaire_organisation_id); const libre = K.texte(b.partenaire_libre, 120);
  if (!po && !libre) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'partenaire' });
  // Jamais « confirmée » à la saisie : une disponibilité est déclarée, puis vérifiée par une personne (action distincte)
  return (await pool.query(`INSERT INTO partenaires_disponibilites (etablissement_id, partenaire_organisation_id, partenaire_libre, type_service, du, au, niveau, source, cree_par)
    VALUES ($1, $2, $3, $4, $5, $6, 'declaree', $7, $8) RETURNING *`, [e.id, po, po ? null : libre, b.type_service, du, au, b.source, u.id])).rows[0];
}
async function confirmerDisponibilite(pool, u, id) {
  const d = (await pool.query('SELECT * FROM partenaires_disponibilites WHERE id = $1', [K.entier(id)])).rows[0];
  if (!d) throw new ErreurHttp(404, 'objet_introuvable');
  await K.etabMilieu(pool, u, d.etablissement_id, { module: 'interventions', roles: K.GERER });
  return (await pool.query(`UPDATE partenaires_disponibilites SET niveau = 'confirmee', confirmee_par = $2, confirmee_le = now() WHERE id = $1 RETURNING *`, [d.id, u.id])).rows[0];
}

module.exports = { TYPES, MOTIFS, MODELES, TRANSITIONS, creer, agir, affecter, liste, detail, partenaire, disponibilites, declarerDisponibilite, confirmerDisponibilite, coteDe, vuePartenaire };
