'use strict';
/**
 * Parcours hospitaliers et retour hospitalier (cahier ultime du 4 déc. 2026, §10, §11, §13) — fonctionnent SANS compte hospitalier.
 *
 * Un parcours relie le milieu de vie et l'hôpital, que l'hôpital utilise Arrimo ou non (hôpital Arrimo choisi, ou nom libre).
 * - Chaque information porte son niveau (confirmée, déclarée, prévisionnelle, inconnue), sa source (appel, courriel, passerelle…),
 *   l'heure réelle et l'heure de saisie ; une correction ajoute une ligne liée, elle n'écrase jamais.
 * - Jamais de localisation ni de statut hospitalier présenté comme confirmé sans source : « aux urgences » déclaré reste « déclaré ».
 * - Une absence ne libère jamais la chambre (residents.statut 'hospitalise' = place conservée, règle des places inchangée).
 * - Avant l'urgence : Arrimo n'est jamais une condition préalable au 911 ; aucune approbation administrative ne bloque une urgence ;
 *   la décision de transférer appartient aux professionnels (Arrimo enregistre une décision prise, il ne la propose pas).
 * - Le tableau de préparation du retour n'autorise ni n'interdit une sortie médicale : il signale aux responsables ce qui manque.
 * - Une action saisie une fois (ex. départ confirmé) met à jour : présence du résident, mouvements, tâches de suivi, Sillage, Chrono,
 *   Vigilance, OG, notifications, proches autorisés (événement métier commun, src/evenements-metier.js).
 */
const { ErreurHttp, transaction } = require('./db');
const K = require('./continuite-commun');
const EV = require('./evenements-metier');

const ETAPES = ['signale', 'decision', 'fiche_liaison', 'transport', 'depart', 'arrivee_urgences', 'hospitalisation', 'suivi', 'retour_annonce', 'retour_preparation',
  'transport_retour', 'arrivee_retour', 'reprise_services', 'cloture'];
const RANG = Object.fromEntries(ETAPES.map((e, i) => [e, i]));
const PREPARATION = ['conge_communique', 'prevision_arrivee', 'transport', 'chambre', 'personnel_responsable', 'documents_sortie', 'consignes', 'equipements',
  'interventions_prescrites', 'pharmacie', 'services_domicile', 'proches_informes'];
const STATUTS_PREP = ['confirme', 'en_attente', 'non_applicable', 'a_verifier'];
const MOTIFS_CLOTURE = ['retour_termine', 'sortie_definitive', 'transfert_autre_milieu', 'annule_erreur', 'deces', 'autre'];
// Étape → événement métier et statut de présence du résident
const EFFETS = {
  signale: ['IncidentReported', null], decision: ['TransferRequested', 'transfert_preparation'], fiche_liaison: ['LiaisonSheetPrepared', null],
  transport: ['TransportAssigned', null], depart: ['ResidentDeparted', 'en_transport'], arrivee_urgences: ['HospitalArrivalConfirmed', 'aux_urgences'],
  hospitalisation: ['HospitalAdmissionConfirmed', 'hospitalise'], suivi: ['InformationRecorded', null], retour_annonce: ['DischargeAnnounced', 'retour_annonce'],
  retour_preparation: ['ReturnPreparationStarted', 'retour_preparation'], transport_retour: ['TransportAssigned', null], arrivee_retour: ['ResidentReturned', 'de_retour'],
  reprise_services: ['ServicesResumed', null], cloture: ['PathwayClosed', null],
};
const CONSIGNE_911 = 'Urgence : appelez le 911 (ou appliquez la procédure d’urgence de l’établissement) sans attendre. Arrimo n’est jamais une condition préalable à l’appel ; complétez le parcours ensuite.';
const CONSIGNE_911_EN = 'Emergency: call 911 (or apply the facility’s emergency procedure) immediately. Arrimo is never a prerequisite for the call; complete the pathway afterwards.';

async function lireParcours(db, u, id, opts = {}) {
  const p = (await db.query('SELECT * FROM parcours_hospitaliers WHERE id = $1', [K.entier(id)])).rows[0];
  if (!p) throw new ErreurHttp(404, 'parcours_introuvable');
  const e = await K.etabMilieu(db, u, p.etablissement_id, { module: 'parcours_hospitaliers', ...opts });
  return { p, e };
}
const numero = async (c) => (await c.query(`SELECT 'PH-' || lpad(nextval('parcours_seq')::text, 5, '0') AS n`)).rows[0].n;
const nomHopital = async (db, p) => p.hopital_libre || (await db.query('SELECT nom FROM etablissements WHERE id = $1', [p.hopital_id])).rows[0]?.nom || null;

