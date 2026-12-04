/* Continuité des soins (cahier ultime du 4 déc. 2026) et Arrimo Network (addendum).
   Écrans : Ma journée (avec Résidents 360° et tableau de bord du milieu), Parcours hospitaliers (autonomes), Soins et interventions
   (internes et externes), Incidents, Arrimo Network (annuaire, messagerie sous convention).
   Toutes les règles sont côté serveur ; l'écran n'affiche que ce que l'API autorise. Statut et niveau de chaque information toujours visibles. */
(() => {
  const TX = {
    fr: {
      j_titre: 'Ma journée · {etab}', j_intro: 'Ce que vous avez à faire aujourd’hui, selon votre métier. Une absence ne libère jamais la chambre.',
      j_taches: 'Mes tâches', j_inter: 'Interventions à faire ou à confirmer', j_absents: 'Résidents hors du milieu de vie', j_retours: 'Retours à préparer', j_incidents: 'Incidents à suivre', j_externes: 'Demandes externes en attente',
      aucun: 'Rien pour l’instant.', tableau: 'Tableau de bord', residents: 'Résidents 360°', groupe: 'Vue de groupe', chrono: 'Durées (Chrono)', valeur: 'Indicateurs de valeur', rechercher: 'Rechercher (nom ou référence)',
      k_total: 'Résidents', k_presents: 'Présents', k_absents: 'Absents', k_hosp_conf: 'Hospitalisés (confirmé)', k_hosp_decl: 'Hospitalisés ou aux urgences (non confirmé)', k_loc: 'Localisation non confirmée', k_retours: 'Retours prévus', k_suivi: 'Suivi post-hospitalisation',
      k_inter_jour: 'Interventions du jour', k_a_confirmer: 'À confirmer', k_externes: 'Demandes externes', k_taches: 'Tâches en attente', k_retard: 'Tâches en retard', k_incidents: 'Incidents ouverts', k_transports: 'Transports', k_alertes: 'Alertes',
      k_libres: 'Places disponibles', k_occupees: 'Occupées', k_reservees: 'Réservées', k_prep: 'En préparation', k_adm: 'Demandes d’admission', releve: 'Dernière relève', accusee: 'accusée', non_accusee: 'non accusée',
      presence: { present: 'Présent', absence_temporaire: 'Absence temporaire', en_transport: 'En transport', aux_urgences: 'Aux urgences', hospitalise: 'Hospitalisé', localisation_non_confirmee: 'Localisation non confirmée',
        retour_annonce: 'Retour annoncé', retour_preparation: 'Retour en préparation', de_retour: 'De retour', suivi_post_hospitalisation: 'Suivi post-hospitalisation', transfert_preparation: 'Transfert en préparation', sortie_definitive: 'Sortie définitive' },
      niveau: { confirme: 'confirmé', declare: 'déclaré', previsionnel: 'prévisionnel', inconnu: 'inconnu' },
      p_titre: 'Parcours hospitaliers · {etab}', p_intro: 'Fonctionne même si l’hôpital n’utilise pas Arrimo. Chaque information porte sa source et son niveau. Urgence vitale : 911 d’abord, jamais Arrimo.',
      p_ouvrir: 'Ouvrir un parcours', p_imprevu: 'Retour imprévu', p_ouverts: 'En cours', p_clos: 'Clôturés', p_tous: 'Tous', p_numero: 'N°', p_resident: 'Résident', p_hopital: 'Hôpital', p_etape: 'Étape', p_derniere: 'Dernière information', p_actions: 'À faire',
      etapes: { signale: 'Situation signalée', decision: 'Décision de transfert', fiche_liaison: 'Fiche de liaison', transport: 'Transport', depart: 'Départ', arrivee_urgences: 'Arrivée aux urgences', hospitalisation: 'Hospitalisation',
        suivi: 'Suivi', retour_annonce: 'Retour annoncé', retour_preparation: 'Préparation du retour', transport_retour: 'Transport de retour', arrivee_retour: 'Arrivée au milieu de vie', reprise_services: 'Reprise des services', cloture: 'Clôture' },
      sources: { appel: 'Appel', courriel: 'Courriel', telecopie: 'Télécopie', passerelle: 'Passerelle', arrimo: 'Arrimo', connect: 'Arrimo Connect', sur_place: 'Sur place', autre: 'Autre' },
      f_resident: 'Résident', f_hopital: 'Hôpital (Arrimo)', f_hopital_libre: 'ou nom de l’hôpital', f_urgence: 'Urgence 911 en cours', f_decision: 'La décision de transfert est prise (par un professionnel)', f_etape: 'Étape franchie',
      f_niveau: 'Niveau de l’information', f_source: 'Source', f_detail: 'Précision de la source (ex. nom du poste)', f_contenu: 'Information (sans donnée clinique)', f_heure: 'Heure réelle', f_retour: 'Retour prévu le',
      f_motif: 'Motif de clôture', f_corrige: 'Corrige l’information n°', f_motif_corr: 'Motif de la correction', avancer: 'Consigner l’étape', informer: 'Consigner une information', liaison: 'Fiche de liaison',
      prep: 'Préparation du retour', prep_note: 'Ce tableau n’autorise ni n’interdit une sortie médicale : il signale ce qui manque.',
      prep_codes: { conge_communique: 'Congé communiqué', prevision_arrivee: 'Heure d’arrivée prévue', transport: 'Transport', chambre: 'Chambre prête', personnel_responsable: 'Personnel responsable', documents_sortie: 'Documents de sortie',
        consignes: 'Consignes reçues', equipements: 'Équipements', interventions_prescrites: 'Interventions prescrites', pharmacie: 'Pharmacie', services_domicile: 'Services externes', proches_informes: 'Proches informés' },
      prep_st: { confirme: 'Confirmé', en_attente: 'En attente', non_applicable: 'Sans objet', a_verifier: 'À vérifier' },
      infos: 'Informations reçues', corrigee: 'corrigée', saisie: 'saisie {h}', evts: 'Historique', acces: 'Accès Passerelle', acces_creer: 'Donner un accès Passerelle', acces_rev: 'Révoquer', acces_nom: 'Nom du destinataire',
      acces_org: 'Organisation', acces_rep: 'Peut répondre (sinon consultation seulement)', acces_duree: 'Durée (heures, max 72)', acces_cree: 'Accès créé. Transmettez le lien et le code par deux canaux différents.', acces_code: 'Code (affiché une seule fois)', acces_lien: 'Lien',
      i_titre: 'Soins et interventions · {etab}', i_intro: 'Interventions internes et demandes aux partenaires dans une seule liste. Une confirmation numérique n’est pas une preuve clinique.',
      i_vues: { jour: 'Aujourd’hui', ouvertes: 'Ouvertes', a_verifier: 'À vérifier', externes: 'Externes', toutes: 'Toutes' }, i_nouvelle: 'Nouvelle intervention', i_modele: 'Modèle', i_titre_f: 'Intitulé', i_type: 'Type de service',
      i_portee: 'Portée', interne: 'Interne', externe: 'Externe (partenaire)', i_partenaire: 'Partenaire', i_part_libre: 'ou partenaire non connecté (nom)', i_prevue: 'Prévue le', i_priorite: 'Priorité', i_acte: 'Acte réservé (professionnel habilité)', i_role: 'Rôle responsable',
      i_recurrence: 'Récurrence', i_occ: 'Occurrences', aucune_rec: 'Aucune', quotidienne: 'Quotidienne', hebdomadaire: 'Hebdomadaire', i_creer: 'Créer', i_motif: 'Motif', priorites: { routine: 'Routine', prioritaire: 'Prioritaire', urgente: 'Urgente' },
      i_st: { demandee: 'Demandée', transmise: 'Transmise', recue: 'Reçue', acceptee: 'Acceptée', refusee: 'Refusée', planifiee: 'Planifiée', en_cours: 'En cours', realisee: 'Réalisée', confirmee: 'Confirmée', non_realisee: 'Non réalisée', annulee: 'Annulée', reportee: 'Reportée' },
      i_act: { transmettre: 'Transmettre', recevoir: 'Reçue', accepter: 'Accepter', refuser: 'Refuser', planifier: 'Planifier', demarrer: 'Démarrer', realiser: 'Réalisée', non_realiser: 'Non réalisée', reporter: 'Reporter', annuler: 'Annuler', confirmer: 'Confirmer' },
      x_titre: 'Incidents · {etab}', x_intro: 'Signalement rapide et suivi. Arrimo ne remplace pas le registre réglementaire de l’établissement.', x_nouveau: 'Signaler un incident', x_type: 'Type', x_urgent: 'Situation urgente',
      x_registre: 'À déclarer aussi au registre réglementaire', x_desc: 'Description (factuelle)', x_action: 'Ajouter une action', x_clore: 'Clore', x_motif: 'Motif de clôture',
      x_types: { chute: 'Chute', absence_inhabituelle: 'Absence inhabituelle', intervention_non_realisee: 'Intervention non réalisée', transport_manque: 'Transport manqué', retard_important: 'Retard important', retour_imprevu: 'Retour imprévu',
        defaut_transmission: 'Défaut de transmission', preparation_chambre: 'Préparation de chambre', autre: 'Autre' },
      n_titre: 'Arrimo Network · {etab}', n_intro: 'Annuaire de vos réseaux et messagerie sécurisée avec les partenaires sous convention. Sans convention active, rien n’est échangé.',
      n_autonome: 'Votre établissement fonctionne seul (aucun réseau). Les adhésions et conventions se configurent dans Arrimo SH.', n_reseaux: 'Réseaux', n_annuaire: 'Annuaire', n_conv: 'convention : {s}', n_sans: 'sans convention',
      n_messages: 'Messages', n_ecrire: 'Écrire', n_dest: 'Destinataire', n_sujet: 'Sujet', n_corps: 'Message (référence seulement, aucune donnée clinique)', n_num: 'N° de dossier lié (facultatif, ex. PH-00012)', n_envoyer: 'Envoyer', n_lu: 'Marquer lu', n_recu: 'Reçu', n_envoye: 'Envoyé',
      h_chambre: 'Chambre', ok: 'Enregistré.', annuler: 'Annuler', fermer: 'Fermer', ouvrir_f: 'Ouvrir', imprimer: 'Imprimer', depuis: 'depuis {d}', urg911: 'Urgence vitale : 911 immédiatement. Arrimo ne remplace jamais l’appel.',
    },
    en: {
      j_titre: 'My day · {etab}', j_intro: 'What you have to do today, for your role. An absence never frees the room.',
      j_taches: 'My tasks', j_inter: 'Interventions to do or confirm', j_absents: 'Residents away from the home', j_retours: 'Returns to prepare', j_incidents: 'Incidents to follow up', j_externes: 'Pending external requests',
      aucun: 'Nothing for now.', tableau: 'Dashboard', residents: 'Residents 360°', groupe: 'Group view', chrono: 'Durations (Chrono)', valeur: 'Value indicators', rechercher: 'Search (name or reference)',
      k_total: 'Residents', k_presents: 'Present', k_absents: 'Away', k_hosp_conf: 'In hospital (confirmed)', k_hosp_decl: 'In hospital or ER (unconfirmed)', k_loc: 'Location unconfirmed', k_retours: 'Planned returns', k_suivi: 'Post-hospital follow-up',
      k_inter_jour: 'Today’s interventions', k_a_confirmer: 'To confirm', k_externes: 'External requests', k_taches: 'Pending tasks', k_retard: 'Overdue tasks', k_incidents: 'Open incidents', k_transports: 'Transports', k_alertes: 'Alerts',
      k_libres: 'Available beds', k_occupees: 'Occupied', k_reservees: 'Reserved', k_prep: 'Being prepared', k_adm: 'Admission requests', releve: 'Last handover', accusee: 'acknowledged', non_accusee: 'not acknowledged',
      presence: { present: 'Present', absence_temporaire: 'Temporary absence', en_transport: 'In transport', aux_urgences: 'In the ER', hospitalise: 'In hospital', localisation_non_confirmee: 'Location unconfirmed',
        retour_annonce: 'Return announced', retour_preparation: 'Return being prepared', de_retour: 'Back', suivi_post_hospitalisation: 'Post-hospital follow-up', transfert_preparation: 'Transfer being prepared', sortie_definitive: 'Permanent discharge' },
      niveau: { confirme: 'confirmed', declare: 'declared', previsionnel: 'forecast', inconnu: 'unknown' },
      p_titre: 'Hospital pathways · {etab}', p_intro: 'Works even if the hospital does not use Arrimo. Every piece of information shows its source and level. Life-threatening emergency: 911 first, never Arrimo.',
      p_ouvrir: 'Open a pathway', p_imprevu: 'Unplanned return', p_ouverts: 'In progress', p_clos: 'Closed', p_tous: 'All', p_numero: 'No.', p_resident: 'Resident', p_hopital: 'Hospital', p_etape: 'Step', p_derniere: 'Last information', p_actions: 'To do',
      etapes: { signale: 'Situation reported', decision: 'Transfer decision', fiche_liaison: 'Liaison sheet', transport: 'Transport', depart: 'Departure', arrivee_urgences: 'Arrived at ER', hospitalisation: 'Admitted',
        suivi: 'Follow-up', retour_annonce: 'Return announced', retour_preparation: 'Return preparation', transport_retour: 'Return transport', arrivee_retour: 'Back at the home', reprise_services: 'Services resumed', cloture: 'Closed' },
      sources: { appel: 'Call', courriel: 'Email', telecopie: 'Fax', passerelle: 'Gateway', arrimo: 'Arrimo', connect: 'Arrimo Connect', sur_place: 'On site', autre: 'Other' },
      f_resident: 'Resident', f_hopital: 'Hospital (Arrimo)', f_hopital_libre: 'or hospital name', f_urgence: '911 emergency in progress', f_decision: 'The transfer decision has been made (by a professional)', f_etape: 'Step reached',
      f_niveau: 'Information level', f_source: 'Source', f_detail: 'Source detail (e.g. unit name)', f_contenu: 'Information (no clinical data)', f_heure: 'Actual time', f_retour: 'Planned return',
      f_motif: 'Closing reason', f_corrige: 'Corrects information no.', f_motif_corr: 'Reason for correction', avancer: 'Record the step', informer: 'Record information', liaison: 'Liaison sheet',
      prep: 'Return preparation', prep_note: 'This board neither authorises nor prevents a medical discharge: it shows what is missing.',
      prep_codes: { conge_communique: 'Discharge communicated', prevision_arrivee: 'Expected arrival time', transport: 'Transport', chambre: 'Room ready', personnel_responsable: 'Staff in charge', documents_sortie: 'Discharge documents',
        consignes: 'Instructions received', equipements: 'Equipment', interventions_prescrites: 'Prescribed interventions', pharmacie: 'Pharmacy', services_domicile: 'External services', proches_informes: 'Family informed' },
      prep_st: { confirme: 'Confirmed', en_attente: 'Pending', non_applicable: 'N/A', a_verifier: 'To check' },
      infos: 'Information received', corrigee: 'corrected', saisie: 'entered {h}', evts: 'History', acces: 'Gateway access', acces_creer: 'Grant Gateway access', acces_rev: 'Revoke', acces_nom: 'Recipient name',
      acces_org: 'Organisation', acces_rep: 'May respond (otherwise read-only)', acces_duree: 'Duration (hours, max 72)', acces_cree: 'Access created. Send the link and the code through two different channels.', acces_code: 'Code (shown once)', acces_lien: 'Link',
      i_titre: 'Care and interventions · {etab}', i_intro: 'Internal interventions and partner requests in one list. A digital confirmation is not clinical proof.',
      i_vues: { jour: 'Today', ouvertes: 'Open', a_verifier: 'To check', externes: 'External', toutes: 'All' }, i_nouvelle: 'New intervention', i_modele: 'Template', i_titre_f: 'Title', i_type: 'Service type',
      i_portee: 'Scope', interne: 'Internal', externe: 'External (partner)', i_partenaire: 'Partner', i_part_libre: 'or non-connected partner (name)', i_prevue: 'Planned for', i_priorite: 'Priority', i_acte: 'Reserved act (authorised professional)', i_role: 'Responsible role',
      i_recurrence: 'Recurrence', i_occ: 'Occurrences', aucune_rec: 'None', quotidienne: 'Daily', hebdomadaire: 'Weekly', i_creer: 'Create', i_motif: 'Reason', priorites: { routine: 'Routine', prioritaire: 'Priority', urgente: 'Urgent' },
      i_st: { demandee: 'Requested', transmise: 'Sent', recue: 'Received', acceptee: 'Accepted', refusee: 'Declined', planifiee: 'Scheduled', en_cours: 'In progress', realisee: 'Done', confirmee: 'Confirmed', non_realisee: 'Not done', annulee: 'Cancelled', reportee: 'Postponed' },
      i_act: { transmettre: 'Send', recevoir: 'Received', accepter: 'Accept', refuser: 'Decline', planifier: 'Schedule', demarrer: 'Start', realiser: 'Done', non_realiser: 'Not done', reporter: 'Postpone', annuler: 'Cancel', confirmer: 'Confirm' },
      x_titre: 'Incidents · {etab}', x_intro: 'Quick reporting and follow-up. Arrimo does not replace the facility’s regulatory register.', x_nouveau: 'Report an incident', x_type: 'Type', x_urgent: 'Urgent situation',
      x_registre: 'Must also be declared in the regulatory register', x_desc: 'Description (factual)', x_action: 'Add an action', x_clore: 'Close', x_motif: 'Closing reason',
      x_types: { chute: 'Fall', absence_inhabituelle: 'Unusual absence', intervention_non_realisee: 'Intervention not done', transport_manque: 'Missed transport', retard_important: 'Significant delay', retour_imprevu: 'Unplanned return',
        defaut_transmission: 'Handover gap', preparation_chambre: 'Room preparation', autre: 'Other' },
      n_titre: 'Arrimo Network · {etab}', n_intro: 'Directory of your networks and secure messaging with partners under agreement. Without an active agreement, nothing is exchanged.',
      n_autonome: 'Your facility works on its own (no network). Memberships and agreements are configured in Arrimo SH.', n_reseaux: 'Networks', n_annuaire: 'Directory', n_conv: 'agreement: {s}', n_sans: 'no agreement',
      n_messages: 'Messages', n_ecrire: 'Write', n_dest: 'Recipient', n_sujet: 'Subject', n_corps: 'Message (reference only, no clinical data)', n_num: 'Linked file no. (optional, e.g. PH-00012)', n_envoyer: 'Send', n_lu: 'Mark read', n_recu: 'Received', n_envoye: 'Sent',
      h_chambre: 'Room', ok: 'Saved.', annuler: 'Cancel', fermer: 'Close', ouvrir_f: 'Open', imprimer: 'Print', depuis: 'for {d}', urg911: 'Life-threatening emergency: call 911 now. Arrimo never replaces the call.',
    },
  };
  const e = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const L = () => ((document.documentElement.lang || '').startsWith('en') ? 'en' : 'fr');
  const T = (k, p = {}) => String(k.split('.').reduce((o, c) => o?.[c], TX[L()]) ?? k).replace(/\{(\w+)\}/g, (_, n) => p[n] ?? '');
  const h = (iso) => (iso ? new Date(iso).toLocaleString(L() === 'en' ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: typeof fuseau === 'function' ? fuseau() : undefined }) : '—');
  const ctx = () => etat.ctx;
  const etabNom = () => (typeof etabCtx === 'function' ? etabCtx()?.nom : '') || '';
  const opts = (o, sel) => Object.entries(o).map(([k, l]) => `<option value="${e(k)}"${k === sel ? ' selected' : ''}>${e(l)}</option>`).join('');
  const kpi = (n, l, alerte) => `<div class="mvt-kpi${alerte && n ? ' alerte' : ''}"><b class="num">${n ?? '—'}</b><span>${e(l)}</span></div>`;
  const pres = (r) => `${e(T(`presence.${r.presence}`) || '—')} <span class="note">(${e(T(`niveau.${r.niveau || r.presence_niveau || 'inconnu'}`))})</span>`;
  const entete = (titre, intro, actions = '') => `<div class="entete"><div><h2>${e(titre)}</h2><p>${e(intro)}</p></div><div class="actions">${actions}</div></div>`;
  const erreur = (v, err) => { v.innerHTML = `<p class="note">${e(err.message)}</p>`; };
  const champ = (id, label, input) => `<div class="champ"><label class="lbl" for="${id}">${e(label)}</label>${input}</div>`;
  const val = (id) => { const x = document.getElementById(id); if (!x) return undefined; if (x.type === 'checkbox') return x.checked; return x.value.trim() || undefined; };
  const isoLocal = (s) => (s ? new Date(s).toISOString() : undefined);
  const liste = (rows, f) => (rows.length ? `<ul class="liste-simple">${rows.map((x) => `<li>${f(x)}</li>`).join('')}</ul>` : `<p class="note">${e(T('aucun'))}</p>`);
  const essayer = async (fn, v) => { try { const r = await fn(); toast(T('ok')); return r; } catch (err) { toast(err.message, true); return false; } };

  /* ------------------------------------------------ Ma journée + tableau + résidents 360° */
  async function vueJournee() {
    const v = document.getElementById('v-c-journee'); if (!v) return;
    let d, tb; try { [d, tb] = await Promise.all([api('GET', `/continuite/journee?etablissement_id=${ctx()}`), api('GET', `/continuite/tableau?etablissement_id=${ctx()}`).catch(() => null)]); } catch (err) { erreur(v, err); return; }
    const s = d.sections || {};
    const r = tb?.blocs?.residents || {}; const o = tb?.blocs?.operations || {}; const pl = tb?.blocs?.places;
    v.innerHTML = `${entete(T('j_titre', { etab: etabNom() }), T('j_intro'))}
      ${tb ? `<section class="panneau-c"><h3>${e(T('tableau'))}</h3><div class="mvt-kpis">${kpi(r.total, T('k_total'))}${kpi(r.presents, T('k_presents'))}${kpi(r.absents, T('k_absents'))}${kpi(r.hospitalises_confirmes, T('k_hosp_conf'))}
        ${kpi(r.hospitalises_declares, T('k_hosp_decl'), true)}${kpi(r.localisation_non_confirmee, T('k_loc'), true)}${kpi(r.retours_prevus, T('k_retours'))}${kpi(r.suivi_post, T('k_suivi'))}</div>
        <div class="mvt-kpis">${kpi(o.interventions_du_jour, T('k_inter_jour'))}${kpi(o.interventions_a_confirmer, T('k_a_confirmer'), true)}${kpi(o.demandes_externes, T('k_externes'))}${kpi(o.taches_en_attente, T('k_taches'))}
        ${kpi(o.taches_en_retard, T('k_retard'), true)}${kpi(o.incidents, T('k_incidents'), true)}${kpi(o.transports, T('k_transports'))}${kpi(o.alertes, T('k_alertes'), true)}</div>
        ${pl ? `<div class="mvt-kpis">${kpi(pl.disponibles, T('k_libres'))}${kpi(pl.occupees, T('k_occupees'))}${kpi(pl.reservees, T('k_reservees'))}${kpi(pl.en_preparation, T('k_prep'))}${kpi(tb.blocs.admissions?.demandes_en_cours, T('k_adm'))}</div>
          <p class="note">${e(T('releve'))} : ${h(tb.blocs.transmissions?.derniere_releve)}${tb.blocs.transmissions?.derniere_releve ? ` (${e(T(tb.blocs.transmissions.accusee ? 'accusee' : 'non_accusee'))})` : ''}</p>` : ''}</section>` : ''}
      <div class="grille-2">
        <section class="panneau-c"><h3>${e(T('j_taches'))}</h3>${liste(d.taches || [], (t) => `${e(t.titre)} <span class="note">${h(t.echeance)}${t.en_retard ? ' · retard' : ''}</span>`)}</section>
        ${d.metier === 'entretien' ? '' : `
        <section class="panneau-c"><h3>${e(T('j_inter'))}</h3>${liste(s.interventions || [], (i) => `<b>${e(i.numero)}</b> ${e(i.titre)} <span class="note">${e(i.resident_ref || '')} · ${h(i.prevue_le)} · ${e(T(`i_st.${i.statut}`))}</span>`)}</section>
        <section class="panneau-c"><h3>${e(T('j_absents'))}</h3>${liste(s.absents || [], (p) => `<button type="button" class="lien-ligne" data-parcours="${p.id}">${e(p.numero)}</button> ${e(p.resident_ref)} · ${e(T(`etapes.${p.etape}`))}`)}</section>
        <section class="panneau-c"><h3>${e(T('j_retours'))}</h3>${liste(s.retours || [], (p) => `<button type="button" class="lien-ligne" data-parcours="${p.id}">${e(p.numero)}</button> ${e(p.resident_ref)} · ${h(p.retour_prevu_le)}`)}</section>
        <section class="panneau-c"><h3>${e(T('j_incidents'))}</h3>${liste(s.incidents || [], (x) => `${e(x.numero)} · ${e(T(`x_types.${x.type}`))}${x.urgent ? ' · urgent' : ''}`)}</section>
        ${(s.externes_en_attente || []).length ? `<section class="panneau-c"><h3>${e(T('j_externes'))}</h3>${liste(s.externes_en_attente, (i) => `${e(i.numero)} ${e(i.titre)} <span class="note">${h(i.cree_le)}</span>`)}</section>` : ''}`}
      </div>
      ${d.metier === 'entretien' ? '' : `<section class="panneau-c"><h3>${e(T('residents'))}</h3><input type="search" id="s-res-q" placeholder="${e(T('rechercher'))}" aria-label="${e(T('rechercher'))}"><div id="s-res"></div></section>
      <details class="panneau-c" id="s-chrono"><summary><b>${e(T('chrono'))}</b></summary><div></div></details>
      <details class="panneau-c" id="s-valeur"><summary><b>${e(T('valeur'))}</b></summary><div></div></details>
      <details class="panneau-c" id="s-groupe"><summary><b>${e(T('groupe'))}</b></summary><div></div></details>`}`;
    v.querySelectorAll('[data-parcours]').forEach((b) => { b.onclick = () => ficheParcours(Number(b.dataset.parcours)); });
    if (d.metier === 'entretien') return;
    const chargerRes = async () => {
      const q = document.getElementById('s-res-q').value.trim();
      try {
        const x = await api('GET', `/continuite/residents?etablissement_id=${ctx()}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
        document.getElementById('s-res').innerHTML = `<p class="note">${e(x.rappel)}</p><div class="tableau"><table><thead><tr><th>${e(T('p_resident'))}</th><th>${e(T('h_chambre'))}</th><th>${e(T('h_presence'))}</th><th>${e(T('p_etape'))}</th><th>${e(T('h_inter'))}</th><th>${e(T('h_taches'))}</th><th>${e(T('h_incidents'))}</th></tr></thead><tbody>
          ${x.residents.map((r) => `<tr><td>${e(r.nom ? `${r.prenom} ${r.nom}` : r.reference)}<div class="note">${e(r.reference)}</div></td><td>${e(r.chambre || '—')}</td><td>${pres(r)}<div class="note">${e(r.source === 'statut du dossier' ? T('statut_dossier') : TX[L()].sources[r.source] || r.source || '')} ${h(r.maj_le)}</div></td>
            <td>${r.parcours ? `<button type="button" class="lien-ligne" data-parcours="${r.parcours.id}">${e(r.parcours.numero)}</button> ${e(T(`etapes.${r.parcours.etape}`))}` : '—'}</td><td>${r.interventions}${r.prochaine_intervention ? `<div class="note">${h(r.prochaine_intervention)}</div>` : ''}</td><td>${r.taches}</td><td>${r.incidents}</td></tr>`).join('')}</tbody></table></div>`;
        document.querySelectorAll('#s-res [data-parcours]').forEach((b) => { b.onclick = () => ficheParcours(Number(b.dataset.parcours)); });
      } catch (err) { document.getElementById('s-res').innerHTML = `<p class="note">${e(err.message)}</p>`; }
    };
    let m; document.getElementById('s-res-q').oninput = () => { clearTimeout(m); m = setTimeout(chargerRes, 300); }; chargerRes();
    const ouvrirDetails = (id, fn) => { const z = document.getElementById(id); z.addEventListener('toggle', async () => { if (!z.open || z.dataset.ok) return; z.dataset.ok = '1'; try { z.querySelector('div').innerHTML = await fn(); } catch (err) { z.querySelector('div').innerHTML = `<p class="note">${e(err.message)}</p>`; } }); };
    const min = (x) => (x == null ? '—' : x < 120 ? `${x} min` : `${Math.round(x / 60)} h`);
    ouvrirDetails('s-chrono', async () => { const c = await api('GET', `/continuite/chrono?etablissement_id=${ctx()}&jours=30`);
      return `<p class="note">${e(c.note)}</p><div class="tableau"><table><thead><tr><th>${e(T('h_domaine'))}</th><th>${e(T('h_mesures'))}</th><th>${e(T('h_mediane'))}</th><th>P90</th><th>${e(T('h_encours'))}</th></tr></thead><tbody>${Object.entries(c.domaines).map(([k, x]) => `<tr><td>${e(k.replace(/_/g, ' '))}</td><td>${x.mesures}</td><td>${min(x.mediane_min)}</td><td>${min(x.p90_min)}</td><td>${x.en_cours ?? '—'}</td></tr>`).join('')}</tbody></table></div>`; });
    ouvrirDetails('s-valeur', async () => { const c = await api('GET', `/continuite/valeur?etablissement_id=${ctx()}&jours=30`);
      return `<p class="note">${e(c.avertissement)}</p><div class="mvt-kpis">${Object.entries(c.mesures).map(([k, n]) => kpi(n, k.replace(/_/g, ' '))).join('')}</div><p class="note">${e(T('a_mesurer'))} : ${c.a_mesurer_sur_le_terrain.map(e).join(' · ')}</p>`; });
    ouvrirDetails('s-groupe', async () => { const c = await api('GET', `/continuite/groupe?etablissement_id=${ctx()}`);
      return `<p class="note">${e(c.note)}</p><div class="tableau"><table><thead><tr><th>${e(T('h_etab'))}</th><th>${e(T('k_total'))}</th><th>${e(T('h_parcours'))}</th><th>${e(T('k_retours'))}</th><th>${e(T('k_externes'))}</th><th>${e(T('k_retard'))}</th><th>${e(T('h_incidents'))}</th></tr></thead><tbody>
        ${c.etablissements.map((x) => `<tr><td>${e(x.etablissement)} <span class="note">${e(x.type)}</span></td><td>${x.residents}</td><td>${x.parcours_ouverts}</td><td>${x.retours_prevus}</td><td>${x.demandes_externes}</td><td>${x.taches_en_retard}</td><td>${x.incidents}</td></tr>`).join('')}</tbody></table></div>`; });
  }

  /* ------------------------------------------------ Parcours hospitaliers */
  const etatP = { statut: 'ouvert' };
  async function vueParcours() {
    const v = document.getElementById('v-c-parcours'); if (!v) return;
    let d; try { d = await api('GET', `/continuite/parcours?etablissement_id=${ctx()}&statut=${etatP.statut}`); } catch (err) { erreur(v, err); return; }
    const c = d.compteurs;
    v.innerHTML = `${entete(T('p_titre', { etab: etabNom() }), T('p_intro'), `<button type="button" class="btn" id="p-imprevu">${e(T('p_imprevu'))}</button><button type="button" class="btn pri" id="p-ouvrir">${e(T('p_ouvrir'))}</button>`)}
      <p class="alerte-911" role="note"><b>${e(T('urg911'))}</b></p>
      <div class="mvt-kpis">${kpi(c.ouverts, T('p_ouverts'))}${kpi(c.hospitalises_confirmes, T('k_hosp_conf'))}${kpi(c.hors_residence, T('k_absents'))}${kpi(c.retours_prevus, T('k_retours'))}${kpi(c.actions, T('p_actions'), true)}</div>
      <div class="mvt-vues">${['ouvert', 'clos', 'tous'].map((k) => `<button type="button" class="chip" data-p-statut="${k}" aria-pressed="${etatP.statut === k}">${e(T({ ouvert: 'p_ouverts', clos: 'p_clos', tous: 'p_tous' }[k]))}</button>`).join('')}</div>
      ${d.parcours.length ? `<div class="tableau"><table><thead><tr><th>${e(T('p_numero'))}</th><th>${e(T('p_resident'))}</th><th>${e(T('p_hopital'))}</th><th>${e(T('p_etape'))}</th><th>${e(T('p_derniere'))}</th><th>${e(T('p_actions'))}</th></tr></thead><tbody>
        ${d.parcours.map((p) => `<tr><td><button type="button" class="lien-ligne" data-parcours="${p.id}">${e(p.numero)}</button></td><td>${e(p.resident_nom || p.resident_ref)}<div class="note">${pres({ presence: p.presence, niveau: p.presence_niveau })}</div></td>
          <td>${e(p.hopital || '—')}</td><td>${e(T(`etapes.${p.etape}`))}${p.preparation ? `<div class="note">${p.preparation.confirme} / ${Object.values(p.preparation).reduce((a, b) => a + b, 0)}</div>` : ''}</td>
          <td>${p.derniere_info ? `${e(T(`etapes.${p.derniere_info.etape}`))} · ${e(T(`niveau.${p.derniere_info.niveau}`))} · ${e(T(`sources.${p.derniere_info.source}`))}<div class="note">${h(p.derniere_info.survenu_le)}</div>` : '—'}</td>
          <td class="note">${(p.actions || []).map((a) => e(a.texte || a)).join('<br>') || '—'}</td></tr>`).join('')}</tbody></table></div>` : `<p class="note">${e(T('aucun'))}</p>`}`;
    v.querySelectorAll('[data-p-statut]').forEach((b) => { b.onclick = () => { etatP.statut = b.dataset.pStatut; vueParcours(); }; });
    v.querySelectorAll('[data-parcours]').forEach((b) => { b.onclick = () => ficheParcours(Number(b.dataset.parcours)); });
    document.getElementById('p-ouvrir').onclick = () => formOuvrir(false);
    document.getElementById('p-imprevu').onclick = () => formOuvrir(true);
  }
  async function residentsOptions() {
    const r = await api('GET', `/continuite/residents?etablissement_id=${ctx()}`);
    return r.residents.map((x) => `<option value="${x.id}">${e(x.nom ? `${x.prenom} ${x.nom} · ${x.reference}` : x.reference)}</option>`).join('');
  }
  async function hopitauxOptions() {
    const r = await api('GET', `/reseau/annuaire?etablissement_id=${ctx()}`).catch(() => null);
    return (r?.etablissements || []).filter((x) => x.type_etablissement === 'hopital').map((x) => `<option value="${x.id}">${e(x.nom)}</option>`).join('');
  }
  async function formOuvrir(imprevu) {
    let res, hop; try { [res, hop] = await Promise.all([residentsOptions(), hopitauxOptions()]); } catch (err) { toast(err.message, true); return; }
    modale(T(imprevu ? 'p_imprevu' : 'p_ouvrir'), `<div class="form-modale">${imprevu ? '' : `<p class="alerte-911"><b>${e(T('urg911'))}</b></p>`}
      ${champ('pf-res', T('f_resident'), `<select id="pf-res">${res}</select>`)}
      ${champ('pf-hop', T('f_hopital'), `<select id="pf-hop"><option value="">—</option>${hop}</select>`)}${champ('pf-hopl', T('f_hopital_libre'), '<input id="pf-hopl" maxlength="120">')}
      ${imprevu ? champ('pf-src', T('f_source'), `<select id="pf-src">${opts(TX[L()].sources, 'sur_place')}</select>`) : `<label class="case"><input type="checkbox" id="pf-911"> ${e(T('f_urgence'))}</label><label class="case"><input type="checkbox" id="pf-dec"> ${e(T('f_decision'))}</label>`}</div>`,
    [{ label: T('annuler') }, { label: T(imprevu ? 'p_imprevu' : 'p_ouvrir'), pri: true, run: async () => {
      const corps = { etablissement_id: ctx(), resident_id: Number(val('pf-res')), hopital_id: Number(val('pf-hop')) || undefined, hopital_libre: val('pf-hopl'), cle: crypto.randomUUID?.() || String(Date.now()) };
      const r = await essayer(() => api('POST', imprevu ? '/continuite/parcours/retour-imprevu' : '/continuite/parcours', imprevu ? { ...corps, source: val('pf-src') } : { ...corps, urgence_911: val('pf-911'), decision: val('pf-dec') }));
      if (!r) return false; if (r.consigne_urgence) toast(r.consigne_urgence); vueParcours(); ficheParcours(r.id); return true; } }]);
  }
  async function ficheParcours(id) {
    let d; try { d = await api('GET', `/continuite/parcours/${id}`); } catch (err) { toast(err.message, true); return; }
    const p = d.parcours; const ouvert = p.statut === 'ouvert';
    const rang = d.etapes.indexOf(p.etape);
    const suivantes = d.etapes.filter((x, i) => i > rang || ['suivi'].includes(x));
    const corps = `<div class="form-modale"><p><b>${e(p.numero)}</b> · ${e(d.resident.nom ? `${d.resident.prenom} ${d.resident.nom}` : d.resident.reference)} · ${e(p.hopital || '—')} · ${e(T(`etapes.${p.etape}`))} · ${pres({ presence: d.resident.presence, niveau: d.resident.presence_niveau })}</p>
      ${d.actions?.length ? `<p class="note">${d.actions.map((a) => e(a.texte || a)).join(' · ')}</p>` : ''}
      ${ouvert ? `<fieldset><legend>${e(T('avancer'))}</legend>${champ('fp-etape', T('f_etape'), `<select id="fp-etape">${suivantes.map((x) => `<option value="${x}">${e(T(`etapes.${x}`))}</option>`).join('')}</select>`)}
        ${champ('fp-niv', T('f_niveau'), `<select id="fp-niv">${opts(TX[L()].niveau, 'confirme')}</select>`)}${champ('fp-src', T('f_source'), `<select id="fp-src">${opts(TX[L()].sources, 'appel')}</select>`)}
        ${champ('fp-det', T('f_detail'), '<input id="fp-det" maxlength="120">')}${champ('fp-cont', T('f_contenu'), '<textarea id="fp-cont" maxlength="500" rows="2"></textarea>')}
        ${champ('fp-heure', T('f_heure'), '<input id="fp-heure" type="datetime-local">')}${champ('fp-ret', T('f_retour'), '<input id="fp-ret" type="datetime-local">')}
        ${champ('fp-motif', T('f_motif'), `<select id="fp-motif"><option value="">—</option>${['retour_termine', 'sortie_definitive', 'transfert_autre_milieu', 'annule_erreur', 'deces', 'autre'].map((x) => `<option>${x}</option>`).join('')}</select>`)}
        <div class="ligne"><button type="button" class="btn pri" id="fp-avancer">${e(T('avancer'))}</button><button type="button" class="btn" id="fp-info">${e(T('informer'))}</button><button type="button" class="btn" id="fp-liaison">${e(T('liaison'))}</button></div></fieldset>` : ''}
      ${d.preparation?.elements?.length && rang >= d.etapes.indexOf('retour_annonce') ? `<fieldset><legend>${e(T('prep'))}</legend><p class="note">${e(T('prep_note'))}</p>
        ${d.preparation.elements.map((x) => `<div class="ligne"><span style="min-width:220px">${e(T(`prep_codes.${x.code}`))}</span><select data-prep="${x.code}"${x.derive || !ouvert ? ' disabled' : ''}>${opts(TX[L()].prep_st, x.statut)}</select><span class="note">${e(x.note || '')}</span></div>`).join('')}</fieldset>` : ''}
      <fieldset><legend>${e(T('infos'))}</legend>${liste(d.informations, (i) => `n° ${i.id} · ${h(i.survenu_le)} · ${e(T(`etapes.${i.etape}`))} · <b>${e(T(`niveau.${i.niveau}`))}</b> · ${e(T(`sources.${i.source}`))}${i.source_detail ? ` (${e(i.source_detail)})` : ''}${i.par_passerelle_org ? ` · ${e(i.par_passerelle_org)}` : ''}
        ${i.contenu ? `<div>${e(i.contenu)}</div>` : ''}<div class="note">${e(T('saisie', { h: h(i.saisi_le) }))}${i.par_nom ? ` · ${e(i.par_nom)}` : ''}${i.corrigee ? ` · ${e(T('corrigee'))}` : ''}${i.corrige_id ? ` · corrige n° ${i.corrige_id} (${e(i.motif_correction)})` : ''}</div>`)}
        ${ouvert ? `<div class="ligne">${champ('fp-corr', T('f_corrige'), '<input id="fp-corr" type="number" min="1" style="max-width:100px">')}${champ('fp-mcorr', T('f_motif_corr'), '<input id="fp-mcorr" maxlength="200">')}</div>` : ''}</fieldset>
      <fieldset><legend>${e(T('acces'))}</legend>${liste(d.acces_passerelle, (a) => `${e(a.destinataire_nom)} (${e(a.destinataire_organisation)}) · ${e(a.droits.join(', '))} · expire ${h(a.expire_le)}${a.revoque_le ? ' · révoqué' : ` <button type="button" class="btn" data-revoquer="${a.id}">${e(T('acces_rev'))}</button>`}`)}
        ${ouvert ? `<div class="ligne">${champ('fp-an', T('acces_nom'), '<input id="fp-an" maxlength="120">')}${champ('fp-ao', T('acces_org'), '<input id="fp-ao" maxlength="120">')}${champ('fp-ad', T('acces_duree'), '<input id="fp-ad" type="number" min="1" max="72" value="24" style="max-width:90px">')}</div>
          <label class="case"><input type="checkbox" id="fp-ar" checked> ${e(T('acces_rep'))}</label><button type="button" class="btn" id="fp-acces">${e(T('acces_creer'))}</button><div id="fp-acces-res"></div>` : ''}</fieldset>
      <details><summary>${e(T('evts'))}</summary>${liste(d.evenements || [], (x) => `${h(x.survenu_le)} · ${e(x.type)} · ${e(T(`niveau.${x.niveau}`))}${x.source ? ` · ${e(x.source)}` : ''}`)}</details></div>`;
    modale(`${p.numero}`, corps, [{ label: T('fermer'), run: () => { vueParcours(); return true; } }]);
    document.querySelector('#modale .boite')?.classList.add('large');
    const commun = () => ({ niveau: val('fp-niv'), source: val('fp-src'), source_detail: val('fp-det'), contenu: val('fp-cont'), survenu_le: isoLocal(val('fp-heure')), version: p.version });
    const rafr = () => ficheParcours(id);
    document.getElementById('fp-avancer')?.addEventListener('click', async () => { const r = await essayer(() => api('POST', `/continuite/parcours/${id}/etape`, { ...commun(), etape: val('fp-etape'), retour_prevu_le: isoLocal(val('fp-ret')), motif_cloture: val('fp-motif'), cle: crypto.randomUUID?.() })); if (r) rafr(); });
    document.getElementById('fp-info')?.addEventListener('click', async () => { const r = await essayer(() => api('POST', `/continuite/parcours/${id}/informations`, { ...commun(), etape: val('fp-etape'), corrige_id: Number(val('fp-corr')) || undefined, motif_correction: val('fp-mcorr') })); if (r) rafr(); });
    document.getElementById('fp-liaison')?.addEventListener('click', () => ficheLiaison(id));
    document.querySelectorAll('[data-prep]').forEach((s) => { s.onchange = async () => { if (await essayer(() => api('PUT', `/continuite/parcours/${id}/preparation/${s.dataset.prep}`, { statut: s.value }))) rafr(); }; });
    document.querySelectorAll('[data-revoquer]').forEach((b) => { b.onclick = async () => { if (await essayer(() => api('POST', `/continuite/passerelle/${b.dataset.revoquer}/revoquer`))) rafr(); }; });
    document.getElementById('fp-acces')?.addEventListener('click', async () => {
      const r = await essayer(() => api('POST', '/continuite/passerelle', { objet: 'parcours', objet_id: id, destinataire_nom: val('fp-an'), destinataire_organisation: val('fp-ao'), duree_h: Number(val('fp-ad')) || 24, droits: val('fp-ar') ? ['consulter', 'repondre'] : ['consulter'] }));
      if (r) document.getElementById('fp-acces-res').innerHTML = `<p class="note">${e(T('acces_cree'))}</p><p>${e(T('acces_lien'))} : <code>${e(location.origin + r.lien)}</code></p><p>${e(T('acces_code'))} : <b class="num">${e(r.code)}</b></p>`;
    });
  }
  async function ficheLiaison(id) {
    let f; try { f = await api('GET', `/continuite/parcours/${id}/fiche-liaison`); } catch (err) { toast(err.message, true); return; }
    const w = window.open('', '_blank'); if (!w) return; w.opener = null;
    const r = f.resident || {};
    w.document.write(`<!doctype html><meta charset="utf-8"><title>${e(f.titre)} ${e(f.numero)}</title><style>body{font:14px system-ui;margin:24px;color:#1F2937}h1{font-size:20px}td{padding:4px 8px;border-bottom:1px solid #E2E8F0}</style>
      <h1>${e(f.titre)} · ${e(f.numero)}</h1><p>${e(f.milieu_de_vie?.nom)} (${e(f.milieu_de_vie?.type)}) → ${e(f.destination || '—')}</p>
      <table>${[['Référence', r.reference], ['Nom', r.nom ? `${r.prenom} ${r.nom}` : null], ['Date de naissance', r.date_naissance ? String(r.date_naissance).slice(0, 10) : null], ['Chambre', r.chambre], ['Langue', r.langue], ['Accessibilité', r.accessibilite]]
        .filter(([, x]) => x).map(([k, x]) => `<tr><td>${e(k)}</td><td>${e(x)}</td></tr>`).join('')}</table>
      <h2>Contacts</h2><ul>${(f.contacts || []).map((c) => `<li>${e([c.prenom, c.nom].filter(Boolean).join(' ') || '')} ${e(c.relation || '')} ${e(c.telephone || '')}${c.representant_legal ? ' (représentant)' : ''}</li>`).join('')}</ul>
      <ul>${(f.avertissements || []).map((a) => `<li>${e(a)}</li>`).join('')}</ul><p>Générée ${e(new Date(f.genere_le).toLocaleString())}${f.genere_par ? ` par ${e(f.genere_par)}` : ''}</p>`);
    w.document.close(); w.focus(); w.print();
  }

  /* ------------------------------------------------ Soins et interventions */
  const etatI = { vue: 'jour' };
  async function vueInterventions() {
    const v = document.getElementById('v-c-interventions'); if (!v) return;
    let d; try { d = await api('GET', `/continuite/interventions?etablissement_id=${ctx()}&vue=${etatI.vue}`); } catch (err) { erreur(v, err); return; }
    const c = d.compteurs;
    v.innerHTML = `${entete(T('i_titre', { etab: etabNom() }), T('i_intro'), `<button type="button" class="btn pri" id="i-nouvelle">${e(T('i_nouvelle'))}</button>`)}
      <div class="mvt-kpis">${kpi(c.total, T(`i_vues.${etatI.vue}`))}${kpi(c.a_confirmer, T('k_a_confirmer'), true)}${kpi(c.non_realisees, T('i_st.non_realisee'), true)}${kpi(c.sans_reponse, T('k_externes'), true)}${kpi(c.reportees, T('i_st.reportee'))}</div>
      <div class="mvt-vues">${Object.keys(TX.fr.i_vues).map((k) => `<button type="button" class="chip" data-i-vue="${k}" aria-pressed="${etatI.vue === k}">${e(T(`i_vues.${k}`))}</button>`).join('')}</div>
      ${d.interventions.length ? `<div class="tableau"><table><thead><tr><th>N°</th><th>${e(T('i_titre_f'))}</th><th>${e(T('p_resident'))}</th><th>${e(T('i_partenaire'))}</th><th>${e(T('i_prevue'))}</th><th>${e(T('h_statut'))}</th><th></th></tr></thead><tbody>
        ${d.interventions.map((i) => `<tr><td>${e(i.numero)}</td><td>${e(i.titre)}${i.acte_reserve ? ' <span class="badge">acte réservé</span>' : ''}${i.priorite !== 'routine' ? ` <span class="badge">${e(T(`priorites.${i.priorite}`))}</span>` : ''}</td>
          <td>${e(i.resident_ref || '—')}</td><td>${e(i.portee === 'externe' ? (i.partenaire || '—') : T('interne'))}${i.partenaire_connecte ? ' <span class="note">(Arrimo)</span>' : ''}</td><td>${h(i.prevue_le)}</td><td>${e(T(`i_st.${i.statut}`))}</td>
          <td>${actionsIntervention(i, d.motifs)}</td></tr>`).join('')}</tbody></table></div>` : `<p class="note">${e(T('aucun'))}</p>`}`;
    v.querySelectorAll('[data-i-vue]').forEach((b) => { b.onclick = () => { etatI.vue = b.dataset.iVue; vueInterventions(); }; });
    v.querySelectorAll('[data-i-act]').forEach((b) => { b.onclick = () => agirIntervention(Number(b.dataset.iId), b.dataset.iAct, Number(b.dataset.iVersion), d.motifs); });
    document.getElementById('i-nouvelle').onclick = () => formIntervention(d);
  }
  const ACTIONS_DE = { demandee: ['transmettre', 'accepter', 'refuser', 'annuler'], transmise: ['recevoir', 'accepter', 'refuser', 'annuler'], recue: ['accepter', 'refuser', 'annuler'], acceptee: ['planifier', 'demarrer', 'realiser', 'non_realiser', 'reporter', 'annuler'],
    planifiee: ['demarrer', 'realiser', 'non_realiser', 'reporter', 'annuler'], en_cours: ['realiser', 'non_realiser'], realisee: ['confirmer'], reportee: ['planifier', 'annuler'], non_realisee: ['planifier', 'annuler'] };
  function actionsIntervention(i) {
    let a = ACTIONS_DE[i.statut] || [];
    if (i.partenaire_connecte) a = a.filter((x) => ['annuler', 'confirmer', 'transmettre'].includes(x));   // le partenaire connecté répond lui-même
    return a.map((x) => `<button type="button" class="btn" data-i-act="${x}" data-i-id="${i.id}" data-i-version="${i.version}">${e(T(`i_act.${x}`))}</button>`).join(' ');
  }
  function agirIntervention(id, action, version, motifs, apres = vueInterventions) {
    const besoinMotif = ['refuser', 'non_realiser', 'reporter', 'annuler'].includes(action); const besoinDate = action === 'planifier';
    const go = async () => { const r = await essayer(() => api('POST', `/continuite/interventions/${id}/action`, { action, version, motif: val('ia-motif'), commentaire: val('ia-com'), prevue_le: isoLocal(val('ia-date')) })); if (r) { if (r.avertissement) toast(r.avertissement); apres(); } return !!r; };
    if (!besoinMotif && !besoinDate) { go(); return; }
    modale(T(`i_act.${action}`), `<div class="form-modale">${besoinMotif ? champ('ia-motif', T('i_motif'), `<select id="ia-motif">${(motifs || []).map((m) => `<option>${e(m)}</option>`).join('')}</select>`) : ''}
      ${besoinDate ? champ('ia-date', T('i_prevue'), '<input id="ia-date" type="datetime-local">') : ''}${champ('ia-com', 'Commentaire', '<input id="ia-com" maxlength="300">')}</div>`,
    [{ label: T('annuler') }, { label: T(`i_act.${action}`), pri: true, run: go }]);
  }
  async function formIntervention(d) {
    let res, an; try { [res, an] = await Promise.all([residentsOptions(), api('GET', `/reseau/annuaire?etablissement_id=${ctx()}`).catch(() => ({ organisations: [], etablissements: [] }))]); } catch (err) { toast(err.message, true); return; }
    const parts = [...(an.organisations || []).filter((o) => o.convention?.includes('interventions')).map((o) => `<option value="o${o.id}">${e(o.nom)}</option>`),
      ...(an.etablissements || []).filter((o) => o.convention?.includes('interventions')).map((o) => `<option value="e${o.id}">${e(o.nom)}</option>`)].join('');
    modale(T('i_nouvelle'), `<div class="form-modale">
      ${champ('if-mod', T('i_modele'), `<select id="if-mod"><option value="">—</option>${d.modeles.map((m) => `<option value="${m.code}">${e(m[L()] || m.fr)}</option>`).join('')}</select>`)}
      ${champ('if-titre', T('i_titre_f'), '<input id="if-titre" maxlength="120">')}${champ('if-type', T('i_type'), `<select id="if-type">${d.types.map((x) => `<option>${x}</option>`).join('')}</select>`)}
      ${champ('if-res', T('f_resident'), `<select id="if-res"><option value="">—</option>${res}</select>`)}
      ${champ('if-portee', T('i_portee'), `<select id="if-portee"><option value="interne">${e(T('interne'))}</option><option value="externe">${e(T('externe'))}</option></select>`)}
      ${champ('if-part', T('i_partenaire'), `<select id="if-part"><option value="">—</option>${parts}</select>`)}${champ('if-libre', T('i_part_libre'), '<input id="if-libre" maxlength="120">')}
      ${champ('if-date', T('i_prevue'), '<input id="if-date" type="datetime-local">')}${champ('if-prio', T('i_priorite'), `<select id="if-prio">${opts(TX[L()].priorites, 'routine')}</select>`)}
      ${champ('if-role', T('i_role'), '<select id="if-role"><option value="">—</option><option value="equipe_soins">equipe_soins</option><option value="coordonnateur">coordonnateur</option></select>')}
      <label class="case"><input type="checkbox" id="if-acte"> ${e(T('i_acte'))}</label>
      <div class="ligne">${champ('if-rec', T('i_recurrence'), `<select id="if-rec"><option value="">${e(T('aucune_rec'))}</option><option value="quotidienne">${e(T('quotidienne'))}</option><option value="hebdomadaire">${e(T('hebdomadaire'))}</option></select>`)}
        ${champ('if-occ', T('i_occ'), '<input id="if-occ" type="number" min="1" max="30" value="1" style="max-width:90px">')}</div></div>`,
    [{ label: T('annuler') }, { label: T('i_creer'), pri: true, run: async () => {
      const part = val('if-part') || '';
      const r = await essayer(() => api('POST', '/continuite/interventions', { etablissement_id: ctx(), modele: val('if-mod'), titre: val('if-titre'), type_service: val('if-type'), resident_id: Number(val('if-res')) || undefined,
        portee: val('if-portee'), partenaire_organisation_id: part.startsWith('o') ? Number(part.slice(1)) : undefined, partenaire_etablissement_id: part.startsWith('e') ? Number(part.slice(1)) : undefined,
        partenaire_libre: val('if-libre'), prevue_le: isoLocal(val('if-date')), priorite: val('if-prio'), assigne_role: val('if-role'), acte_reserve: val('if-acte'),
        recurrence: val('if-rec'), occurrences: Number(val('if-occ')) || 1, cle: crypto.randomUUID?.() }));
      if (r) vueInterventions(); return !!r; } }]);
    document.getElementById('if-mod').onchange = (ev) => { const m = d.modeles.find((x) => x.code === ev.target.value); if (!m) return;
      document.getElementById('if-titre').value = m[L()] || m.fr; document.getElementById('if-type').value = m.type_service; document.getElementById('if-portee').value = m.portee; document.getElementById('if-acte').checked = !!m.acte_reserve; };
  }

  /* ------------------------------------------------ Incidents */
  async function vueIncidents() {
    const v = document.getElementById('v-c-incidents'); if (!v) return;
    let d; try { d = await api('GET', `/continuite/incidents?etablissement_id=${ctx()}`); } catch (err) { erreur(v, err); return; }
    v.innerHTML = `${entete(T('x_titre', { etab: etabNom() }), T('x_intro'), `<button type="button" class="btn pri" id="x-nouveau">${e(T('x_nouveau'))}</button>`)}
      <div class="mvt-kpis">${kpi(d.compteurs.ouverts, T('k_incidents'))}${kpi(d.compteurs.urgents, T('urgents'), true)}</div>
      ${d.incidents.length ? d.incidents.map((x) => `<section class="panneau-c"><h3>${e(x.numero)} · ${e(T(`x_types.${x.type}`))}${x.urgent ? ' · urgent' : ''} <span class="note">${e(x.statut)}</span></h3>
        <p class="note">${h(x.survenu_le)} · ${e(x.resident_ref || '')} · ${e(x.signale_par_nom || '')}${x.responsable ? ` → ${e(x.responsable)}` : ''}${x.registre_reglementaire ? ` · ${e(T('x_registre'))}` : ''}</p>
        ${x.description ? `<p>${e(x.description)}</p>` : ''}${liste(x.actions || [], (a) => `${h(a.le)} · ${e(a.action)} <span class="note">${e(a.par || '')}</span>`)}
        ${x.statut !== 'clos' ? `<div class="ligne"><input data-x-texte="${x.id}" maxlength="300" placeholder="${e(T('x_action'))}"><button type="button" class="btn" data-x-action="${x.id}" data-v="${x.version}">${e(T('x_action'))}</button>
          <input data-x-motif="${x.id}" maxlength="300" placeholder="${e(T('x_motif'))}"><button type="button" class="btn" data-x-clore="${x.id}" data-v="${x.version}">${e(T('x_clore'))}</button></div>` : ''}</section>`).join('') : `<p class="note">${e(T('aucun'))}</p>`}`;
    v.querySelectorAll('[data-x-action]').forEach((b) => { b.onclick = async () => { if (await essayer(() => api('POST', `/continuite/incidents/${b.dataset.xAction}/action`, { action: 'action', texte: v.querySelector(`[data-x-texte="${b.dataset.xAction}"]`).value, version: Number(b.dataset.v) }))) vueIncidents(); }; });
    v.querySelectorAll('[data-x-clore]').forEach((b) => { b.onclick = async () => { if (await essayer(() => api('POST', `/continuite/incidents/${b.dataset.xClore}/action`, { action: 'clore', cloture_motif: v.querySelector(`[data-x-motif="${b.dataset.xClore}"]`).value, version: Number(b.dataset.v) }))) vueIncidents(); }; });
    document.getElementById('x-nouveau').onclick = async () => {
      let res; try { res = await residentsOptions(); } catch { res = ''; }
      modale(T('x_nouveau'), `<div class="form-modale"><p class="alerte-911"><b>${e(T('urg911'))}</b></p>${champ('xf-type', T('x_type'), `<select id="xf-type">${opts(TX[L()].x_types)}</select>`)}
        ${champ('xf-res', T('f_resident'), `<select id="xf-res"><option value="">—</option>${res}</select>`)}${champ('xf-desc', T('x_desc'), '<textarea id="xf-desc" maxlength="500" rows="3"></textarea>')}
        ${champ('xf-autre', 'Autre (précisez)', '<input id="xf-autre" maxlength="80">')}<label class="case"><input type="checkbox" id="xf-urg"> ${e(T('x_urgent'))}</label><label class="case"><input type="checkbox" id="xf-reg"> ${e(T('x_registre'))}</label></div>`,
      [{ label: T('annuler') }, { label: T('x_nouveau'), pri: true, run: async () => {
        const r = await essayer(() => api('POST', '/continuite/incidents', { etablissement_id: ctx(), type: val('xf-type'), resident_id: Number(val('xf-res')) || undefined, description: val('xf-desc'), type_autre: val('xf-autre'), urgent: val('xf-urg'), registre_reglementaire: val('xf-reg') }));
        if (r) { if (r.consigne_urgence) toast(r.consigne_urgence); if (r.rappel_registre) toast(r.rappel_registre); vueIncidents(); } return !!r; } }]);
    };
  }

  /* ------------------------------------------------ Arrimo Network */
  async function vueNetwork() {
    const v = document.getElementById('v-c-network'); if (!v) return;
    let an, m; try { [an, m] = await Promise.all([api('GET', `/reseau/annuaire?etablissement_id=${ctx()}`), api('GET', `/reseau/messages?etablissement_id=${ctx()}`)]); } catch (err) { erreur(v, err); return; }
    const convDe = (x) => (x.convention?.length ? T('n_conv', { s: x.convention.join(', ') }) : T('n_sans'));
    const avecMsg = [...(an.etablissements || []).filter((x) => x.convention?.includes('messagerie')).map((x) => `<option value="e${x.id}">${e(x.nom)}</option>`), ...(an.organisations || []).filter((x) => x.convention?.includes('messagerie')).map((x) => `<option value="o${x.id}">${e(x.nom)}</option>`)].join('');
    v.innerHTML = `${entete(T('n_titre', { etab: etabNom() }), T('n_intro'))}
      ${an.autonome ? `<p class="note">${e(T('n_autonome'))}</p>` : `<section class="panneau-c"><h3>${e(T('n_reseaux'))}</h3>${liste(an.reseaux || [], (r) => `${e(r.nom)} <span class="note">${e(r.type)}</span>`)}</section>`}
      <section class="panneau-c"><h3>${e(T('n_annuaire'))}</h3>${liste([...(an.etablissements || []), ...(an.organisations || [])], (x) => `${e(x.nom)} <span class="note">${e([x.type_local_code || x.type || x.type_etablissement, x.ville, x.region].filter(Boolean).join(' · '))} · ${e(convDe(x))}</span>`)}</section>
      <section class="panneau-c"><h3>${e(T('n_messages'))}${m.non_lus ? ` <span class="n">${m.non_lus}</span>` : ''}</h3>
        ${avecMsg ? `<div class="form-modale">${champ('nm-dest', T('n_dest'), `<select id="nm-dest">${avecMsg}</select>`)}${champ('nm-num', T('n_num'), '<input id="nm-num" maxlength="12">')}${champ('nm-sujet', T('n_sujet'), '<input id="nm-sujet" maxlength="120">')}
          ${champ('nm-corps', T('n_corps'), '<textarea id="nm-corps" maxlength="2000" rows="3"></textarea>')}<button type="button" class="btn pri" id="nm-envoyer">${e(T('n_envoyer'))}</button></div>` : ''}
        ${liste(m.messages, (x) => `<b>${e(x.recu ? T('n_recu') : T('n_envoye'))}</b> · ${e(x.de_nom)} → ${e(x.a_nom)} · ${h(x.cree_le)}${x.objet_numero ? ` · ${e(x.objet_numero)}` : ''}${x.sujet ? `<div><b>${e(x.sujet)}</b></div>` : ''}<div>${e(x.corps)}</div>
          ${x.recu && !x.lu_le ? `<button type="button" class="btn" data-lu="${x.id}">${e(T('n_lu'))}</button>` : `<span class="note">${x.lu_le ? `lu ${h(x.lu_le)}` : ''}</span>`}`)}</section>`;
    document.getElementById('nm-envoyer')?.addEventListener('click', async () => { const dst = val('nm-dest') || '';
      if (await essayer(() => api('POST', '/reseau/messages', { etablissement_id: ctx(), a_etablissement_id: dst.startsWith('e') ? Number(dst.slice(1)) : undefined, a_organisation_id: dst.startsWith('o') ? Number(dst.slice(1)) : undefined,
        objet_numero: val('nm-num'), objet: val('nm-num') ? (val('nm-num').startsWith('PH') ? 'parcours' : val('nm-num').startsWith('IV') ? 'intervention' : 'general') : undefined, sujet: val('nm-sujet'), corps: val('nm-corps') }))) vueNetwork(); });
    v.querySelectorAll('[data-lu]').forEach((b) => { b.onclick = async () => { if (await essayer(() => api('POST', `/reseau/messages/${b.dataset.lu}/lu`, { etablissement_id: ctx() }))) vueNetwork(); }; });
  }

  window.ArrimoSoins = { vues: { 'c-journee': vueJournee, 'c-parcours': vueParcours, 'c-interventions': vueInterventions, 'c-incidents': vueIncidents, 'c-network': vueNetwork }, ficheParcours, agirIntervention };
})();
