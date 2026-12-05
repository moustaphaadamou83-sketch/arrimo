/**
 * Copilote Arrimo.
 * - Briefing et recommandations : calculés localement, explicables, chacun avec une action proposée.
 * - Questions : réponses locales ; mode IA facultatif (COPILOTE_IA_CLE) qui ne reçoit jamais de référence patient.
 * Le Copilote ne fait rien seul : chaque action passe par un humain et par les mêmes règles que l'interface.
 */
const s = require('./services');
const t = require('./terrain');
const { exigerEtablissement } = require('./auth');
const { tr, dico, traducteurTypes, duree, libellePriorite } = require('./langue');
const civ = require('./civieres');
const prev = require('./previsions');
const { questionPredefinie, agregatsIa } = require('./iaPrivee');

/** Briefing de l'établissement : niveau d'alerte, résumé et recommandations classées, dans la langue de l'utilisateur. */
async function briefing(pool, utilisateur, etabId) {
  exigerEtablissement(utilisateur, etabId);
  const L = utilisateur.langue;
  const etab = await s.etablissement(pool, etabId);
  s.exigerActif(etab);
  const [alerte, reseau, file, nettoyage, nsa, transferts, lits, nomType, urgence] = await Promise.all([
    t.niveauAlerte(pool, etabId, L),
    s.capaciteReseau(pool, utilisateur, etabId),
    t.fileAdmission(pool, utilisateur, etabId),
    t.fileNettoyage(pool, utilisateur, etabId),
    t.listeNsa(pool, utilisateur, etabId),
    s.listeTransferts(pool, utilisateur, etabId),
    s.litsEtablissement(pool, utilisateur, etabId),
    traducteurTypes(pool, L),
    civ.listeCivieres(pool, utilisateur, etabId),
  ]);
  const previsions = await prev.previsions(pool, utilisateur, etabId);
  const cfg = etab.config;
  const moi = reseau.etablissements.find((e) => e.moi);
  const recos = [];
  const plansCoordination = [];
  // groupe : les recommandations d'un même groupe sont fusionnées en une seule, avec la liste dépliable (voir plus bas)
  const ajouter = (priorite, titre, raison, action = null, groupe = null, court = null) => recos.push({ priorite, titre, raison, action, groupe, court });
  const type = (nom) => nomType(nom).toLowerCase();

  // 1. Patients qui attendent un lit (chaque lit proposé ne l'est qu'à un seul patient)
  const litsProposes = new Set();
  for (const d of file.filter((x) => x.statut === 'attente')) {
    const urgent = d.depasse; // seuil opérationnel ; aucune gravité clinique déduite d'une ancienne valeur P1
    if (d.lit_suggere && !litsProposes.has(d.lit_suggere.id)) {
      litsProposes.add(d.lit_suggere.id);
      ajouter(urgent ? 1 : 2, tr(L, 'r_assigner', { lit: d.lit_suggere.code, ref: d.patient_ref }),
        tr(L, 'r_assigner_raison', { type: type(d.type_nom), duree: duree(L, d.attente_min), prio: libellePriorite(d, L), prov: dico(L, 'provenance')[d.provenance] }),
        { type: 'assigner', demande_id: d.id, lit_id: d.lit_suggere.id, version: d.lit_suggere.version, libelle: tr(L, 'r_assigner_action') });
    } else {
      const rec = await s.recommander(pool, utilisateur, etabId, d.type_id, { ...t.besoinsDemande(d), groupe_age: d.groupe_age });
      plansCoordination.push(construirePlanCoordination(d, rec, L, nomType(d.type_nom)));
      const sug = rec.suggestions.find((x) => x.libres_confirmes && x.statut_route === 'calcule');
      const netType = nettoyage.find((n) => n.type_nom === d.type_nom && !litsProposes.has(n.id));
      if (netType) litsProposes.add(netType.id);
      if (netType) {
        ajouter(1, tr(L, 'r_nettoyer', { lit: netType.code }),
          tr(L, 'r_nettoyer_raison', { ref: d.patient_ref, type: type(d.type_nom), duree: duree(L, d.attente_min) }),
          netType.nettoyage_debut ? null : { type: 'debut_nettoyage', lit_id: netType.id, libelle: tr(L, 'r_nettoyer_action') }, 'nettoyer');
      }
      if (sug && (urgent || !netType)) {
        ajouter(urgent ? 1 : 2, tr(L, 'r_transferer', { ref: d.patient_ref, etab: sug.nom }),
          tr(L, 'r_transferer_raison', { etab: sug.nom, raison: sug.raison, pourquoi: sug.pourquoi ? ` ${sug.pourquoi}.` : '' }),
          { type: 'transferer', demande_id: d.id, destination_id: sug.etablissement_id, lit_id: sug.lit?.id, version: sug.lit?.version,
            libelle: tr(L, 'r_transferer_action', { etab: sug.nom }) });
      } else if (!sug && !netType) {
        ajouter(1, tr(L, 'r_aucun', { ref: d.patient_ref }), tr(L, 'r_aucun_raison', { km: cfg.rayon_km }));
      }
    }
  }

  // 1 bis. Disponibilité à côté : alertes des 30 dernières minutes, encore valables, pour un patient qui attend ce type de lit
  const alertes = (await pool.query(
    `SELECT DISTINCT ON (n.vars->>'etab_id', n.vars->>'type_id') n.vars, n.date,
            (SELECT count(*)::int FROM lits l WHERE l.etablissement_id = (n.vars->>'etab_id')::int
              AND l.type_id = (n.vars->>'type_id')::int AND l.etat = 'libre') AS libres
       FROM notifications n WHERE n.etablissement_id = $1 AND n.code = 'dispo_lit' AND n.date > now() - interval '30 minutes'
      ORDER BY n.vars->>'etab_id', n.vars->>'type_id', n.date DESC`, [etabId])).rows;
  const dejaProposees = new Set(recos.filter((r) => r.action?.demande_id).map((r) => r.action.demande_id));
  for (const a of alertes.filter((x) => x.libres > 0)) {
    const d = file.find((x) => x.statut === 'attente' && x.type_id === Number(a.vars.type_id) && !x.lit_suggere && !dejaProposees.has(x.id));
    if (!d) continue;
    dejaProposees.add(d.id);
    ajouter(d.depasse ? 1 : 2, tr(L, 'r_dispo', { type: nomType(a.vars.type_nom), etab: a.vars.etab, km: a.vars.km }),
      tr(L, 'r_dispo_raison', { il_y_a: duree(L, (Date.now() - new Date(a.date)) / 60000), n: a.libres, ref: d.patient_ref, attente: duree(L, d.attente_min) }),
      { type: 'recherche_reseau', demande_id: d.id, type_id: d.type_id, patient_ref: d.patient_ref, groupe_age: d.groupe_age, besoins: t.besoinsDemande(d), libelle: tr(L, 'r_dispo_action') });
  }

  // 2. Transferts qui attendent une réponse de notre part
  for (const tr0 of transferts) {
    if (tr0.statut === 'demande' && tr0.destination_id === etabId) {
      ajouter(tr0.urgent ? 1 : 2, tr(L, 'r_repondre', { numero: tr0.numero }),
        tr(L, 'r_repondre_raison', { origine: tr0.origine_nom, duree: duree(L, (Date.now() - new Date(tr0.date_demande)) / 60000),
          urgent: tr0.urgent ? tr(L, 'r_urgent') : '', lit: tr0.lit_code }),
        { type: 'transfert', transfert_id: tr0.id, etape: 'accepter', libelle: tr(L, 'r_repondre_action') });
    }
    // Le receveur ne crée aucun dossier : il prépare la chambre à partir de la référence, des besoins et de l'heure d'arrivée
    if (tr0.destination_id === etabId && ['validee', 'transport', 'en_route'].includes(tr0.statut) && !tr0.date_chambre_prete) {
      const besoins = Object.entries(tr0.besoins || {}).filter(([, v]) => v).map(([k]) => dico(L, 'besoin')[k]);
      const arrivee = tr0.arrivee_prevue
        ? tr(L, 'r_chambre_arrivee', { heure: s.heureLocale(L, tr0.arrivee_prevue, cfg.fuseau), duree: duree(L, (new Date(tr0.arrivee_prevue) - Date.now()) / 60000) })
        : tr(L, 'r_chambre_attente');
      ajouter(tr0.statut === 'en_route' ? 1 : 2, tr(L, 'r_chambre', { lit: tr0.lit_code, numero: tr0.numero }),
        tr(L, 'r_chambre_raison', { origine: tr0.origine_nom, ref: tr0.patient_ref, type: type(tr0.type_nom),
          besoins: besoins.length ? tr(L, 'r_chambre_besoins', { liste: besoins.join(', ') }) : '', arrivee }),
        { type: 'transfert', transfert_id: tr0.id, etape: 'chambre_prete', libelle: tr(L, 'r_chambre_action') });
    }
    if (tr0.statut === 'validee' && tr0.origine_id === etabId) {
      ajouter(2, tr(L, 'r_transport', { numero: tr0.numero }), tr(L, 'r_transport_raison', { dest: tr0.destination_nom }),
        { type: 'transfert', transfert_id: tr0.id, etape: 'transport', libelle: tr(L, 'r_transport_action') });
    }
    if (tr0.statut === 'en_route' && tr0.destination_id === etabId && tr0.arrivee_prevue
        && new Date(tr0.arrivee_prevue).getTime() < Date.now()) {
      ajouter(1, tr(L, 'r_retard_transfert', { numero: tr0.numero }),
        tr(L, 'r_retard_transfert_raison', { retard: duree(L, (Date.now() - new Date(tr0.arrivee_prevue)) / 60000), origine: tr0.origine_nom }),
        { type: 'aller', vue: 'transferts', libelle: tr(L, 'r_retard_transfert_action') });
    }
  }

  // Plan B OG : un refus récent relance la recherche avec les mêmes besoins, sans créer un transfert automatiquement.
  const refusRecents = transferts.filter((x) => x.statut === 'refuse' && x.origine_id === etabId && x.date_refus
    && Date.now() - new Date(x.date_refus).getTime() <= 60 * 60000)
    .sort((a, b) => new Date(b.date_refus) - new Date(a.date_refus)).slice(0, 3);
  for (const tr0 of refusRecents) {
    ajouter(1, tr(L, 'r_plan_b', { numero: tr0.numero }), tr(L, 'r_plan_b_raison', { etab: tr0.destination_nom, ref: tr0.patient_ref }),
      { type: 'plan_b', transfert_id: tr0.id, libelle: tr(L, 'r_plan_b_action') });
  }

  // 3. Lits immobilisés sans raison
  for (const l of lits.filter((x) => x.blocage_niveau === 'eleve' && x.etat === 'reserve' && !x.transfert_numero)) {
    ajouter(2, tr(L, 'r_reservation', { lit: l.code }), l.blocage_motif,
      { type: 'lit', lit_id: l.id, action: 'annuler', version: l.version, libelle: tr(L, 'r_reservation_action') }, 'reservation');
  }
  for (const n of nettoyage.filter((x) => x.genre === 'lit' && x.priorite !== 'haute' && Number(x.age_min) > 2 * x.nettoyage_cible_min)) {
    ajouter(2, tr(L, 'r_net_retard', { lit: n.code }), tr(L, 'r_net_retard_raison', { duree: duree(L, Number(n.age_min)), cible: duree(L, n.nettoyage_cible_min) }),
      { type: 'lit', lit_id: n.id, action: 'nettoyage_ok', version: n.version, libelle: tr(L, 'r_net_retard_action') }, 'net_retard');
  }

  // 4. Congés des 12 prochaines heures : les confirmer tôt permet de planifier nettoyage et admissions
  const finJour = new Date(Date.now() + 12 * 3600000);
  const congesJour = lits.filter((l) => l.etat === 'occupe' && l.sortie_prevue && new Date(l.sortie_prevue) <= finJour
    && new Date(l.sortie_prevue) >= Date.now() - 3600000 && l.conge_statut !== 'confirme' && !l.nsa_depuis);
  for (const l of congesJour.slice(0, 6)) {
    const heure = new Date(l.sortie_prevue).toLocaleTimeString(dico(L, 'locale'), { hour: '2-digit', minute: '2-digit', timeZone: cfg.fuseau });
    ajouter(3, tr(L, 'r_conge', { lit: l.code }), tr(L, 'r_conge_raison', { heure }),
      { type: 'conge', lit_id: l.id, statut: 'confirme', libelle: tr(L, 'r_conge_action') }, 'conge', tr(L, 'r_conge_court', { lit: l.code, heure }));
  }
  const depasses = lits.filter((l) => l.etat === 'occupe' && l.blocage_code === 'conge_depasse');
  if (depasses.length) {
    ajouter(2, tr(L, 'r_depasses', { n: depasses.length }), tr(L, 'r_depasses_raison', { n: depasses.length, lits: depasses.map((l) => l.code).join(', ') }));
  }

  // 4 bis. Urgence : patients sur civière
  const u = urgence.stats;
  if (u) {
    const occupees = urgence.civieres.filter((c) => c.etat === 'occupee');
    // Patients en corridor alors qu'une civière régulière est libre, ou en nettoyage
    const corridor = occupees.filter((c) => c.categorie === 'debordement').sort((a, b) => b.heures - a.heures);
    const libresReg = urgence.civieres.filter((c) => c.categorie === 'reguliere' && c.etat === 'libre');
    corridor.slice(0, libresReg.length).forEach((c, i) => {
      ajouter(2, tr(L, 'r_civ_deplacer', { ref: c.patient_ref, code: libresReg[i].code }),
        tr(L, 'r_civ_deplacer_raison', { de: c.code, duree: duree(L, c.heures * 60), code: libresReg[i].code }),
        { type: 'deplacer', civiere_id: c.id, vers_id: libresReg[i].id, version: libresReg[i].version, libelle: tr(L, 'r_civ_deplacer_action') });
    });
    const enAttenteCorridor = corridor.length - libresReg.length;
    if (enAttenteCorridor > 0) {
      for (const c of nettoyage.filter((x) => x.genre === 'civiere' && x.categorie === 'reguliere').slice(0, enAttenteCorridor)) {
        ajouter(2, tr(L, 'r_civ_nettoyer', { code: c.code }), tr(L, 'r_civ_nettoyer_raison', { n: enAttenteCorridor }),
          { type: 'civiere', civiere_id: c.id, action: 'nettoyage_ok', version: c.version, libelle: tr(L, 'r_civ_nettoyer_action') }, 'civ_nettoyer');
      }
    }
    // Patients sur civière depuis plus de 24 h sans demande de lit (le taux de l'urgence est déjà dans le bandeau : pas répété ici)
    for (const c of occupees.filter((x) => !x.demande_id && x.heures >= 24).sort((a, b) => b.heures - a.heures)) {
      ajouter(1, tr(L, 'r_civ_demande', { ref: c.patient_ref }), tr(L, 'r_civ_demande_raison', { code: c.code, duree: duree(L, c.heures * 60) }),
        { type: 'aller', vue: 'urgence', libelle: tr(L, 'r_civ_demande_action') }, 'civ_demande',
        tr(L, 'r_civ_demande_court', { ref: c.patient_ref, code: c.code, duree: duree(L, c.heures * 60) }));
    }
  }

  // 5. NSA
  if (nsa.total && nsa.taux > nsa.cible) {
    const longs = nsa.lits.filter((l) => l.jours >= 30);
    ajouter(2, tr(L, 'r_nsa', { taux: nsa.taux, cible: nsa.cible }),
      tr(L, 'r_nsa_raison', { n: nsa.total, longs: longs.length ? tr(L, 'r_nsa_longs', { n: longs.length }) : '',
        orient: Object.entries(nsa.par_orientation).map(([k, v]) => `${dico(L, 'orientation')[k] || k} ${v}`).join(', ') }));
  }

  // 6. Prévision de saturation et capacité perdue
  for (const u of moi.unites.filter((x) => x.risque === 'eleve')) {
    const rec = await s.recommander(pool, utilisateur, etabId, u.type_id);
    const sug = rec.suggestions.find((x) => x.libres_confirmes && x.statut_route === 'calcule');
    ajouter(2, tr(L, 'r_sature', { type: nomType(u.type_nom), h: cfg.horizon_h }),
      sug ? tr(L, 'r_sature_option', { etab: sug.nom, raison: sug.raison }) : tr(L, 'r_sature_aucun'));
  }
  // 6 bis. Saturation prévue (prévisions à 4 h, 12 h, 24 h), si elle n'est pas déjà signalée
  for (const u of previsions.unites) {
    const h = previsions.horizons.find((x) => u.horizons[x].sature);
    if (!h || moi.unites.some((x) => x.type_id === u.type_id && x.risque === 'eleve')) continue;
    const p = u.horizons[h];
    ajouter(h <= 4 ? 1 : 2, tr(L, 'r_prevision', { type: nomType(u.type_nom), h }),
      tr(L, 'r_prevision_raison', { manque: Math.max(0, -p.libres_prevus), marge: p.marge, liberations: p.liberations, arrivees: p.arrivees }));
  }
  if (previsions.civieres) {
    const p = previsions.civieres.horizons[12];
    if (p.taux >= cfg.seuil_civieres_rouge && previsions.civieres.taux < cfg.seuil_civieres_rouge) {
      ajouter(2, tr(L, 'r_prevision_civ', { taux: p.taux, h: 12 }), tr(L, 'r_prevision_civ_raison', { occ: p.occupees, marge: p.marge }));
    }
  }
  if (alerte.fermes_personnel) {
    ajouter(3, tr(L, 'r_fermes', { n: alerte.fermes_personnel }), tr(L, 'r_fermes_raison'));
  }

  // Regroupement : dès deux recommandations du même genre, une seule ligne avec la liste dépliable de ses éléments
  const groupes = new Map();
  // Arrimo Continuité : étapes de parcours en attente trop longtemps (signalées, jamais décidées)
  for (const x of await require('./continuite').enAttente(pool, utilisateur, etabId).catch(() => [])) {
    ajouter(2, tr(L, 'r_continuite', { ref: x.resident_ref, etape: tr(L, `ct_${x.etape}`), min: duree(L, x.minutes) }), tr(L, 'r_continuite_raison', { qui: x.attente || '', numero: x.numero }),
      null, 'continuite', tr(L, 'r_continuite', { ref: x.resident_ref, etape: tr(L, `ct_${x.etape}`), min: duree(L, x.minutes) }));
  }
  for (const r of recos) if (r.groupe) groupes.set(r.groupe, [...(groupes.get(r.groupe) || []), r]);
  for (const [g, items] of groupes) {
    if (items.length < 2) continue;
    const i = recos.indexOf(items[0]);
    const commune = g === 'civ_demande' ? items[0].action : null;   // une seule action pour tout le groupe (ouvrir l'urgence)
    recos.splice(i, 1, {
      priorite: Math.min(...items.map((x) => x.priorite)), titre: tr(L, `g_${g}`, { n: items.length }), raison: tr(L, `g_${g}_raison`), action: commune,
      details: items.map((x) => (x.court ? { titre: x.court, action: commune ? null : x.action } : { titre: x.titre, raison: x.raison, action: commune ? null : x.action })),
    });
    for (const x of items.slice(1)) recos.splice(recos.indexOf(x), 1);
  }
  for (const r of recos) { delete r.groupe; delete r.court; }
  recos.sort((a, b) => a.priorite - b.priorite);
  const prevus = moi.unites.reduce((a, u) => a + (u.prevus || 0), 0);
  const libres = moi.unites.reduce((a, u) => a + u.libres, 0);
  const enAttente = file.filter((d) => d.statut === 'attente').length;
  const resume = tr(L, 'resume', { niveau: dico(L, L === 'en' ? 'niveau_maj' : 'niveau')[alerte.niveau], p: alerte.pression, libres, prevus,
    h: cfg.horizon_h, attente: enAttente, net: nettoyage.length, nsa: nsa.total, taux: nsa.taux,
    longue: alerte.attente_longue ? tr(L, 'resume_longue', { n: alerte.attente_longue, h: Math.round(cfg.attente_admission_max_min / 60) }) : '' })
    + (u ? tr(L, 'resume_urgence', { occ: u.occupees, fonc: u.fonctionnelles, taux: u.taux, h24: u.plus_24h }) : '');
  // Vue d'ensemble : tout ce que le Copilote suit
  const actifs = transferts.filter((x) => !['recu', 'refuse'].includes(x.statut));
  const chambres = new Map();
  for (const l of lits) { const k = `${l.unite}|${l.chambre}`; chambres.set(k, (chambres.has(k) ? chambres.get(k) : true) && l.etat === 'libre'); }
  const proches = reseau.etablissements.filter((e) => !e.moi && e.distance_km <= etab.rayon_alerte_km);
  const vue = {
    lits: { libres: lits.filter((l) => l.etat === 'libre').length, occupes: lits.filter((l) => l.etat === 'occupe').length,
      nettoyage: lits.filter((l) => l.etat === 'nettoyage').length, fermes: lits.filter((l) => l.etat === 'indispo').length },
    chambres: { total: chambres.size, libres: [...chambres.values()].filter(Boolean).length },
    civieres: u ? { occupees: u.occupees, fonctionnelles: u.fonctionnelles, taux: u.taux, plus_24h: u.plus_24h } : null,
    file: { attente: file.filter((d) => d.statut === 'attente').length, assignees: file.filter((d) => d.statut === 'assignee').length },
    transferts: { entrants: actifs.filter((x) => x.destination_id === etabId).length, sortants: actifs.filter((x) => x.origine_id === etabId).length },
    nsa: nsa.total, nettoyage: nettoyage.length,
    proches: { etablissements: proches.length, avec_place: proches.filter((e) => e.unites.some((x) => x.libres > 0)).length, rayon_km: etab.rayon_alerte_km,
      libres: proches.reduce((a, e) => a + e.unites.reduce((b, x) => b + x.libres, 0), 0) },
  };
  return { etablissement: etab.nom, genere_le: new Date().toISOString(), alerte, resume, recommandations: recos,
    plans_coordination: plansCoordination, vue, previsions };
}