/** Information consignée (étape, niveau, source) ; renvoie la ligne. */
async function consigner(c, p, u, i) {
  return (await c.query(`INSERT INTO parcours_informations (parcours_id, etape, niveau, source, source_detail, contenu, survenu_le, par, par_passerelle, corrige_id, motif_correction)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`, [p.id, i.etape, i.niveau, i.source, i.source_detail || null, i.contenu || null, i.survenu_le || new Date(),
    u?.id || null, i.par_passerelle || null, i.corrige_id || null, i.motif_correction || null])).rows[0];
}
function lireInfo(b, etapeDefaut) {
  const niveau = b.niveau || 'confirme'; if (!K.NIVEAUX.includes(niveau)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'niveau' });
  const source = b.source || 'arrimo'; if (!K.SOURCES.includes(source)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'source' });
  const survenu = K.date(b.survenu_le, 'survenu_le') || new Date();
  if (survenu.getTime() > Date.now() + 5 * 60000) throw new ErreurHttp(400, 'heure_reelle_future');
  return { etape: etapeDefaut, niveau, source, source_detail: K.texte(b.source_detail, 120), contenu: K.texte(b.contenu, 500), survenu_le: survenu };
}

/* ---------------------------------------------------------------- effets essentiels (dans la transaction) */
/** Effets d'une étape sur les autres modules : présence, statut de place, mouvements, tâches. Tout ou rien avec l'action. */
async function effets(c, p, r, etape, info, u, extra = {}) {
  const [, pres] = EFFETS[etape];
  const ref = r.reference; const hop = extra.hopital || 'l’hôpital';
  if (pres) await K.presence(c, r.id, pres, { niveau: info.niveau, source: info.source, u });
  if (etape === 'decision' && !p.urgence_911) {
    await K.tache(c, p.etablissement_id, u, { type: 'transmission', titre: `Préparer la fiche de liaison de ${ref} (${p.numero})`, resident_id: r.id, assigne_role: 'equipe_soins',
      echeance: new Date(Date.now() + 30 * 60000), origine_type: 'parcours', origine_id: p.id });
  }
  if (etape === 'fiche_liaison') await K.fermerTaches(c, 'parcours', p.id, 'Préparer la fiche de liaison', u);
  if (etape === 'depart') {
    // Place conservée : le résident reste attribué à sa chambre ; jamais une chambre disponible pour une nouvelle admission
    if (['present', 'absent'].includes(r.statut)) await c.query(`UPDATE residents SET statut = 'hospitalise', version = version + 1 WHERE id = $1`, [r.id]);
    await K.mouvement(c, r, 'depart_hopital', u, `Départ vers ${hop} (${p.numero}) · ${info.niveau}`, { autre: p.hopital_id });
    await K.fermerTaches(c, 'parcours', p.id, 'Préparer la fiche de liaison', u);
    await K.tache(c, p.etablissement_id, u, { type: 'relance', titre: `Obtenir la confirmation d’arrivée de ${ref} à ${hop} (${p.numero})`, resident_id: r.id, assigne_role: 'coordonnateur',
      echeance: new Date(Date.now() + 2 * 3600000), origine_type: 'parcours', origine_id: p.id });
    // Interventions prévues pendant l'absence : reportées (motif « résident hospitalisé »), à reprendre au retour
    const rep = (await c.query(`UPDATE interventions SET statut = 'reportee', motif = 'resident_hospitalise', version = version + 1, modifie_le = now()
      WHERE resident_id = $1 AND statut IN ('demandee', 'transmise', 'recue', 'acceptee', 'planifiee') RETURNING id, statut`, [r.id])).rows;
    for (const x of rep) await c.query(`INSERT INTO intervention_historique (intervention_id, de, vers, motif, par) VALUES ($1, 'planifiee', 'reportee', 'resident_hospitalise', $2)`, [x.id, u?.id || null]);
  }
  if (['arrivee_urgences', 'hospitalisation'].includes(etape)) await K.fermerTaches(c, 'parcours', p.id, 'Obtenir la confirmation d’arrivée', u);
  if (etape === 'hospitalisation') await K.mouvement(c, r, 'hospitalisation_confirmee', u, `Hospitalisation ${info.niveau === 'confirme' ? 'confirmée' : 'déclarée'} (${p.numero}) · source : ${info.source}`, { autre: p.hopital_id });
  if (etape === 'retour_annonce') {
    await c.query(`INSERT INTO retour_preparation (parcours_id, code, statut, maj_par) SELECT $1, x, 'en_attente', $2 FROM unnest($3::text[]) x ON CONFLICT DO NOTHING`, [p.id, u?.id || null, PREPARATION]);
    await c.query(`UPDATE retour_preparation SET statut = 'confirme', note = $3, maj_le = now(), maj_par = $4 WHERE parcours_id = $1 AND code = $2`,
      [p.id, 'conge_communique', `Source : ${info.source} (${info.niveau})`, u?.id || null]);
    if (extra.retour_prevu_le) await c.query(`UPDATE retour_preparation SET statut = $2, note = $3, maj_le = now(), maj_par = $4 WHERE parcours_id = $1 AND code = 'prevision_arrivee'`,
      [p.id, info.niveau === 'confirme' ? 'confirme' : 'a_verifier', `Prévu le ${extra.retour_prevu_le.toISOString().slice(0, 16).replace('T', ' ')} UTC`, u?.id || null]);
    if (r.lit_id) {
      await K.tache(c, p.etablissement_id, u, { type: 'preparation_chambre', titre: `Préparer la chambre pour le retour de ${ref} (${p.numero})`, lit_id: r.lit_id, resident_id: r.id,
        assigne_role: 'entretien', echeance: extra.retour_prevu_le || null, origine_type: 'retour', origine_id: p.id });
    }
    await K.tache(c, p.etablissement_id, u, { type: 'transmission', titre: `Préparer le retour de ${ref} : compléter le tableau de préparation (${p.numero})`, resident_id: r.id,
      assigne_role: 'coordonnateur', echeance: extra.retour_prevu_le || null, origine_type: 'retour', origine_id: p.id });
    await K.mouvement(c, r, 'retour_prevu', u, `Retour annoncé (${p.numero}) · ${info.niveau}`, { autre: p.hopital_id });
  }
  if (etape === 'arrivee_retour') {
    if (['hospitalise', 'absent'].includes(r.statut)) await c.query(`UPDATE residents SET statut = 'present', version = version + 1 WHERE id = $1`, [r.id]);
    await K.mouvement(c, r, 'retour', u, `Retour au milieu de vie (${p.numero})${p.retour_imprevu || extra.imprevu ? ' · imprévu' : ''}`, { autre: p.hopital_id });
    await K.fermerTaches(c, 'parcours', p.id, 'Obtenir la confirmation d’arrivée', u);
    await K.tache(c, p.etablissement_id, u, { type: 'transmission', titre: `Vérifier les informations de sortie reçues pour ${ref} (${p.numero})`, resident_id: r.id, assigne_role: 'equipe_soins',
      echeance: new Date(Date.now() + 4 * 3600000), origine_type: 'retour', origine_id: p.id });
    const reportees = (await c.query(`SELECT count(*)::int n FROM interventions WHERE resident_id = $1 AND statut = 'reportee'`, [r.id])).rows[0].n;
    await K.tache(c, p.etablissement_id, u, { type: 'suivi', titre: `Confirmer la reprise des services de ${ref}${reportees ? ` (${reportees} intervention(s) reportée(s))` : ''} (${p.numero})`,
      resident_id: r.id, assigne_role: 'coordonnateur', echeance: new Date(Date.now() + 24 * 3600000), origine_type: 'retour', origine_id: p.id });
    if (p.suivi_post_jours > 0) {
      await K.presence(c, r.id, 'suivi_post_hospitalisation', { niveau: 'confirme', source: info.source, u });
      await c.query(`UPDATE parcours_hospitaliers SET suivi_fin_le = now() + make_interval(days => suivi_post_jours) WHERE id = $1`, [p.id]);
    }
  }
  if (etape === 'reprise_services') {
    await K.fermerTaches(c, 'retour', p.id, 'Confirmer la reprise des services', u);
    const reprises = (await c.query(`UPDATE interventions SET statut = 'planifiee', motif = NULL, version = version + 1, modifie_le = now() WHERE resident_id = $1 AND statut = 'reportee' AND motif = 'resident_hospitalise' RETURNING id`, [r.id])).rows;
    for (const x of reprises) await c.query(`INSERT INTO intervention_historique (intervention_id, de, vers, commentaire, par) VALUES ($1, 'reportee', 'planifiee', 'Reprise après hospitalisation', $2)`, [x.id, u?.id || null]);
  }
}

