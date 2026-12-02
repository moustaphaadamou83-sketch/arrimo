'use strict';
/**
 * Module unique « Mouvements » des CHSLD (refonte CHSLD / LTC, 2 déc. 2026). Un seul écran, des filtres au lieu de sous-modules :
 * à traiter, arrivées, départs, en cours, historique ; types : CHSLD → hôpital, hôpital → CHSLD (NSA/ALC), CHSLD → CHSLD, retour
 * d'hospitalisation, sortie temporaire, retour à domicile, départ définitif, autre.
 * AUCUN moteur nouveau : lecture des moteurs existants (coordinations, demandes d'hébergement, résidents, transports). Chaque dossier
 * porte sa prochaine action, l'établissement qui doit agir, les heures réelles (étapes enregistrées) et l'écran détaillé qui l'ouvre.
 * Les compteurs sont calculés sur la même liste que celle affichée (jamais d'écart). Aucune donnée clinique.
 */
const { ErreurHttp } = require('./db');
const { exigerEtablissement } = require('./auth');

const ROLES = ['coordonnateur', 'admin_etab', 'gestionnaire', 'equipe_soins'];
const T = (L, fr, en) => (L === 'en' ? en : fr);

/** Prochaine action et état d'une coordination, du point de vue de cet établissement (origine ou destination). */
function etatCoordination(co, cote, L) {
  const a = (fr, en, etat, quiAgit) => ({ prochaine: T(L, fr, en), etat, agit: quiAgit });
  const fin = ['refusee', 'annulee', 'expiree'].includes(co.statut);
  if (fin) return a(co.statut === 'refusee' ? 'Demande refusée' : co.statut === 'annulee' ? 'Demande annulée' : 'Demande expirée', co.statut === 'refusee' ? 'Request declined' : co.statut === 'annulee' ? 'Request cancelled' : 'Request expired', 'termine', null);
  if (co.type === 'hospitalisation') {
    if (cote === 'origine') {
      if (co.statut === 'preparee') return a('Transmettre la demande à l’hôpital', 'Send the request to the hospital', 'a_traiter', 'origine');
      if (['envoyee', 'acceptee'].includes(co.statut)) return a('Confirmer le départ du résident', 'Confirm the resident’s departure', 'a_traiter', 'origine');
      if (co.statut === 'en_cours') return a('L’hôpital confirme la réception', 'Hospital confirms reception', 'en_cours', 'destination');
      // Hospitalisation reçue : en cours seulement pour la plus récente, tant que le résident est réellement hospitalisé
      if (co.plus_recente && ['hospitalise', 'retour_a_reintegrer'].includes(co.resident_statut)) return a('Résident hospitalisé : place conservée, retour à anticiper', 'Resident in hospital: bed held, plan the return', 'en_cours', 'origine');
      return a('Hospitalisation terminée', 'Hospital stay ended', 'termine', null);
    }
    if (['envoyee', 'acceptee'].includes(co.statut)) return a('Accuser réception ; le CHSLD confirme le départ', 'Acknowledge; the residence confirms departure', 'a_traiter', 'destination');
    if (co.statut === 'en_cours') return a('Confirmer la réception du résident', 'Confirm the resident’s arrival', 'a_traiter', 'destination');
    return a('Patient reçu à l’hôpital', 'Patient received at hospital', 'termine', null);
  }
  if (co.type === 'retour') {
    if (cote === 'destination') {
      if (co.statut === 'envoyee') return a('Accepter le retour et préparer la chambre', 'Accept the return and prepare the room', 'a_traiter', 'destination');
      if (co.statut === 'acceptee') return a(co.chambre_verifiee_le ? 'Chambre prête : attendre le départ de l’hôpital' : 'Vérifier que la chambre est prête', co.chambre_verifiee_le ? 'Room ready: await hospital departure' : 'Check that the room is ready', co.chambre_verifiee_le ? 'en_cours' : 'a_traiter', co.chambre_verifiee_le ? 'origine' : 'destination');
      if (co.statut === 'en_cours') return a('Confirmer l’arrivée du résident', 'Confirm the resident’s arrival', 'a_traiter', 'destination');
      if (!co.cloturee_le) return a('Réintégrer le résident dans sa chambre', 'Reinstate the resident in their room', 'a_traiter', 'destination');
      return a('Résident de retour', 'Resident back', 'termine', null);
    }
    if (['envoyee', 'acceptee'].includes(co.statut)) return a('Confirmer le départ vers le CHSLD', 'Confirm departure to the residence', co.statut === 'acceptee' ? 'a_traiter' : 'en_cours', 'origine');
    if (co.statut === 'en_cours') return a('Le CHSLD confirme l’arrivée', 'The residence confirms arrival', 'en_cours', 'destination');
    return a('Retour confirmé', 'Return confirmed', 'termine', null);
  }
  // transfert_chsld
  if (cote === 'origine') {
    if (['preparee', 'envoyee'].includes(co.statut)) return a('Attendre l’acceptation du CHSLD destinataire', 'Await acceptance by the receiving residence', 'en_cours', 'destination');
    if (co.statut === 'acceptee') return a('Préparer le résident et confirmer le départ', 'Prepare the resident and confirm departure', 'a_traiter', 'origine');
    if (co.statut === 'en_cours') return a('Le CHSLD destinataire confirme l’arrivée', 'The receiving residence confirms arrival', 'en_cours', 'destination');
    return a('Transfert terminé', 'Transfer completed', 'termine', null);
  }
  if (co.statut === 'envoyee') return a('Accepter ou refuser le transfert', 'Accept or decline the transfer', 'a_traiter', 'destination');
  if (co.statut === 'acceptee') return a('Préparer l’accueil ; attendre le départ', 'Prepare the welcome; await departure', 'en_cours', 'origine');
  if (co.statut === 'en_cours') return a('Confirmer l’arrivée du résident', 'Confirm the resident’s arrival', 'a_traiter', 'destination');
  return a('Résident accueilli', 'Resident welcomed', 'termine', null);
}