/**
 * Plan en lecture seule dérivé des capacités partagées. Il propose des démarches,
 * sans créer de tâche, contacter un service, réserver un lit ou orienter un patient.
 */
function construirePlanCoordination(demande, recherche, langue = 'fr', typeTraduit = demande.type_nom) {
  const alternatives = recherche.suggestions.map((x) => {
    const confirme = Number(x.libres_confirmes) > 0;
    const avecTrajet = x.statut_route === 'calcule';
    const actions = [];
    if (!confirme && (Number(x.libres_non_confirmes) > 0 || Number(x.libres_perimes) > 0)) {
      actions.push({ type: 'confirmer_capacite', libelle: tr(langue, 'og_plan_action_confirmer'), statut: tr(langue, 'og_plan_statut_a_entreprendre'),
        responsable: tr(langue, 'og_plan_role_receveur'), echeance: null,
        motif: tr(langue, Number(x.libres_perimes) > 0 ? 'og_plan_motif_perime' : 'og_plan_motif_non_confirme') });
    }
    if (Number(x.prevus) > 0) {
      actions.push({ type: 'suivre_prevision', libelle: tr(langue, 'og_plan_action_prevision'), statut: tr(langue, 'og_plan_statut_prevision'),
        responsable: tr(langue, 'og_plan_role_receveur'), echeance: null, motif: tr(langue, 'og_plan_motif_prevision', { n: x.prevus }) });
    }
    if (x.capacite?.nettoyage > 0) {
      actions.push({ type: 'suivre_nettoyage', libelle: tr(langue, 'og_plan_action_nettoyage'), statut: tr(langue, 'og_plan_statut_a_verifier'),
        responsable: tr(langue, 'og_plan_role_entretien'), echeance: null, motif: tr(langue, 'og_plan_motif_nettoyage', { n: x.capacite.nettoyage }) });
    }
    if (confirme && avecTrajet) {
      actions.push({ type: 'demande_transfert', libelle: tr(langue, 'og_plan_action_transfert'), statut: tr(langue, 'og_plan_statut_decision_humaine'),
        responsable: tr(langue, 'og_plan_role_coordonnateurs'), echeance: null, motif: tr(langue, 'og_plan_motif_transfert') });
    }
    const etat = confirme ? tr(langue, avecTrajet ? 'og_plan_etat_confirme_route' : 'og_plan_etat_confirme_sans_route')
      : Number(x.libres_perimes) > 0 ? tr(langue, 'og_plan_etat_perime')
        : Number(x.libres_non_confirmes) > 0 ? tr(langue, 'og_plan_etat_non_confirme')
          : Number(x.prevus) > 0 ? tr(langue, 'og_plan_etat_prevision') : tr(langue, 'og_plan_etat_aucune');
    return {
      etablissement_id: x.etablissement_id, etablissement: x.nom, etat,
      capacites: { lits_confirmes: Number(x.libres_confirmes) || 0, libres_non_confirmes: Number(x.libres_non_confirmes) || 0,
        libres_perimes: Number(x.libres_perimes) || 0, prevus: Number(x.prevus) || 0,
        nettoyage: x.capacite?.nettoyage ?? null, partage: x.partage },
      trajet: { statut: x.statut_route || 'indisponible', distance_km: x.distance_km, duree_min: x.minutes_route,
        fournisseur: x.confirmation?.routeur || null, actualise_le: x.confirmation?.route_actualise_le || null },
      saturation: { niveau: x.niveau, pression: x.pression, simulation: x.simulation },
      demandes_admission_en_attente: x.demandes_admission_en_attente,
      transferts_a_repondre: x.transferts_a_repondre,
      compatibilite: Number(x.libres_confirmes) > 0 ? tr(langue, 'og_plan_compatibilite_confirmee') : tr(langue, 'og_plan_compatibilite_a_confirmer'),
      contraintes_personnel_equipement: tr(langue, 'og_plan_contraintes_absentes'),
      actions,
    };
  });
  const aConfirmer = alternatives.some((x) => x.capacites.lits_confirmes > 0);
  return {
    demande_id: demande.id,
    type_unite: typeTraduit,
    attente_min: Math.round(Number(demande.attente_min) || 0),
    genere_le: recherche.capacite_verifiee_le,
    alternatives,
    escalade: !aConfirmer ? { statut: tr(langue, 'og_plan_statut_a_decider'), responsable: tr(langue, 'og_plan_role_reseau'), echeance: null,
      motif: tr(langue, alternatives.length ? 'og_plan_motif_escalade' : 'og_plan_motif_aucun_candidat') } : null,
    limites: ['og_plan_limite_actions', 'og_plan_limite_donnees', 'og_plan_limite_clinique'].map((cle) => tr(langue, cle)),
  };
}