/* ---------------------------------------------------------------- création, étapes, informations */
async function ouvrir(pool, u, b = {}) {
  const e = await K.etabMilieu(pool, u, b.etablissement_id, { module: 'parcours_hospitaliers' });
  const cle = b.cle == null || b.cle === '' ? null : String(b.cle);
  if (cle && !/^[A-Za-z0-9_-]{8,64}$/.test(cle)) throw new ErreurHttp(400, 'cle_idempotence_invalide');
  const hopitalId = K.entier(b.hopital_id); const libre = K.texte(b.hopital_libre, 120);
  if (!hopitalId && !libre) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'hopital' });
  if (hopitalId && !(await pool.query(`SELECT 1 FROM etablissements WHERE id = $1 AND type_etablissement = 'hopital' AND actif`, [hopitalId])).rowCount) throw new ErreurHttp(404, 'hopital_introuvable');
  const decision = b.decision === true; const urgence = b.urgence_911 === true;
  const info = lireInfo(b, decision ? 'decision' : 'signale');
  const suivi = b.suivi_post_jours == null ? 7 : Number(b.suivi_post_jours);
  if (!Number.isInteger(suivi) || suivi < 0 || suivi > 90) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'suivi_post_jours' });
  const res = await transaction(pool, async (c) => {
    const r = (await c.query('SELECT * FROM residents WHERE id = $1 AND etablissement_id = $2 FOR UPDATE', [K.entier(b.resident_id), e.id])).rows[0];
    if (!r) throw new ErreurHttp(404, 'resident_introuvable');
    if (cle) {
      const deja = (await c.query('SELECT * FROM parcours_hospitaliers WHERE etablissement_id = $1 AND cle_idempotence = $2', [e.id, cle])).rows[0];
      if (deja && deja.resident_id !== r.id) throw new ErreurHttp(409, 'cle_idempotence_conflit');
      if (deja) return { parcours: deja, rejoue: true, evenements: [] };
    }
    if (!['present', 'absent'].includes(r.statut)) throw new ErreurHttp(409, 'resident_statut_incompatible');
    const ouvert = (await c.query(`SELECT numero FROM parcours_hospitaliers WHERE resident_id = $1 AND statut = 'ouvert'`, [r.id])).rows[0];
    if (ouvert) throw new ErreurHttp(409, 'parcours_deja_ouvert', { numero: ouvert.numero });
    const co = (await c.query(`SELECT numero FROM coordinations WHERE resident_id = $1 AND type = 'hospitalisation' AND statut IN ('preparee', 'envoyee', 'acceptee', 'en_cours')`, [r.id])).rows[0];
    if (co) throw new ErreurHttp(409, 'hospitalisation_deja_ouverte', { numero: co.numero });
    const p = (await c.query(`INSERT INTO parcours_hospitaliers (numero, etablissement_id, resident_id, resident_ref, hopital_id, hopital_libre, etape, urgence_911, suivi_post_jours, cle_idempotence, cree_par, nature)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`, [await numero(c), e.id, r.id, r.reference, hopitalId, hopitalId ? null : libre, info.etape, urgence, suivi, cle, u.id,
      b.nature === 'planifiee' && !urgence ? 'planifiee' : 'urgente'])).rows[0];
    await consigner(c, p, u, info);
    const evs = [];
    const hopital = await nomHopital(c, p);
    // Signalement puis (si prise) décision : deux événements distincts, chacun idempotent
    evs.push((await EV.emettre(c, { type: 'IncidentReported', objet: 'parcours', objet_id: p.id, resident_id: r.id, etablissement_id: e.id, par: u.id, survenu_le: info.survenu_le,
      niveau: info.niveau, source: info.source, discriminant: 'signale', charge: { numero: p.numero, resident_ref: r.reference, etape: 'signale', urgence_911: urgence, partenaire_etablissement_id: hopitalId } })).evenement);
    if (decision) {
      const x = await EV.emettre(c, { type: 'TransferRequested', objet: 'parcours', objet_id: p.id, resident_id: r.id, etablissement_id: e.id, par: u.id, survenu_le: info.survenu_le,
        niveau: info.niveau, source: info.source, discriminant: 'decision', charge: { numero: p.numero, resident_ref: r.reference, etape: 'decision', partenaire_etablissement_id: hopitalId } },
      [['effets', (cc) => effets(cc, p, r, 'decision', info, u, { hopital })]]);
      evs.push(x.evenement);
    }
    await K.journal(c, e.id, u, 'Parcours hospitalier ouvert', `${r.reference} · ${p.numero}${urgence ? ' · urgence 911' : ''}`);
    return { parcours: p, evenements: evs };
  });
  await EV.diffuser(pool, res.evenements);
  const en = u.langue === 'en';
  return { ...res.parcours, rejoue: res.rejoue || undefined, consigne_urgence: res.parcours.urgence_911 ? (en ? CONSIGNE_911_EN : CONSIGNE_911) : null };
}