function etatDemande(dh, L) {
  const a = (fr, en, etat, agit) => ({ prochaine: T(L, fr, en), etat, agit });
  switch (dh.statut) {
    case 'recue': case 'en_verification': return a('Vérifier le dossier et proposer une place', 'Review the file and offer a bed', 'a_traiter', 'destination');
    case 'documents_manquants': return a('Documents manquants : relancer l’hôpital', 'Missing documents: follow up with the hospital', 'a_traiter', 'origine');
    case 'place_proposee': return a('Place proposée : attendre la confirmation de l’hôpital', 'Bed offered: await hospital confirmation', 'en_cours', 'origine');
    case 'acceptee': return a('Préparer l’accueil et confirmer l’arrivée', 'Prepare the welcome and confirm arrival', 'en_cours', 'destination');
    case 'admise': return a('Admission confirmée', 'Admission confirmed', 'termine', null);
    default: return a(dh.statut === 'refusee' ? 'Demande refusée' : 'Demande annulée', dh.statut === 'refusee' ? 'Request declined' : 'Request cancelled', 'termine', null);
  }
}

/** Liste unique des mouvements d'un établissement d'hébergement, avec compteurs calculés sur cette même liste. */
async function liste(pool, u, etabId, q = {}) {
  exigerEtablissement(u, etabId);
  if (!ROLES.includes(u.role)) throw new ErreurHttp(403, 'role_insuffisant');
  const L = u.langue === 'en' ? 'en' : 'fr';
  const jours = Math.min(Math.max(Number(q.jours) || 30, 1), 365);
  const dossiers = [];
  const nomsEtab = new Map((await pool.query('SELECT id, nom FROM etablissements')).rows.map((e) => [e.id, e.nom]));
  const identite = (r, voitNom) => ({ reference: r.reference || r.resident_ref, nom: voitNom && r.prenom ? `${r.prenom} ${r.nom}` : null, resident_id: voitNom ? r.resident_id : null });

  // 1. Coordinations (hospitalisation, retour, transfert inter-CHSLD) : même moteur, vu des deux côtés
  const cos = (await pool.query(`SELECT co.*, r.prenom, r.nom, r.reference, r.etablissement_id AS resident_etab, r.id AS resident_id, ux.nom AS cree_par_nom, r.statut AS resident_statut,
      co.id = (SELECT max(c2.id) FROM coordinations c2 WHERE c2.resident_id = co.resident_id AND c2.type = co.type) AS plus_recente,
      (SELECT min(e.date) FROM coordination_etapes e WHERE e.coordination_id = co.id AND e.statut = 'en_cours') AS depart_reel,
      (SELECT min(e.date) FROM coordination_etapes e WHERE e.coordination_id = co.id AND e.statut = 'recue') AS arrivee_reelle,
      (SELECT max(e.date) FROM coordination_etapes e WHERE e.coordination_id = co.id) AS derniere_etape
    FROM coordinations co JOIN residents r ON r.id = co.resident_id LEFT JOIN utilisateurs ux ON ux.id = co.cree_par
    WHERE (co.origine_id = $1 OR co.destination_id = $1)
      AND (co.statut IN ('preparee', 'envoyee', 'acceptee', 'en_cours') OR (co.type = 'retour' AND co.statut = 'recue' AND co.cloturee_le IS NULL)
        OR (co.type = 'hospitalisation' AND co.statut = 'recue' AND r.statut IN ('hospitalise', 'retour_a_reintegrer')
          AND co.id = (SELECT max(c2.id) FROM coordinations c2 WHERE c2.resident_id = co.resident_id AND c2.type = 'hospitalisation'))
        OR co.modifie_le > now() - make_interval(days => $2))
    ORDER BY co.modifie_le DESC LIMIT 400`, [etabId, jours])).rows;
  for (const co of cos) {
    const cote = co.origine_id === etabId ? 'origine' : 'destination';
    const e = etatCoordination(co, cote, L);
    const type = co.type === 'hospitalisation' ? 'chsld_hopital' : co.type === 'retour' ? 'retour_hospitalisation' : 'inter_chsld';
    const sens = co.type === 'retour' ? (cote === 'destination' ? 'arrivee' : 'depart') : cote === 'origine' ? 'depart' : 'arrivee';
    dossiers.push({ cle: `coordination:${co.id}`, numero: co.numero, type, sens, statut: co.statut, etat: e.etat,
      a_moi: e.agit === cote, prochaine_action: e.prochaine, agit: e.agit ? nomsEtab.get(e.agit === 'origine' ? co.origine_id : co.destination_id) : null,
      personne: identite(co, co.resident_etab === etabId), origine: nomsEtab.get(co.origine_id), destination: nomsEtab.get(co.destination_id),
      motif: co.motif_admin || null, urgence: co.urgence_declaree || null, cree_le: co.cree_le, accepte_le: co.acceptee_le || null,
      depart_reel: co.depart_reel || null, arrivee_reelle: co.arrivee_reelle || co.arrivee_le || null, prevu_le: co.retour_prevu_le || null,
      cree_par: co.cree_par_nom || null, maj_le: co.derniere_etape || co.modifie_le,
      ecran: co.type === 'transfert_chsld' ? 'c-reseau' : 'c-mouvements', coordination_id: co.id });
  }

  // 2. Demandes d'hébergement reçues (hôpital → CHSLD, admissions NSA/ALC) : une demande n'est jamais une admission confirmée
  const dhs = (await pool.query(`SELECT dh.*, r.prenom, r.nom, r.reference, r.id AS resident_id, eo.nom AS hopital, eo.type_etablissement AS origine_type
    FROM demandes_hebergement dh LEFT JOIN residents r ON r.id = dh.resident_id LEFT JOIN etablissements eo ON eo.id = dh.hopital_id
    WHERE dh.etablissement_id = $1 AND (dh.statut NOT IN ('admise', 'refusee', 'annulee') OR COALESCE(dh.modifie_le, dh.cree_le) > now() - make_interval(days => $2))
    ORDER BY dh.cree_le DESC LIMIT 300`, [etabId, jours])).rows;
  for (const dh of dhs) {
    const e = etatDemande(dh, L);
    dossiers.push({ cle: `demande:${dh.id}`, numero: dh.numero, type: dh.origine_type === 'hopital' || dh.hopital_id ? 'admission_nsa' : 'autre', sens: 'arrivee',
      statut: dh.statut, etat: e.etat, a_moi: e.agit === 'destination', prochaine_action: e.prochaine, agit: e.agit === 'destination' ? nomsEtab.get(etabId) : e.agit ? dh.hopital : null,
      personne: { reference: dh.reference || dh.reference_externe || null, nom: dh.prenom ? `${dh.prenom} ${dh.nom}` : null, resident_id: dh.resident_id || null },
      origine: dh.hopital || dh.provenance || null, destination: nomsEtab.get(etabId), motif: null, urgence: null, cree_le: dh.cree_le, accepte_le: null,
      depart_reel: null, arrivee_reelle: null, prevu_le: dh.depart_prevu_le || dh.arrivee_souhaitee || null, cree_par: null, maj_le: dh.modifie_le || dh.cree_le,
      ecran: 'c-demandes', demande_id: dh.id });
  }

  // 3. Sorties temporaires (absences) et départs définitifs, d'après le statut réel et les mouvements enregistrés du résident
  const res = (await pool.query(`SELECT r.id AS resident_id, r.prenom, r.nom, r.reference, r.statut, r.modifie_le,
      (SELECT m.date FROM resident_mouvements m WHERE m.resident_id = r.id AND m.type IN ('absence', 'sortie', 'transfert_sortant') ORDER BY m.id DESC LIMIT 1) AS depart_reel
    FROM residents r WHERE r.etablissement_id = $1 AND (r.statut = 'absent' OR (r.statut = 'sorti' AND r.modifie_le > now() - make_interval(days => $2)))`, [etabId, jours])).rows;
  for (const r of res) {
    const absent = r.statut === 'absent';
    dossiers.push({ cle: `resident:${r.resident_id}:${r.statut}`, numero: r.reference, type: absent ? 'sortie_temporaire' : 'depart_definitif', sens: 'depart',
      statut: r.statut, etat: absent ? 'en_cours' : 'termine', a_moi: absent, prochaine_action: absent ? T(L, 'Enregistrer le retour du résident', 'Record the resident’s return') : T(L, 'Départ définitif enregistré', 'Permanent departure recorded'),
      agit: absent ? nomsEtab.get(etabId) : null, personne: identite(r, true), origine: nomsEtab.get(etabId), destination: null, motif: null, urgence: null,
      cree_le: r.depart_reel || r.modifie_le, accepte_le: null, depart_reel: r.depart_reel || null, arrivee_reelle: null, prevu_le: null, cree_par: null, maj_le: r.modifie_le,
      ecran: 'c-residents', resident_id: r.resident_id });
  }

  // 3 bis. Départs prévisionnels : une prévision avec son niveau de confirmation et ses conditions restantes
  const prev = (await pool.query(`SELECT r.id AS resident_id, r.prenom, r.nom, r.reference, r.depart_prevu, ux.nom AS responsable
    FROM residents r LEFT JOIN utilisateurs ux ON ux.id = (r.depart_prevu->>'responsable_id')::int
    WHERE r.etablissement_id = $1 AND r.depart_prevu IS NOT NULL AND r.statut NOT IN ('sorti', 'transfere')`, [etabId])).rows;
  const CONF = { envisage: T(L, 'envisagé', 'considered'), probable: T(L, 'probable', 'likely'), confirme: T(L, 'confirmé', 'confirmed') };
  for (const r of prev) {
    const p = r.depart_prevu || {};
    dossiers.push({ cle: `depart_prevu:${r.resident_id}`, numero: r.reference, type: 'depart_definitif', sens: 'depart', statut: 'prevu', etat: 'en_cours', a_moi: true,
      prochaine_action: T(L, `Départ prévisionnel (${CONF[p.confirmation] || p.confirmation}) : ${p.conditions ? `conditions restantes — ${p.conditions}` : 'confirmer ou annuler'}`, `Planned departure (${CONF[p.confirmation] || p.confirmation}): ${p.conditions ? `remaining conditions — ${p.conditions}` : 'confirm or cancel'}`),
      agit: nomsEtab.get(etabId), personne: identite(r, true), origine: nomsEtab.get(etabId), destination: p.destination || null, motif: p.motif || null, urgence: null,
      cree_le: p.maj_le || null, accepte_le: null, depart_reel: null, arrivee_reelle: null, prevu_le: p.le ? `${p.le}T12:00:00` : null, cree_par: r.responsable || null, maj_le: p.maj_le || new Date().toISOString(),
      ecran: 'c-residents', resident_id: r.resident_id, prevision: true });
  }

  // 4. Transports sans dossier ci-dessus (retour à domicile, autres) : le transport reste une étape, jamais un dossier en double
  const trs = (await pool.query(`SELECT d.id, d.numero, d.statut, d.motif_transport, d.origine_id, d.destination_id, d.destination_libelle, d.resident_ref, d.cree_le, d.modifie_le,
      d.pris_en_charge_le, d.arrivee_le, d.heure_souhaitee
    FROM demandes_transport d WHERE (d.origine_id = $1 OR d.destination_id = $1) AND d.demande_hebergement_id IS NULL AND d.transfert_id IS NULL
      AND (d.statut NOT IN ('annulee', 'refusee') AND (d.terminee_le IS NULL OR d.modifie_le > now() - make_interval(days => $2)))
    ORDER BY d.cree_le DESC LIMIT 200`, [etabId, jours])).rows;
  for (const d of trs) {
    const fini = ['arrivee', 'terminee'].includes(d.statut);
    dossiers.push({ cle: `transport:${d.id}`, numero: d.numero, type: d.motif_transport === 'retour_domicile' ? 'domicile' : 'autre', sens: d.origine_id === etabId ? 'depart' : 'arrivee',
      statut: d.statut, etat: fini ? 'termine' : ['a_valider'].includes(d.statut) ? 'a_traiter' : 'en_cours', a_moi: d.statut === 'a_valider' && d.origine_id === etabId,
      prochaine_action: fini ? T(L, 'Transport terminé', 'Transport completed') : d.statut === 'a_valider' ? T(L, 'Vérifier et transmettre au CCS', 'Review and send to dispatch') : T(L, 'Suivre le transport (CCS et équipage)', 'Track the transport (dispatch and crew)'),
      agit: d.statut === 'a_valider' ? nomsEtab.get(d.origine_id) : null, personne: { reference: d.resident_ref, nom: null, resident_id: null },
      origine: nomsEtab.get(d.origine_id), destination: nomsEtab.get(d.destination_id) || d.destination_libelle || null, motif: null, urgence: null,
      cree_le: d.cree_le, accepte_le: null, depart_reel: d.pris_en_charge_le || null, arrivee_reelle: d.arrivee_le || null, prevu_le: d.heure_souhaitee || null, cree_par: null, maj_le: d.modifie_le,
      ecran: 'transports-planifies', transport_id: d.id });
  }

  // Transport lié à chaque dossier (une seule étape du même dossier) : numéro, statut, véhicule
  const ids = dossiers.filter((x) => x.demande_id).map((x) => x.demande_id);
  if (ids.length) {
    const t = (await pool.query(`SELECT DISTINCT ON (d.demande_hebergement_id) d.demande_hebergement_id, d.numero, d.statut, un.numero AS unite FROM demandes_transport d
      LEFT JOIN unites_secours un ON un.id = d.unite_id WHERE d.demande_hebergement_id = ANY($1::int[]) AND d.statut <> 'annulee' ORDER BY d.demande_hebergement_id, d.id DESC`, [ids])).rows;
    const m = new Map(t.map((x) => [x.demande_hebergement_id, x]));
    for (const x of dossiers) if (x.demande_id && m.has(x.demande_id)) { const tr = m.get(x.demande_id); x.transport = { numero: tr.numero, statut: tr.statut, unite: tr.unite }; }
  }

  const ordre = { a_traiter: 0, en_cours: 1, termine: 2 };
  dossiers.sort((a, b) => ordre[a.etat] - ordre[b.etat] || (b.a_moi - a.a_moi) || new Date(b.maj_le) - new Date(a.maj_le));
  const ouverts = dossiers.filter((x) => x.etat !== 'termine');
  const compteurs = {
    a_traiter: dossiers.filter((x) => x.etat === 'a_traiter').length,
    arrivees: ouverts.filter((x) => x.sens === 'arrivee').length,
    departs: ouverts.filter((x) => x.sens === 'depart').length,
    en_cours: dossiers.filter((x) => x.etat === 'en_cours').length,
    historique: dossiers.filter((x) => x.etat === 'termine').length,
    tous: dossiers.length,
    types: dossiers.reduce((s, x) => ({ ...s, [x.type]: (s[x.type] || 0) + 1 }), {}),
  };
  return { maintenant: new Date().toISOString(), jours, compteurs, dossiers };
}

module.exports = { liste, etatCoordination, etatDemande };