/** Vue réseau : où ça déborde, où il reste de la place, et quels délestages proposer. */
async function briefingReseau(pool, utilisateur, depuisId) {
  const L = utilisateur.langue;
  const reseau = await s.capaciteReseau(pool, utilisateur, depuisId);
  const nomType = await traducteurTypes(pool, L);
  const etabs = [];
  for (const e of reseau.etablissements) {
    etabs.push({ ...e, alerte: await t.niveauAlerte(pool, e.id, L) });
  }
  const tension = etabs.filter((e) => ['orange', 'rouge'].includes(e.alerte.niveau));
  const delestages = [];
  for (const e of tension) {
    for (const u of e.unites.filter((x) => x.risque === 'eleve' || x.libres === 0)) {
      const cible = etabs.filter((x) => x.id !== e.id && ['vert', 'jaune'].includes(x.alerte.niveau))
        .map((x) => ({ x, u2: x.unites.find((v) => v.type_id === u.type_id) }))
        .filter(({ u2 }) => u2 && u2.libres > 0)
        .sort((a, b) => a.x.distance_km - b.x.distance_km || b.u2.libres - a.u2.libres)[0];
      if (cible) {
        delestages.push({ de: e.nom, vers: cible.x.nom, type: nomType(u.type_nom), libres_cible: cible.u2.libres,
          raison: tr(L, 'delestage', { de: e.nom, niveau: dico(L, 'niveau')[e.alerte.niveau], vers: cible.x.nom, n: cible.u2.libres,
            type: nomType(u.type_nom).toLowerCase() }) });
      }
    }
  }
  return {
    etablissements: etabs.map((e) => ({ id: e.id, nom: e.nom, ville: e.ville, moi: e.moi, partage: e.partage, distance_km: e.distance_km,
      niveau: e.alerte.niveau, pression: e.alerte.pression, libres: e.unites.reduce((a, u) => a + u.libres, 0),
      en_attente: e.moi || e.partage === 'complet' ? e.alerte.en_attente : null, urgence: e.urgence })),
    delestages,
  };
}