/** Avance le parcours à une étape (toutes les étapes ne sont pas obligatoires ; jamais en arrière, sauf « suivi » répétable). */
async function avancer(pool, u, id, b = {}) {
  const { p: p0, e } = await lireParcours(pool, u, id);
  const etape = String(b.etape || '');
  if (!RANG.hasOwnProperty(etape) || etape === 'signale') throw new ErreurHttp(400, 'parametre_invalide', { nom: 'etape' });
  const info = { ...lireInfo(b, etape), par_passerelle: K.entier(b._passerelle) };
  const retourPrevu = etape === 'retour_annonce' ? K.date(b.retour_prevu_le, 'retour_prevu_le') : null;
  if (etape === 'cloture' && !MOTIFS_CLOTURE.includes(b.motif_cloture)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'motif_cloture' });
  const res = await transaction(pool, async (c) => {
    const p = (await c.query('SELECT * FROM parcours_hospitaliers WHERE id = $1 FOR UPDATE', [p0.id])).rows[0];
    K.versionAttendue(p, b.version);
    if (p.statut !== 'ouvert') throw new ErreurHttp(409, 'parcours_clos');
    // Idempotence par étape : une même étape déjà enregistrée n'est pas rejouée (double clic, réseau coupé)
    const cle = `parcours:${p.id}:${etape}:${etape === 'suivi' ? (b.cle || EV.cleAleatoire()) : 'unique'}`;
    if (etape !== 'suivi' && RANG[etape] < RANG[p.etape] && etape !== 'cloture') throw new ErreurHttp(409, 'parcours_etape_depassee', { etape: p.etape });
    if (['arrivee_urgences', 'hospitalisation', 'retour_annonce', 'transport_retour'].includes(etape) && RANG[p.etape] < RANG.depart && !b.sans_depart) throw new ErreurHttp(409, 'parcours_depart_requis');
    if (etape === 'reprise_services' && RANG[p.etape] < RANG.arrivee_retour) throw new ErreurHttp(409, 'parcours_retour_requis');
    const r = (await c.query('SELECT * FROM residents WHERE id = $1 FOR UPDATE', [p.resident_id])).rows[0];
    const ev = await EV.emettre(c, { type: EFFETS[etape][0], cle, objet: 'parcours', objet_id: p.id, resident_id: r.id, etablissement_id: p.etablissement_id, par: u.id,
      survenu_le: info.survenu_le, niveau: info.niveau, source: info.source, charge: { numero: p.numero, resident_ref: r.reference, etape, retour_prevu_le: retourPrevu, partenaire_etablissement_id: p.hopital_id } },
    [['effets', (cc) => effets(cc, p, r, etape, info, u, { hopital: p.hopital_libre || null, retour_prevu_le: retourPrevu })]]);
    if (ev.doublon) return { parcours: p, doublon: true, evenements: [] };
    await consigner(c, p, u, info);
    const nouvelle = etape === 'suivi' ? p.etape : etape;
    const n = (await c.query(`UPDATE parcours_hospitaliers SET etape = $2, retour_prevu_le = COALESCE($3, retour_prevu_le), retour_niveau = CASE WHEN $3::timestamptz IS NOT NULL THEN $4 ELSE retour_niveau END,
        statut = CASE WHEN $2 = 'cloture' THEN 'clos' ELSE statut END, clos_le = CASE WHEN $2 = 'cloture' THEN now() ELSE clos_le END,
        motif_cloture = CASE WHEN $2 = 'cloture' THEN $5 ELSE motif_cloture END, version = version + 1, modifie_le = now() WHERE id = $1 RETURNING *`,
    [p.id, nouvelle, retourPrevu, info.niveau, b.motif_cloture || null])).rows[0];
    if (etape === 'cloture') {
      // Clôture : présence revenue à « présent » si le résident est revenu ; une sortie définitive passe par le module Résidents (libération de place)
      if (b.motif_cloture === 'retour_termine' || RANG[p.etape] >= RANG.arrivee_retour) await K.presence(c, r.id, 'present', { u, source: 'arrimo' });
      else if (b.motif_cloture === 'annule_erreur' && ['transfert_preparation', 'aux_urgences', 'localisation_non_confirmee'].includes(r.presence) && r.statut !== 'hospitalise') await K.presence(c, r.id, 'present', { u });
      await K.fermerTaches(c, 'parcours', p.id, '', u); await K.fermerTaches(c, 'retour', p.id, '', u);
    }
    await K.journal(c, p.etablissement_id, u, 'Parcours hospitalier', `${p.numero} · ${etape} · ${info.niveau} · ${info.source}`);
    return { parcours: n, evenements: [ev.evenement] };
  });
  await EV.diffuser(pool, res.evenements);
  return { ...res.parcours, doublon: res.doublon || undefined, etablissement: e.nom };
}

/** Information reçue sans changement d'étape, ou correction d'une information (ligne liée, motif obligatoire). */
async function informer(pool, u, id, b = {}) {
  const { p } = await lireParcours(pool, u, id);
  const info = lireInfo(b, String(b.etape || p.etape));
  if (!RANG.hasOwnProperty(info.etape)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'etape' });
  const corrige = K.entier(b.corrige_id);
  if (corrige) {
    if (!K.texte(b.motif_correction, 200)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'motif_correction' });
    if (!(await pool.query('SELECT 1 FROM parcours_informations WHERE id = $1 AND parcours_id = $2', [corrige, p.id])).rowCount) throw new ErreurHttp(404, 'objet_introuvable');
  }
  const res = await transaction(pool, async (c) => {
    const i = await consigner(c, p, u, { ...info, par_passerelle: K.entier(b._passerelle), corrige_id: corrige, motif_correction: K.texte(b.motif_correction, 200) });
    // Localisation non confirmée : l'équipe ne sait plus où se trouve le résident (information devenue incertaine)
    if (b.localisation_non_confirmee === true) await K.presence(c, p.resident_id, 'localisation_non_confirmee', { niveau: 'inconnu', source: info.source, u });
    const ev = await EV.emettre(c, { type: 'InformationRecorded', cle: `info:${i.id}`, objet: 'parcours', objet_id: p.id, resident_id: p.resident_id, etablissement_id: p.etablissement_id,
      par: u.id, survenu_le: info.survenu_le, niveau: info.niveau, source: info.source, charge: { numero: p.numero, etape: info.etape, correction: !!corrige } });
    await c.query('UPDATE parcours_hospitaliers SET modifie_le = now() WHERE id = $1', [p.id]);
    return { info: i, evenements: [ev.evenement] };
  });
  await EV.diffuser(pool, res.evenements);
  return { ...res.info, id: Number(res.info.id) };
}