/* ------------------------------------------------------------------ questions */
function sansPatients(objet) {
  return JSON.parse(JSON.stringify(objet, (k, v) => {
    // Audit du 5 déc. 2026 : aucune référence de patient ni de résident, aucune identité, quel que soit le format du pays
    if (['patient_ref', 'resident_ref', 'reference', 'prenom', 'nom_patient', 'date_naissance', 'identite'].includes(k)) return undefined;
    if (typeof v === 'string') return v.replace(/\b[A-Z]{1,3}-\d{4,6}\b/g, '[réf.]');
    return v;
  }));
}

async function questionIa(contexte, question, fetchImpl = fetch, langue = 'fr') {
  const cle = process.env.COPILOTE_IA_CLE;
  const instruction = questionPredefinie(question);
  if (!cle || !instruction) return '';
  const donnees = agregatsIa(contexte);
  const r = await fetchImpl(process.env.COPILOTE_IA_URL || 'https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    headers: { 'content-type': 'application/json', 'x-api-key': cle, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: process.env.COPILOTE_IA_MODELE || 'claude-sonnet-5-5',
      max_tokens: 700,
      system: `Tu es OG, le Copilote d’Arrimo, outil de gestion des lits et des transferts entre hôpitaux. ${tr(langue, 'ia_langue')}, `
        + 'brièvement, uniquement à partir des données fournies. Si l’information manque, dis-le. Ne donne jamais d’avis médical. '
        + 'Tu ne peux exécuter aucune action : propose, et rappelle que l’utilisateur valide dans Arrimo.',
      messages: [{ role: 'user', content: `Données actuelles (JSON) :\n${JSON.stringify(donnees)}\n\nQuestion prédéfinie : ${instruction}` }],
    }),
  });
  if (!r.ok) throw new Error(`IA indisponible (${r.status})`);
  const data = await r.json();
  return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
}