/** Retour imprévu (Scénario C) : enregistrement immédiat, incident de suivi, tâches, tableau entièrement « à vérifier ». */
async function retourImprevu(pool, u, b = {}) {
  const e = await K.etabMilieu(pool, u, b.etablissement_id, { module: 'parcours_hospitaliers' });
  const residentId = K.entier(b.resident_id);
  let p = (await pool.query(`SELECT * FROM parcours_hospitaliers WHERE resident_id = $1 AND etablissement_id = $2 AND statut = 'ouvert'`, [residentId, e.id])).rows[0];
  if (!p) {
    const o = await ouvrir(pool, u, { etablissement_id: e.id, resident_id: residentId, hopital_id: b.hopital_id, hopital_libre: b.hopital_libre || 'Établissement non précisé', niveau: 'declare', source: b.source || 'sur_place', suivi_post_jours: b.suivi_post_jours });
    p = o;
  }
  await pool.query('UPDATE parcours_hospitaliers SET retour_imprevu = true WHERE id = $1', [p.id]);
  const n = await avancer(pool, u, p.id, { etape: 'arrivee_retour', niveau: 'confirme', source: b.source || 'sur_place', contenu: 'Retour sans annonce préalable', sans_depart: true });
  await transaction(pool, async (c) => {
    await c.query(`INSERT INTO retour_preparation (parcours_id, code, statut, note, maj_par) SELECT $1, x, 'a_verifier', 'Retour imprévu : information à obtenir', $2 FROM unnest($3::text[]) x
      ON CONFLICT (parcours_id, code) DO UPDATE SET statut = CASE WHEN retour_preparation.statut = 'confirme' THEN 'confirme' ELSE 'a_verifier' END, maj_le = now()`, [p.id, u.id, PREPARATION]);
    const r = (await c.query('SELECT reference FROM residents WHERE id = $1', [p.resident_id])).rows[0];
    const inc = (await c.query(`INSERT INTO incidents (numero, etablissement_id, resident_id, type, urgent, description, survenu_le, signale_par, statut)
      VALUES ('IC-' || lpad(nextval('incident_seq')::text, 5, '0'), $1, $2, 'retour_imprevu', false, $3, now(), $4, 'en_suivi') RETURNING *`,
    [e.id, p.resident_id, `Retour imprévu (${p.numero}) : informations de sortie à obtenir`, u.id])).rows[0];
    await K.tache(c, e.id, u, { type: 'relance', titre: `Obtenir les informations de sortie manquantes pour ${r.reference} (${p.numero})`, resident_id: p.resident_id,
      assigne_role: 'coordonnateur', echeance: new Date(Date.now() + 2 * 3600000), origine_type: 'incident', origine_id: inc.id });
    const ev = await EV.emettre(c, { type: 'IncidentReported', objet: 'incident', objet_id: inc.id, resident_id: p.resident_id, etablissement_id: e.id, par: u.id, charge: { numero: inc.numero, type: 'retour_imprevu' } });
    n.incident = inc.numero; n._ev = ev.evenement;
  });
  if (n._ev) await EV.diffuser(pool, [n._ev]);
  delete n._ev;
  return { ...n, retour_imprevu: true };
}

/* ---------------------------------------------------------------- tableau de préparation du retour */
/** Éléments dérivés automatiquement (saisie unique) : la chambre est confirmée quand l'entretien l'a déclarée propre. */
async function preparation(db, p) {
  const lignes = (await db.query(`SELECT rp.*, x.nom AS responsable FROM retour_preparation rp LEFT JOIN utilisateurs x ON x.id = rp.responsable_id WHERE parcours_id = $1`, [p.id])).rows;
  if (!lignes.length) return null;
  const r = (await db.query(`SELECT r.lit_id, l.code, COALESCE(l.entretien_statut, 'propre') AS entretien FROM residents r LEFT JOIN lits l ON l.id = r.lit_id WHERE r.id = $1`, [p.resident_id])).rows[0];
  const ouvertes = r?.lit_id ? (await db.query(`SELECT count(*)::int n FROM taches_etab WHERE lit_id = $1 AND type IN ('entretien', 'preparation_chambre') AND statut IN ('a_faire', 'en_cours')`, [r.lit_id])).rows[0].n : 0;
  const elements = PREPARATION.map((code) => {
    const l = lignes.find((x) => x.code === code) || { code, statut: 'en_attente' };
    if (code === 'chambre' && l.statut !== 'non_applicable' && r?.lit_id) {
      const prete = !ouvertes && ['propre', 'termine'].includes(r.entretien);
      return { ...l, statut: prete ? 'confirme' : l.statut === 'confirme' ? 'a_verifier' : 'en_attente', derive: true, note: prete ? `Chambre ${r.code} prête (entretien)` : `Chambre ${r.code} : préparation en cours` };
    }
    return l;
  });
  const n = (s) => elements.filter((x) => x.statut === s).length;
  return { elements, compteurs: { confirme: n('confirme'), en_attente: n('en_attente'), non_applicable: n('non_applicable'), a_verifier: n('a_verifier') },
    avertissement: 'Ce tableau ne sert pas à autoriser ou interdire une sortie médicale : il signale aux responsables ce qui reste à organiser.' };
}
async function majPreparation(pool, u, id, code, b = {}) {
  const { p } = await lireParcours(pool, u, id);
  if (!PREPARATION.includes(code)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'code' });
  if (!STATUTS_PREP.includes(b.statut)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'statut' });
  if (p.statut !== 'ouvert') throw new ErreurHttp(409, 'parcours_clos');
  const resp = K.entier(b.responsable_id);
  if (resp && !(await pool.query('SELECT 1 FROM utilisateur_etablissements ue JOIN utilisateurs x ON x.id = ue.utilisateur_id WHERE ue.utilisateur_id = $1 AND ue.etablissement_id = $2 AND x.actif', [resp, p.etablissement_id])).rowCount) throw new ErreurHttp(404, 'objet_introuvable');
  return transaction(pool, async (c) => {
    const l = (await c.query(`INSERT INTO retour_preparation (parcours_id, code, statut, note, responsable_id, maj_par) VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (parcours_id, code) DO UPDATE SET statut = EXCLUDED.statut, note = EXCLUDED.note, responsable_id = COALESCE(EXCLUDED.responsable_id, retour_preparation.responsable_id), maj_le = now(), maj_par = EXCLUDED.maj_par RETURNING *`,
    [p.id, code, b.statut, K.texte(b.note, 200), resp, u.id])).rows[0];
    // Premier élément traité : la préparation du retour est commencée (étape et événement, une seule fois)
    if (p.etape === 'retour_annonce') {
      const ev = await EV.emettre(c, { type: 'ReturnPreparationStarted', cle: `parcours:${p.id}:retour_preparation:unique`, objet: 'parcours', objet_id: p.id, resident_id: p.resident_id,
        etablissement_id: p.etablissement_id, par: u.id, charge: { numero: p.numero, etape: 'retour_preparation' } },
      [['presence', (cc) => K.presence(cc, p.resident_id, 'retour_preparation', { u })]]);
      if (!ev.doublon) await c.query(`UPDATE parcours_hospitaliers SET etape = 'retour_preparation', version = version + 1, modifie_le = now() WHERE id = $1`, [p.id]);
    }
    if (code === 'transport' && b.statut === 'confirme') {
      await EV.emettre(c, { type: 'TransportAssigned', cle: `parcours:${p.id}:transport_retour_prep`, objet: 'parcours', objet_id: p.id, resident_id: p.resident_id, etablissement_id: p.etablissement_id, par: u.id, charge: { numero: p.numero, sens: 'retour' } });
    }
    await K.journal(c, p.etablissement_id, u, 'Préparation du retour', `${p.numero} · ${code} · ${b.statut}`);
    require('./flux').signaler();
    return l;
  });
}

/* ---------------------------------------------------------------- lecture */
/** Actions en attente d'un parcours, déduites de son état (ce qui manque pour avancer) : aucune décision clinique. */
function actionsEnAttente(p, derniere, prep) {
  const a = [];
  const age = derniere ? (Date.now() - new Date(derniere.saisi_le).getTime()) / 3600000 : null;
  if (p.etape === 'decision') a.push('Préparer la fiche de liaison et organiser le transport');
  if (['fiche_liaison', 'transport'].includes(p.etape)) a.push('Confirmer le départ');
  if (p.etape === 'depart') a.push('Obtenir la confirmation d’arrivée à l’hôpital');
  if (['arrivee_urgences', 'hospitalisation', 'suivi'].includes(p.etape) && age != null && age > 24) a.push('Information de plus de 24 h : relancer l’hôpital');
  if (['retour_annonce', 'retour_preparation'].includes(p.etape) && prep) {
    const manque = prep.compteurs.en_attente + prep.compteurs.a_verifier;
    if (manque) a.push(`${manque} élément(s) de préparation du retour à compléter`);
  }
  if (p.etape === 'arrivee_retour') a.push('Confirmer la reprise des services');
  if (p.etape === 'reprise_services') a.push('Clôturer la transition après le suivi');
  return a;
}
async function liste(pool, u, q = {}) {
  const e = await K.etabMilieu(pool, u, q.etablissement_id, { module: 'parcours_hospitaliers' });
  const statut = q.statut || 'ouvert'; if (!['ouvert', 'clos', 'annule', 'tous'].includes(statut)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'statut' });
  const ident = K.identiteAutorisee();
  const rows = (await pool.query(`SELECT p.*, COALESCE(h.nom, p.hopital_libre) AS hopital, r.presence, r.presence_niveau, r.presence_source, r.presence_maj_le, r.statut AS resident_statut,
      ${ident ? "r.prenom || ' ' || r.nom" : 'NULL'} AS resident_nom,
      (SELECT row_to_json(i) FROM (SELECT etape, niveau, source, saisi_le, survenu_le FROM parcours_informations WHERE parcours_id = p.id ORDER BY saisi_le DESC, id DESC LIMIT 1) i) AS derniere_info
    FROM parcours_hospitaliers p JOIN residents r ON r.id = p.resident_id LEFT JOIN etablissements h ON h.id = p.hopital_id
    WHERE p.etablissement_id = $1 AND ($2 = 'tous' OR p.statut = $2) ORDER BY p.statut, p.modifie_le DESC LIMIT 300`, [e.id, statut])).rows;
  for (const p of rows) {
    const prep = ['retour_annonce', 'retour_preparation', 'transport_retour', 'arrivee_retour'].includes(p.etape) ? await preparation(pool, p) : null;
    p.preparation = prep && prep.compteurs; p.actions = actionsEnAttente(p, p.derniere_info, prep);
  }
  const ouverts = rows.filter((p) => p.statut === 'ouvert');
  return { parcours: rows, compteurs: {
    ouverts: ouverts.length,
    hospitalises_confirmes: ouverts.filter((p) => p.presence === 'hospitalise' && p.presence_niveau === 'confirme').length,
    hors_residence: ouverts.filter((p) => RANG[p.etape] >= RANG.depart && RANG[p.etape] < RANG.arrivee_retour).length,
    retours_prevus: ouverts.filter((p) => ['retour_annonce', 'retour_preparation', 'transport_retour'].includes(p.etape)).length,
    actions: ouverts.reduce((n, p) => n + p.actions.length, 0) } };
}
async function fiche(pool, u, id) {
  const { p, e } = await lireParcours(pool, u, id);
  const ident = K.identiteAutorisee();
  const r = (await pool.query(`SELECT id, reference, presence, presence_niveau, presence_source, presence_maj_le, statut, lit_id ${ident ? ', prenom, nom' : ''} FROM residents WHERE id = $1`, [p.resident_id])).rows[0];
  const informations = (await pool.query(`SELECT i.*, x.nom AS par_nom, pa.destinataire_organisation AS par_passerelle_org FROM parcours_informations i LEFT JOIN utilisateurs x ON x.id = i.par
    LEFT JOIN passerelle_acces pa ON pa.id = i.par_passerelle WHERE i.parcours_id = $1 ORDER BY i.survenu_le, i.id`, [p.id])).rows.map((i) => ({ ...i, id: Number(i.id), corrige_id: i.corrige_id && Number(i.corrige_id) }));
  const corrigees = new Set(informations.filter((i) => i.corrige_id).map((i) => i.corrige_id));
  const taches = (await pool.query(`SELECT id, type, titre, statut, echeance, assigne_role, fait_le FROM taches_etab WHERE origine_type IN ('parcours', 'retour') AND origine_id = $1 ORDER BY cree_le`, [p.id])).rows;
  const interventions = (await pool.query(`SELECT id, numero, titre, statut, prevue_le, motif FROM interventions WHERE resident_id = $1 AND (parcours_id = $2 OR statut = 'reportee') ORDER BY cree_le`, [p.resident_id, p.id])).rows;
  const acces = (await pool.query(`SELECT id, destinataire_nom, destinataire_organisation, droits, expire_le, revoque_le, utilisations, derniere_utilisation_le FROM passerelle_acces WHERE objet = 'parcours' AND objet_id = $1 ORDER BY cree_le DESC`, [p.id])).rows;
  const prep = await preparation(pool, p);
  return { parcours: { ...p, hopital: await nomHopital(pool, p), etablissement: e.nom }, resident: r,
    informations: informations.map((i) => ({ ...i, corrigee: corrigees.has(i.id) })), preparation: prep, taches, interventions, acces_passerelle: acces,
    evenements: await EV.fil(pool, 'parcours', p.id), actions: actionsEnAttente(p, informations[informations.length - 1], prep), etapes: ETAPES };
}
/**
 * Fiche de liaison (mode autonome) : informations strictement nécessaires à la prise en charge, générées depuis le dossier
 * (aucune ressaisie). Identité nominative seulement en démonstration/recette ; aucune donnée clinique (Arrimo n'en contient pas).
 */