/** Réponse d'OG, dans la langue de la question ; `langue` indique au navigateur la langue du texte (et donc de la voix). */
/** Recherche universelle par OG (26 nov. 2026) : numéro de transport (DT-…), de préalerte (PA-…) ou ambulance nommée ; null sinon. */
async function rechercheMouvement(pool, utilisateur, etabId, q, L) {
  // Recherche universelle par OG (26 nov. 2026), avant les modules : un numéro exact est plus précis qu'une question générale.
  // Hôpitaux et établissements d'hébergement : transport (DT-…), préalerte (PA-…) ou ambulance nommée. Mêmes résultats et mêmes
  // permissions que la barre de recherche ; OG montre les faits trouvés et ouvre l'écran, il ne décide rien.
  const mvt = q.match(/\b(?:DT|PA)-\d{1,12}\b/i) || q.match(/\b(?:ambulance|unit[ée]|mission|v[ée]hicule|vehicle)\s+(?:de\s+|du\s+|d['’]\s*|of\s+)?([A-Z]{1,5}-?\d{1,6}(?:-\d{1,4})?)\b/i);
  if (mvt) {
    const terme = (mvt[1] || mvt[0]).toUpperCase();
    const r = await require('./recherche').rechercher(pool, utilisateur, etabId, terme).catch(() => null);
    const trouves = (r?.resultats || []).filter((x) => ['transport', 'transfert', 'prealerte'].includes(x.type)).slice(0, 5);
    if (r) {
      const TY = L === 'en' ? { transport: 'transport', transfert: 'transfer', prealerte: 'pre-alert' } : { transport: 'transport', transfert: 'transfert', prealerte: 'préalerte' };
      const ligne = (x) => `${x.reference} (${TY[x.type]}${x.lieu ? `, ${x.lieu}` : ''}${x.clos ? (L === 'en' ? ', closed' : ', clos') : ''})`;
      return { mode: 'local', sources: [], intentions: ['recherche'], ...(trouves[0] ? { ouvrir: trouves[0].onglet } : {}),
        reponse: trouves.length
          ? (L === 'en' ? `Found for “${terme}”: ${trouves.map(ligne).join('; ')}.` : `Trouvé pour « ${terme} » : ${trouves.map(ligne).join(' ; ')}.`)
          : (L === 'en' ? `Nothing found for “${terme}” in this facility.` : `Rien trouvé pour « ${terme} » dans cet établissement.`) };
    }
  }
  return null;
}
/** OG temporel (27 nov. 2026) : durée en cours d'une ressource nommée (civière, lit) ou escalades actives, depuis Chrono (lecture seule). */
async function reponseTemporelle(pool, utilisateur, etabId, q, L) {
  const escalades = /\b(escalades?|alertes?)\b.*\b(actives?|en cours|ouvertes?|encore)\b|\b(active|open|ongoing)\s+(escalations?|alerts?)\b/i.test(q);
  const code = /\b(depuis combien|combien de temps|how long|since when)\b/i.test(q) && (q.match(/\b([A-Z]{1,5}-\d{1,6}[A-Z]?)\b/i) || [])[1];
  // Patients et séjours (Chrono) : « combien de patients en escalade / en vigilance ? »
  const sejours = /\bpatients?\b.*\b(escalade|vigilance|seuil|dépass|depass|retard)|\b(escalat|watch|overdue)\w*\b.*\bpatients?\b|\bpatients?\b.*\b(escalat|watch|overdue)/i.test(q);
  if (!escalades && !code && !sejours) return null;
  let d; try { d = await require('./chrono-universel').universel(pool, utilisateur, etabId); } catch { return null; }
  const { hhmmss } = { hhmmss: (ms) => { const t = Math.floor(ms / 1000); const j = Math.floor(t / 86400); const p = (n) => String(n).padStart(2, '0'); return `${j ? `${j} ${L === 'en' ? 'd' : 'j'} ` : ''}${p(Math.floor((t % 86400) / 3600))}:${p(Math.floor((t % 3600) / 60))}:${p(t % 60)}`; } };
  const NIV = L === 'en' ? { vert: 'normal', orange: 'watch', rouge: 'escalation', gris: 'unknown', bleu: 'in progress, no threshold' } : { vert: 'normal', orange: 'vigilance', rouge: 'escalade', gris: 'inconnu', bleu: 'en cours, sans seuil' };
  const ETAPE = L === 'en' ? { urgence_civiere: 'in the emergency department on a stretcher', attente_lit: 'waiting for a bed', lit_assigne: 'bed assigned, awaiting move', hospitalise: 'admitted', nsa: 'ALC', conge_prevu: 'discharge planned' }
    : { urgence_civiere: 'à l’urgence sur civière', attente_lit: 'en attente de lit', lit_assigne: 'lit assigné, en attente du déplacement', hospitalise: 'hospitalisé', nsa: 'NSA', conge_prevu: 'congé prévu' };
  const ou = (x) => [x.departement, x.unite, x.chambre ? `${L === 'en' ? 'room' : 'ch.'} ${x.chambre}` : null, x.ressource].filter(Boolean).join(' · ');
  if (code) {
    const p = d.patients.find((i) => String(i.reference || '').toUpperCase() === code.toUpperCase());
    if (p) {
      const et = p.depuis ? hhmmss(Date.now() - new Date(p.depuis).getTime()) : (L === 'en' ? 'unknown' : 'inconnue');
      const tot = p.sejour_depuis ? hhmmss(Date.now() - new Date(p.sejour_depuis).getTime()) : (L === 'en' ? 'unknown' : 'inconnue');
      return { mode: 'local', intentions: ['chrono'], sources: ['chrono'], ouvrir: 'chrono',
        reponse: L === 'en' ? `Fact (Chrono): ${p.reference} — ${ETAPE[p.etape]} for ${et}; stay ${tot} (${ou(p)}; level: ${NIV[p.niveau] || p.niveau}). Operational time thresholds, never a clinical priority.`
          : `Fait (Chrono) : ${p.reference} — ${ETAPE[p.etape]} depuis ${et} ; séjour ${tot} (${ou(p)} ; niveau : ${NIV[p.niveau] || p.niveau}). Seuils de temps opérationnels, jamais une priorité clinique.` };
    }
    const x = d.capacites.find((i) => String(i.ressource || '').toUpperCase() === code.toUpperCase());
    if (!x) return null;
    const duree = x.depuis ? hhmmss(Date.now() - new Date(x.depuis).getTime()) : (L === 'en' ? 'unknown' : 'inconnue');
    return { mode: 'local', intentions: ['chrono'], sources: ['chrono'], ouvrir: 'chrono',
      reponse: L === 'en' ? `Fact (Chrono): ${x.ressource} — ${x.phase.replace(/_/g, ' ')} for ${duree} (level: ${NIV[x.niveau]}). Indicative thresholds, never a clinical priority.`
        : `Fait (Chrono) : ${x.ressource} — ${x.phase.replace(/_/g, ' ')} depuis ${duree} (niveau : ${NIV[x.niveau]}). Seuils indicatifs, jamais une priorité clinique.` };
  }
  if (sejours && !escalades) {
    const r = d.patients.filter((x) => x.niveau === 'rouge'); const o = d.patients.filter((x) => x.niveau === 'orange');
    const top = [...r, ...o].slice(0, 3).map((x) => `${x.reference} (${ETAPE[x.etape]}, ${x.depuis ? hhmmss(Date.now() - new Date(x.depuis).getTime()) : '—'})`);
    return { mode: 'local', intentions: ['chrono'], sources: ['chrono'], ouvrir: 'chrono',
      reponse: L === 'en' ? `Fact (Chrono): patients present: ${d.patients.length}; on watch: ${o.length}; in escalation: ${r.length}.${top.length ? ` First: ${top.join('; ')}.` : ''} Time thresholds only, never a clinical priority.`
        : `Fait (Chrono) : patients présents : ${d.patients.length} ; en vigilance : ${o.length} ; en escalade : ${r.length}.${top.length ? ` En premier : ${top.join(' ; ')}.` : ''} Seuils de temps seulement, jamais une priorité clinique.` };
  }
  const a = d.alertes; const top = a.slice(0, 3).map((x) => `${x.titre} (${x.depuis ? hhmmss(Date.now() - new Date(x.depuis).getTime()) : '—'})`);
  return { mode: 'local', intentions: ['chrono'], sources: ['chrono'], ouvrir: 'chrono',
    reponse: a.length ? (L === 'en' ? `Fact: active alerts or escalations: ${a.length}. Oldest: ${top.join('; ')}.` : `Fait : alertes ou escalades actives : ${a.length}. Les plus anciennes : ${top.join(' ; ')}.`)
      : (L === 'en' ? 'Fact: no active alert or escalation.' : 'Fait : aucune alerte ni escalade active.') };
}
async function question(pool, utilisateur, etabId, q, fetchImpl, patientContexteId) {
  const L = require('./og-localisation').langueDemandee(q, utilisateur.langue);
  // Territoire (cinq périmètres Chrono, résumé, comparaison, prévisions, questions de suite) : moteur Chrono, mêmes permissions.
  // Il ne répond qu'à ses sujets (périmètre nommé, résumé, comparaison…) ; toute autre question suit le parcours habituel d'OG.
  if (utilisateur.role !== 'entretien') {
    require('./auth').exigerEtablissement(utilisateur, etabId);
    const terr = await require('./og-territoire').repondre(pool, { ...utilisateur, langue: L }, etabId, q, L).catch((e) => { if (e && e.statut) return null; throw e; });
    if (terr) return { ...terr, langue: L };
    // Continuité des soins (4 déc. 2026) : hospitalisés, retours, interventions non confirmées, transports, relève, blocages ; sources affichées
    const cont = await require('./continuite-vue').og(pool, { ...utilisateur, langue: L }, etabId, q, L);
    if (cont) return { ...cont, langue: L };
  }
  // Entretien : OG répond sur les chambres, préparations et messages seulement (permissions minimales), jamais sur le reste
  if (utilisateur.role === 'entretien') {
    const r0 = await require('./og-flux').repondre(pool, { ...utilisateur, langue: L }, etabId, q, L);
    return { ...(r0 || { mode: 'local', reponse: L === 'en' ? 'I can answer about rooms to prepare, a room’s status and your messages. Other information is not available to your role.' : 'Je peux répondre sur les chambres à préparer, l’état d’une chambre et vos messages. Les autres informations ne sont pas accessibles à votre rôle.', sources: ['arrimo'], intentions: ['hors_role'] }), langue: L };
  }
  // OG central : réponses opérationnelles transverses (Flux, transport, chambres, préalertes, admissions, Connect), pour tous les établissements
  const central = await require('./og-flux').repondre(pool, { ...utilisateur, langue: L }, etabId, q, L).catch((e) => { if (e && e.statut) return null; throw e; });
  if (central) return { ...central, langue: L };
  // Durées Chrono (ressource nommée, escalades actives) : faits mesurés, écran Chrono à ouvrir
  const tempo = await reponseTemporelle(pool, utilisateur, etabId, q, L); if (tempo) return { ...tempo, langue: L };
  // Numéro de transport, de préalerte ou d'ambulance que l'OG central n'a pas traité : recherche universelle (avant les modules)
  const mvt = await rechercheMouvement(pool, utilisateur, etabId, q, L); if (mvt) return { ...mvt, langue: L };
  const r = await repondreQuestion(pool, { ...utilisateur, langue: L }, etabId, q, fetchImpl, patientContexteId, L);
  return r && typeof r === 'object' ? { ...r, langue: L } : r;
}

async function repondreQuestion(pool, utilisateur, etabId, q, fetchImpl, patientContexteId, L) {
  // CHSLD : même moteur et mêmes droits, intentions propres à l'hébergement (src/og-chsld.js)
  const type = (await pool.query('SELECT type_etablissement FROM etablissements WHERE id = $1', [etabId])).rows[0]?.type_etablissement;
  // Modules du chantier (20 nov. 2026) : urgences en direct, transferts, transport, bourse, listes d'attente, mode crise ; mêmes droits
  { require('./auth').exigerEtablissement(utilisateur, etabId); const m = await require('./og-modules').repondre(pool, utilisateur, etabId, q, L); if (m) return m; }
  if (type === 'chsld') { require('./auth').exigerEtablissement(utilisateur, etabId); return require('./og-chsld').repondre(pool, utilisateur, etabId, q, L); }
  // Hôpital : Liaison CHSLD (arrivées, accueil, retours), mêmes droits que le module ; null si la question n'en relève pas
  // Hôpital : Liaison Secours (préalertes des ambulances), mêmes droits que le module ; null si la question n'en relève pas
  if (type === 'hopital' || !type) { require('./auth').exigerEtablissement(utilisateur, etabId); const secours = await require('./og-secours').repondre(pool, utilisateur, etabId, q, L); if (secours) return secours; }
  if (type === 'hopital' || !type) { require('./auth').exigerEtablissement(utilisateur, etabId); const liaison = await require('./og-liaison').repondre(pool, utilisateur, etabId, q, L); if (liaison) return liaison; }
  // Intégration (DSN, DME, FHIR, HL7, webhooks) : comment Arrimo s'arrime, sans remplacer les systèmes en place
  if (/\b(dsn|dossier sante numerique|dossier de sante numerique|digital health record|fhir|hl7|webhooks?|integration|integrer|s.?arrime\w*|arrimer|interfac\w+ (avec|with)|connect\w* (a|au|aux|with|to) (notre|nos|votre|vos|our|your|leur|leurs))\b/.test(String(q || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase())) {
    const en = L === 'en';
    return { mode: 'local', intentions: ['integration'], sources: ['arrimo'], reponse: en
      ? 'Arrimo does not replace your systems (EMR, patient record, dispatch, Digital Health Record): it connects alongside them, per client, limited to that client’s data, revocable and logged. Available: HL7 v2 ADT over HTTPS, ADT JSON, FHIR R4 read, signed webhooks, Arrimo Connect v1, CSV import. For the Digital Health Record: through your interface engine, FHIR or webhooks, only after authorization, privacy assessment and testing. Details: /integration'
      : 'Arrimo ne remplace pas vos systèmes (DME, dossier patient, répartition, Dossier santé numérique) : il s’y arrime à côté, client par client, limité aux données du client, désactivable et journalisé. Disponible : HL7 v2 ADT sur HTTPS, ADT JSON, FHIR R4 en lecture, webhooks signés, Arrimo Connect v1, import CSV. Pour le DSN : par votre moteur d’interface, FHIR ou des webhooks, seulement après autorisation, évaluation de la vie privée (Loi 25) et essais en recette. Détails : /integration' };
  }
  // Guide d'utilisation : étapes et écran à ouvrir, selon les modules actifs de l'établissement.
  const og_guide = require('./og-guide');
  if (og_guide.guider(q, L, {})) {
    const modules = (await pool.query('SELECT modules FROM etablissements WHERE id=$1', [etabId])).rows[0]?.modules || {};
    return og_guide.guider(q, L, modules);
  }
  // Actions : OG propose une carte à confirmer ; les décisions de niveau 4 sont refusées quelle que soit la formulation.
  const action = require('./og-intentions-actions').detecter(q);
  if (action) return action.refus
    ? { mode: 'local', reponse: L === 'en' ? 'OG cannot do this: it is a human decision (clinical, irreversible or about access rights). I can show the relevant information or prepare a request for the responsible person.' : 'OG ne peut pas faire cela : c’est une décision humaine (clinique, irréversible ou sur les droits). Je peux afficher les informations utiles ou préparer une demande pour la personne responsable.', sources: [], intentions: ['action_interdite'] }
    : { mode: 'local', reponse: L === 'en' ? 'Here is a proposal to review. Nothing happens until you confirm.' : 'Voici une proposition à vérifier. Rien n’est fait avant votre confirmation.', sources: [], intentions: ['action'], proposition: action };
  const patients=require('./og-recherche-patients');
  // Référence explicite : patient, transfert, admission, ou code de lit ou de civière (MED-204A, URG-02, SI-108).
  const identifiantExplicite=/\b(?:P|TR)-\d{1,12}\b|\bpatient\s+(?:interne|id)\s*\d+\b|\badmission\s*(?:n[°o]\s*|#\s*)\d+\b|\b[A-Z][A-Z0-9]{1,5}-\d{1,6}[A-Z]?\b/.test(q);
  // Une référence explicite relève du suivi (mêmes contrôles de périmètre) ; la recherche par nom ne s'en saisit pas.
  if (!identifiantExplicite && patients.extraireRecherche(q)) {
    const recherche = await require('./og-outils').repondre(pool, utilisateur, etabId, q);
    if (recherche?.patients) return recherche;
  }
  // Conversation sans aucun contexte (fiche, patient, lit ou référence mémorisés) : OG demande d'abord de quel patient il s'agit.
  if (patients.estQuestionSuivi(q)&&!patientContexteId&&!identifiantExplicite&&!((c)=>c?.suivi||c?.lits?.length)(require('./og-outils').contexte(utilisateur,etabId))) {
    return {mode:'local',reponse:L==='en'?'Select a patient record first, or search by name or identifier.':'Sélectionnez d’abord un dossier patient ou recherchez par nom ou identifiant.',sources:[],intentions:['patient']};
  }
  const qAvecContexte=Number.isSafeInteger(Number(patientContexteId))&&Number(patientContexteId)>0&&patients.estQuestionSuivi(q)
    ? `${q} (patient interne ${Number(patientContexteId)})` : q;
  if (/\b(?:P|TR)-\d{1,12}\b|\bpatient\s+(?:interne|id)\s*\d+\b|\badmission\s*(?:n[°o]\s*|#\s*)\d+\b/i.test(qAvecContexte)) {
    const suivi = await require('./og-suivi').repondreSuivi(pool, utilisateur, etabId, qAvecContexte);
    // La référence suivie reste en mémoire pour les questions suivantes (« dans quel service est-il ? »).
    if (suivi) { const refs = (qAvecContexte.match(/\b(?:P|TR)-\d{1,12}\b/gi) || []).join(' '); if (refs) require('./og-outils').memoriser(utilisateur, etabId, { intentions: ['patient'], suivi: refs }); return suivi; }
  }
  // Le suivi patient utilise exactement la même projection autorisée en français et en anglais.
  if(L==='en'){
    const suivi=await require('./og-suivi').repondreSuivi(pool,utilisateur,etabId,q);
    if(suivi)return suivi;
  }
  // OG transversal (français) : intentions et entités reconnues, outils métier autorisés ; sinon réponses historiques
  if (L !== 'en') {
    const og = require('./og-outils');
    const r = await og.repondre(pool, utilisateur, etabId, q);
    if (r) return r;
    const h = await questionHistorique(pool, utilisateur, etabId, q, fetchImpl);
    return h.reponse === tr(L, 'q_aide') ? { ...h, reponse: og.AIDE } : h;
  }
  return questionHistorique(pool, utilisateur, etabId, q, fetchImpl);
}

async function questionHistorique(pool, utilisateur, etabId, q, fetchImpl) {
  const L = utilisateur.langue;
  const qn = String(q).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (process.env.COPILOTE_IA_CLE && questionPredefinie(q)) {
    try {
      const [b, r] = await Promise.all([briefing(pool, utilisateur, etabId), briefingReseau(pool, utilisateur, etabId)]);
      const texte = await questionIa({ briefing: b, reseau: r }, q, fetchImpl, L);
      if (texte) return { reponse: texte, mode: 'ia' };
    } catch (e) {
      console.error('Copilote IA :', e.message);   // repli sur le mode local
    }
  }
  const orient = dico(L, 'orientation');
  if (/(nsa|hebergement|chsld|\balc\b|placement|long-term)/.test(qn)) {
    const n = await t.listeNsa(pool, utilisateur, etabId);
    return { mode: 'local', reponse: `${tr(L, 'q_nsa', { n: n.total, taux: n.taux, cible: n.cible, jl: n.jours_lits })}\n`
      + Object.entries(n.par_orientation).map(([k, v]) => tr(L, 'q_ligne', { a: orient[k] || k, b: v })).join('\n') };
  }
  // Saturation prévue : « Est-ce qu'on sera saturés ce soir ? », « demain ? »
  if (/(satur|deborde|ce soir|cette nuit|demain|tonight|tomorrow|full|prevision|forecast|predict)/.test(qn) && !/reseau|network/.test(qn)) {
    const p = await prev.previsions(pool, utilisateur, etabId);
    const etab = await s.etablissement(pool, etabId);
    // Horizon : demain → 24 h ; ce soir → jusqu'à 22 h (au moins 4 h) ; sinon 12 h
    const heureLocale = Number(new Intl.DateTimeFormat('en-CA', { timeZone: etab.config.fuseau, hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
    const h = /(demain|tomorrow|24)/.test(qn) ? 24 : /(ce soir|cette nuit|tonight)/.test(qn) ? (22 - heureLocale <= 4 ? 4 : 22 - heureLocale <= 12 ? 12 : 24) : 12;
    const nomType = await traducteurTypes(pool, L);
    const lignes = p.unites.map((u) => {
      const x = u.horizons[h];
      return x.sature ? tr(L, 'q_prev_sature', { type: nomType(u.type_nom), manque: Math.max(0, -x.libres_prevus), marge: x.marge })
        : tr(L, 'q_prev_libres', { type: nomType(u.type_nom), n: x.libres_prevus, marge: x.marge });
    });
    if (p.civieres) lignes.push(tr(L, 'q_prev_civ', { occ: p.civieres.horizons[h].occupees, taux: p.civieres.horizons[h].taux, marge: p.civieres.horizons[h].marge }));
    const saturees = p.unites.filter((u) => u.horizons[h].sature).map((u) => nomType(u.type_nom).toLowerCase());
    return { mode: 'local', reponse: `${saturees.length ? tr(L, 'q_prev_oui', { h, liste: saturees.join(', ') }) : tr(L, 'q_prev_non', { h })}\n${lignes.join('\n')}\n${tr(L, 'q_prev_methode', { s: p.semaines })}` };
  }
  if (/(civiere|brancard|stretcher|gurney|corridor|hallway|24 ?h|48 ?h)/.test(qn)) {
    const nomType = await traducteurTypes(pool, L);
    const { civieres, stats } = await civ.listeCivieres(pool, utilisateur, etabId);
    const etab = await s.etablissement(pool, etabId);
    if (!stats) return { mode: 'local', reponse: tr(L, 'q_civieres_vide', { etab: etab.nom }) };
    const seuil = /48/.test(qn) ? 48 : /24/.test(qn) ? 24 : 0;
    const liste = civieres.filter((c) => c.etat === 'occupee' && c.heures >= seuil).sort((a, b) => b.heures - a.heures);
    return { mode: 'local', reponse: `${tr(L, 'q_civieres', { etab: etab.nom, occ: stats.occupees, fonc: stats.fonctionnelles, taux: stats.taux,
      corridor: stats.en_corridor, h24: stats.plus_24h, h48: stats.plus_48h, duree: duree(L, (stats.duree_moy_h ?? 0) * 60) })}\n${liste.slice(0, 12).map((c) => tr(L, 'q_civieres_ligne',
      { ref: c.patient_ref, code: c.code, duree: duree(L, c.heures * 60),
        demande: c.demande_id ? tr(L, 'q_civieres_demande', { type: nomType(c.type_nom).toLowerCase() }) : tr(L, 'q_civieres_sans_demande') })).join('\n')}`.trim() };
  }
  if (/(attente|admission|urgence|waiting|emergency|\ber\b)/.test(qn)) {
    const nomType = await traducteurTypes(pool, L);
    const f = (await t.fileAdmission(pool, utilisateur, etabId)).filter((d) => d.statut === 'attente');
    return { mode: 'local', reponse: f.length ? `${tr(L, 'q_attente', { n: f.length })}\n${f.map((d) => tr(L, 'q_attente_ligne',
      { ref: d.patient_ref, type: nomType(d.type_nom), prio: libellePriorite(d, L), duree: duree(L, d.attente_min) })
      + (d.lit_suggere ? tr(L, 'q_attente_lit', { lit: d.lit_suggere.code }) : tr(L, 'q_attente_aucun_lit'))).join('\n')}` : tr(L, 'q_attente_vide') };
  }
  if (/(nettoy|menage|entretien|clean|housekeep)/.test(qn)) {
    const n = await t.fileNettoyage(pool, utilisateur, etabId);
    return { mode: 'local', reponse: n.length ? `${tr(L, 'q_nettoyage')}\n${n.map((x, i) => `${i + 1}. ${x.code} · ${x.raison}`).join('\n')}` : tr(L, 'q_nettoyage_vide') };
  }
  if (/(alerte|niveau|deborde|saturation|surcapacite|reseau|alert|level|overflow|overcapacity|network)/.test(qn)) {
    const r = await briefingReseau(pool, utilisateur, etabId);
    const niv = dico(L, 'niveau');
    return { mode: 'local', reponse: r.etablissements.map((e) => tr(L, 'q_reseau_ligne', { nom: e.nom, niveau: niv[e.niveau], p: e.pression, libres: e.libres })
      + (e.urgence ? tr(L, 'q_reseau_urgence', { taux: e.urgence.taux }) : '')).join('\n')
      + (r.delestages.length ? `\n${tr(L, 'q_delestages')}\n${r.delestages.map((d) => `• ${d.de} → ${d.vers} (${d.type})`).join('\n')}` : '') };
  }
  if (/(quoi faire|priorit|recommand|briefing|resume|situation|what should|first|summary)/.test(qn)) {
    const b = await briefing(pool, utilisateur, etabId);
    return { mode: 'local', reponse: `${b.resume}\n${b.recommandations.slice(0, 5).map((r, i) => `${i + 1}. ${r.titre}`).join('\n')}` };
  }
  return { mode: 'local', reponse: await s.assistant(pool, utilisateur, etabId, q) };
}

module.exports = { briefing, briefingReseau, question, questionHistorique, sansPatients, questionIa, construirePlanCoordination };