async function ficheLiaison(pool, u, id) {
  const { p, e } = await lireParcours(pool, u, id);
  const ident = K.identiteAutorisee();
  const r = (await pool.query(`SELECT r.reference, r.langue, r.accessibilite, r.date_naissance, r.prenom, r.nom, l.code AS chambre FROM residents r LEFT JOIN lits l ON l.id = r.lit_id WHERE r.id = $1`, [p.resident_id])).rows[0];
  const contacts = (await pool.query(`SELECT prenom, nom, relation, telephone, representant_legal FROM resident_contacts WHERE resident_id = $1 AND actif AND (contact_urgence OR representant_legal) ORDER BY rang LIMIT 3`, [p.resident_id])).rows;
  const responsable = (await pool.query('SELECT nom FROM utilisateurs WHERE id = $1', [u.id])).rows[0]?.nom;
  return {
    titre: 'Fiche de liaison', numero: p.numero, genere_le: new Date().toISOString(), genere_par: responsable,
    milieu_de_vie: { nom: e.nom, type: require('./types-etablissement').nomCourt(e, u.langue) },
    destination: await nomHopital(pool, p),
    resident: { reference: r.reference, langue: r.langue, accessibilite: r.accessibilite, chambre: r.chambre,
      ...(ident ? { prenom: r.prenom, nom: r.nom, date_naissance: r.date_naissance } : {}) },
    contacts: ident ? contacts : contacts.map((k) => ({ relation: k.relation, representant_legal: k.representant_legal })),
    avertissements: ['Aucune information clinique n’est transmise par Arrimo : joindre les documents cliniques par les canaux autorisés de l’établissement.',
      ...(ident ? [] : ['Identité nominative non incluse dans cet environnement : transmettre l’identité par le canal autorisé.'])],
  };
}

module.exports = { ETAPES, PREPARATION, ouvrir, avancer, informer, retourImprevu, majPreparation, preparation, liste, fiche, ficheLiaison, lireParcours, consigner, effets, EFFETS, actionsEnAttente };
