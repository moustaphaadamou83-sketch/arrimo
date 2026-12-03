/* Module unique « Mouvements » des CHSLD et assistant « Demander un transfert » (refonte CHSLD / LTC, 2 déc. 2026).
   Une liste, des vues (À traiter, Arrivées, Départs, En cours, Historique, Tous) et des filtres par type ; chaque dossier montre sa
   prochaine action, qui doit agir, les heures réelles et ouvre l'écran détaillé existant. Les compteurs viennent de la même liste.
   L'assistant reprend la fiche du résident (aucune ressaisie), cherche les destinations (proximité, capacités déclarées ou confirmées)
   et utilise les moteurs existants (hospitalisation, transfert inter-CHSLD). En urgence vitale : 911 d'abord, jamais Arrimo. */
(() => {
  const TXT = {
    fr: { titre: 'Mouvements · {etab}', intro: 'Admissions, transferts, hospitalisations, retours, sorties et départs : un seul endroit, la prochaine action toujours visible.',
      demander: 'Demander un transfert', csv: 'Exporter (CSV)', rechercher: 'Rechercher un nom ou un numéro', vues: { a_traiter: 'À traiter', arrivees: 'Arrivées', departs: 'Départs', en_cours: 'En cours', historique: 'Historique', tous: 'Tous' },
      types: { chsld_hopital: 'CHSLD → hôpital', admission_nsa: 'Hôpital → CHSLD (NSA)', inter_chsld: 'CHSLD → CHSLD', retour_hospitalisation: 'Retour d’hospitalisation', sortie_temporaire: 'Sortie temporaire', domicile: 'Retour à domicile', depart_definitif: 'Départ définitif', autre: 'Autre mouvement' },
      tous_types: 'Tous les types', aucune: 'Aucun dossier dans cette vue.', prochaine: 'Prochaine action', agit: 'À faire par', vous: 'votre établissement', cree: 'Créé', depart: 'Départ réel', arrivee: 'Arrivée réelle', prevu: 'Prévu', ouvrir: 'Ouvrir le dossier', transport: 'Transport', depuis: 'depuis {d}', a_moi: 'À vous',
      etats: { a_traiter: 'À traiter', en_cours: 'En cours', termine: 'Terminé' }, cree_par: 'par {n}',
      w_titre: 'Demander un transfert', w_resident: 'Résident', w_chercher_res: 'Nom, prénom ou identifiant', w_type: 'Destination recherchée', w_hopital: 'Hôpital', w_chsld: 'CHSLD',
      w_readapt: 'Centre de réadaptation', w_autre: 'Autre établissement', w_non_dispo: 'Ce type de destination n’est pas encore relié dans Arrimo : organisez le transport depuis « Transports ».',
      w_motif: 'Motif administratif (aucune donnée clinique)', w_urgence: 'Caractère de la demande (évaluation professionnelle)', u_courante: 'Non urgent', u_prioritaire: 'Prioritaire', u_immediate: 'Urgent',
      w_911: 'Urgence vitale : appelez le 911 immédiatement. Arrimo ne remplace jamais l’appel et ne doit jamais le retarder.',
      w_chercher: 'Rechercher les établissements', w_dest: 'Établissements (le plus proche d’abord)', w_km: '{km} km · ~{min} min (estimation)', w_conf: 'places confirmées : {n}', w_decl: 'places déclarées : {n} (non confirmées)', w_aucune: 'aucune place libre déclarée',
      w_maj: 'dernière confirmation {h}', w_reco: 'OG recommande', w_services: 'Services : {s}', w_identite: 'J’ai vérifié l’identité du résident', w_transmettre: 'Transmettre la demande', w_ok: 'Demande transmise : suivez-la dans Mouvements.',
      w_choisir_res: 'Choisissez d’abord un résident.', w_choisir_dest: 'Choisissez une destination.', w_urg_etat: 'urgence : {e}', etats_urg: { ouvert: 'ouverte', capacite_limitee: 'capacité limitée', saturation: 'saturée', delestage: 'délestage' } },
    en: { titre: 'Resident Movements · {etab}', intro: 'Admissions, transfers, hospital stays, returns, leaves and departures: one place, the next action always visible.',
      demander: 'Request a transfer', csv: 'Export (CSV)', rechercher: 'Search a name or number', vues: { a_traiter: 'To handle', arrivees: 'Arrivals', departs: 'Departures', en_cours: 'In progress', historique: 'History', tous: 'All' },
      types: { chsld_hopital: 'Home → hospital', admission_nsa: 'Hospital → home (ALC)', inter_chsld: 'Home → home', retour_hospitalisation: 'Return from hospital', sortie_temporaire: 'Temporary leave', domicile: 'Return home', depart_definitif: 'Permanent departure', autre: 'Other movement' },
      tous_types: 'All types', aucune: 'No file in this view.', prochaine: 'Next action', agit: 'To be done by', vous: 'your facility', cree: 'Created', depart: 'Actual departure', arrivee: 'Actual arrival', prevu: 'Planned', ouvrir: 'Open the file', transport: 'Transport', depuis: 'for {d}', a_moi: 'Yours',
      etats: { a_traiter: 'To handle', en_cours: 'In progress', termine: 'Completed' }, cree_par: 'by {n}',
      w_titre: 'Request a transfer', w_resident: 'Resident', w_chercher_res: 'Name or identifier', w_type: 'Destination sought', w_hopital: 'Hospital', w_chsld: 'Long-term care home',
      w_readapt: 'Rehabilitation centre', w_autre: 'Other facility', w_non_dispo: 'This destination type is not connected in Arrimo yet: arrange the transport from “Transports”.',
      w_motif: 'Administrative reason (no clinical data)', w_urgence: 'Nature of the request (professional assessment)', u_courante: 'Non-urgent', u_prioritaire: 'Priority', u_immediate: 'Urgent',
      w_911: 'Life-threatening emergency: call 911 immediately. Arrimo never replaces the call and must never delay it.',
      w_chercher: 'Search facilities', w_dest: 'Facilities (nearest first)', w_km: '{km} km · ~{min} min (estimate)', w_conf: 'confirmed beds: {n}', w_decl: 'declared beds: {n} (not confirmed)', w_aucune: 'no free bed declared',
      w_maj: 'last confirmed {h}', w_reco: 'OG suggests', w_services: 'Services: {s}', w_identite: 'I have verified the resident’s identity', w_transmettre: 'Send the request', w_ok: 'Request sent: follow it in Resident Movements.',
      w_choisir_res: 'Choose a resident first.', w_choisir_dest: 'Choose a destination.', w_urg_etat: 'emergency: {e}', etats_urg: { ouvert: 'open', capacite_limitee: 'limited capacity', saturation: 'saturated', delestage: 'diverting' } },
  };
  const e = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const L = () => ((document.documentElement.lang || '').startsWith('en') ? 'en' : 'fr');
  const X = () => TXT[L()];
  const T = (k, p = {}) => String(k.split('.').reduce((o, c) => o?.[c], X()) ?? k).replace(/\{(\w+)\}/g, (_, n) => p[n] ?? '');
  const fz = () => (typeof fuseau === 'function' ? fuseau() : undefined);
  const h = (iso) => (iso ? new Date(iso).toLocaleString(L() === 'en' ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: fz() }) : '—');
  const duree = (min) => { if (min == null || min < 0) return '—'; const j = Math.floor(min / 1440); const hh = Math.floor((min % 1440) / 60); const m = min % 60; return j ? `${j} j ${hh} h` : hh ? `${hh} h ${String(m).padStart(2, '0')}` : `${m} min`; };
  const etat = { vue: 'a_traiter', type: '', q: '' };

  async function afficher(v, o) {
    if (!v) return;
    let d; try { d = await o.api('GET', `/chsld/mouvements?etablissement_id=${o.etablissement_id}`); } catch (err) { v.innerHTML = `<p class="note">${e(err.message)}</p>`; return; }
    const decal = new Date(d.maintenant).getTime() - Date.now();
    const filtre = (x) => (etat.vue === 'tous' ? true : etat.vue === 'historique' ? x.etat === 'termine' : etat.vue === 'arrivees' ? x.etat !== 'termine' && x.sens === 'arrivee'
      : etat.vue === 'departs' ? x.etat !== 'termine' && x.sens === 'depart' : x.etat === etat.vue)
      && (!etat.type || x.type === etat.type)
      && (!etat.q || `${x.numero} ${x.personne?.nom || ''} ${x.personne?.reference || ''} ${x.origine || ''} ${x.destination || ''}`.toLocaleLowerCase().includes(etat.q.toLocaleLowerCase()));
    const vus = d.dossiers.filter(filtre);
    const typesPresents = Object.keys(d.compteurs.types);
    const etabNom = (typeof etabCtx === 'function' ? etabCtx()?.nom : '') || '';
    v.innerHTML = `<div class="entete"><div><h2>${e(T('titre', { etab: etabNom }))}</h2><p>${e(T('intro'))}</p></div>
        <div class="actions"><button type="button" class="btn" data-mvt-csv>${e(T('csv'))}</button><button type="button" class="btn pri" data-mvt-demander>${e(T('demander'))}</button></div></div>
      <div class="mvt-vues" role="tablist">${['a_traiter', 'arrivees', 'departs', 'en_cours', 'historique', 'tous'].map((k) => `<button type="button" role="tab" class="chip" data-mvt-vue="${k}" aria-pressed="${etat.vue === k}">${e(T(`vues.${k}`))} <b class="num">${d.compteurs[k]}</b></button>`).join('')}</div>
      <div class="ligne mvt-filtres"><label class="sr-only" for="mvt-q">${e(T('rechercher'))}</label><input id="mvt-q" type="search" autocomplete="off" placeholder="${e(T('rechercher'))}" value="${e(etat.q)}">
        <select id="mvt-type" aria-label="${e(T('tous_types'))}"><option value="">${e(T('tous_types'))}</option>${typesPresents.map((k) => `<option value="${k}"${etat.type === k ? ' selected' : ''}>${e(T(`types.${k}`))} (${d.compteurs.types[k]})</option>`).join('')}</select></div>
      <div class="mvt-liste">${vus.length ? vus.map((x) => carte(x, decal)).join('') : `<p class="note">${e(T('aucune'))}</p>`}</div>`;
    v.querySelectorAll('[data-mvt-vue]').forEach((b) => { b.onclick = () => { etat.vue = b.dataset.mvtVue; afficher(v, o); }; });
    v.querySelector('#mvt-type').onchange = (ev) => { etat.type = ev.target.value; afficher(v, o); };
    const q = v.querySelector('#mvt-q'); q.oninput = () => { clearTimeout(q.t); q.t = setTimeout(() => { etat.q = q.value; afficher(v, o).then(() => { const n = v.querySelector('#mvt-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }); }, 300); };
    v.querySelector('[data-mvt-demander]').onclick = () => demanderTransfert(o);
    // Rapport opérationnel : la vue affichée, en CSV (référence seulement ; aucune donnée clinique)
    v.querySelector('[data-mvt-csv]').onclick = () => {
      const q = (x) => `"${String(x ?? '').replace(/^([=+\-@\t\r])(?!\d)/, "'$1").replace(/"/g, '""')}"`;
      const lignes = [['numero', 'type', 'sens', 'etat', 'statut', 'reference', 'origine', 'destination', 'prochaine_action', 'a_faire_par', 'cree_le', 'depart_reel', 'arrivee_reelle', 'prevu_le'].join(';'),
        ...vus.map((x) => [x.numero, T(`types.${x.type}`), x.sens, T(`etats.${x.etat}`), x.statut, x.personne?.reference, x.origine, x.destination, x.prochaine_action, x.agit, x.cree_le, x.depart_reel, x.arrivee_reelle, x.prevu_le].map(q).join(';'))];
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + lignes.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
      a.download = `mouvements-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
    v.querySelectorAll('[data-mvt-ouvrir]').forEach((b) => { b.onclick = () => {
      if (b.dataset.resident && window.etat) window.etat.chResident = Number(b.dataset.resident);
      o.ouvrir?.(b.dataset.mvtOuvrir);
    }; });
  }
  function carte(x, decal) {
    const depuis = Math.round((Date.now() + decal - new Date(x.maj_le || x.cree_le).getTime()) / 60000);
    const lieu = [x.origine, x.destination].filter(Boolean).map(e).join(' → ');
    return `<article class="item mvt-carte etat-${e(x.etat)}" data-mvt="${e(x.cle)}"><div>
      <div><b class="num">${e(x.numero)}</b> <span class="badge">${e(T(`types.${x.type}`))}</span> <span class="pastille">${e(T(`etats.${x.etat}`))}</span>${x.a_moi && x.etat !== 'termine' ? ` <span class="badge fort">${e(T('a_moi'))}</span>` : ''}</div>
      <div><b class="donnee">${e(x.personne?.nom || x.personne?.reference || '—')}</b>${x.personne?.nom && x.personne?.reference ? ` <span class="note num">${e(x.personne.reference)}</span>` : ''}${lieu ? ` · <span class="donnee">${lieu}</span>` : ''}</div>
      <div class="mvt-prochaine"><span class="note">${e(T('prochaine'))}</span> <b>${e(x.prochaine_action)}</b>${x.agit && x.etat !== 'termine' ? ` · <span class="note">${e(T('agit'))}</span> <span class="donnee">${e(x.agit)}</span>` : ''} <span class="note">(${e(T('depuis', { d: duree(depuis) }))})</span></div>
      <div class="note">${e(T('cree'))} ${e(h(x.cree_le))}${x.cree_par ? ` ${e(T('cree_par', { n: x.cree_par }))}` : ''}${x.prevu_le ? ` · ${e(T('prevu'))} ${e(h(x.prevu_le))}` : ''}${x.depart_reel ? ` · ${e(T('depart'))} ${e(h(x.depart_reel))}` : ''}${x.arrivee_reelle ? ` · ${e(T('arrivee'))} ${e(h(x.arrivee_reelle))}` : ''}${x.transport ? ` · ${e(T('transport'))} ${e(x.transport.numero)} (${e(x.transport.statut)}${x.transport.unite ? ` · ${e(x.transport.unite)}` : ''})` : ''}</div></div>
      <div class="actions"><button type="button" class="btn" data-mvt-ouvrir="${e(x.ecran)}"${x.personne?.resident_id && x.ecran === 'c-residents' ? ` data-resident="${x.personne.resident_id}"` : ''}>${e(T('ouvrir'))}</button></div></article>`;
  }

  /* ---------- Demander un transfert : résident → destination → motif et caractère → établissements → transmission ---------- */
  async function demanderTransfert(o, residentId = null) {
    const residents = await o.api('GET', `/chsld/residents?etablissement_id=${o.etablissement_id}&statut=present`).catch(() => []);
    const etatW = { resident: residents.find((r) => r.id === Number(residentId)) || null, type: 'hopital', dest: null, liste: null };
    const ligneRes = (r) => `<button type="button" class="ligne-res${etatW.resident?.id === r.id ? ' choisi' : ''}" data-w-res="${r.id}"><b class="donnee">${e(r.prenom)} ${e(r.nom)}</b> <span class="note num">${e(r.reference)}</span> <span class="note">${e(r.unite || '')} ${e(r.lit || '')}</span></button>`;
    const corps = `<p class="bandeau">${e(T('w_911'))}</p>
      <label class="lbl" for="w-q">${e(T('w_resident'))}</label><input id="w-q" type="search" autocomplete="off" placeholder="${e(T('w_chercher_res'))}" value="${e(etatW.resident ? `${etatW.resident.prenom} ${etatW.resident.nom}` : '')}">
      <div id="w-res" class="w-res"></div>
      <p class="lbl">${e(T('w_type'))}</p><div class="chips" id="w-type">${['hopital', 'chsld', 'readapt', 'autre'].map((k) => `<button type="button" class="chip" data-w-type="${k}" aria-pressed="${k === etatW.type}">${e(T(`w_${k === 'readapt' ? 'readapt' : k === 'autre' ? 'autre' : k}`))}</button>`).join('')}</div>
      <p class="note" id="w-non-dispo" hidden>${e(T('w_non_dispo'))}</p>
      <div id="w-urgence-zone"><label class="lbl" for="w-urgence">${e(T('w_urgence'))}</label><select id="w-urgence">${['courante', 'prioritaire', 'immediate'].map((k) => `<option value="${k}">${e(T(`u_${k}`))}</option>`).join('')}</select></div>
      <label class="lbl" for="w-motif">${e(T('w_motif'))}</label><input id="w-motif" maxlength="200" autocomplete="off">
      <p><button type="button" class="btn" id="w-chercher">${e(T('w_chercher'))}</button></p><div id="w-dest"></div>
      <label class="case"><input type="checkbox" id="w-id"> ${e(T('w_identite'))}</label>`;
    o.modale(T('w_titre'), corps, [{ label: L() === 'en' ? 'Cancel' : 'Annuler' }, { label: T('w_transmettre'), pri: true, run: async () => {
      if (!etatW.resident) { o.toast?.(T('w_choisir_res'), true); return false; }
      if (!['hopital', 'chsld'].includes(etatW.type)) { o.toast?.(T('w_non_dispo'), true); return false; }
      if (!etatW.dest) { o.toast?.(T('w_choisir_dest'), true); return false; }
      const r = etatW.resident; const motif = document.getElementById('w-motif').value;
      const cle = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '');
      try {
        if (etatW.type === 'hopital') await o.api('POST', `/chsld/residents/${r.id}/hospitalisation`, { hopital_id: etatW.dest, motif_admin: motif, identite_verifiee: document.getElementById('w-id').checked, version: r.version, cle, urgence_declaree: document.getElementById('w-urgence').value });
        else await o.api('POST', `/chsld/residents/${r.id}/transfert-chsld`, { destination_id: etatW.dest, motif_admin: motif, version: r.version });
      } catch (err) { o.toast?.(err.message, true); return false; }
      o.toast?.(T('w_ok')); etat.vue = 'a_traiter'; o.ouvrir?.('mouvements'); return true;
    } }]);
    const zoneRes = document.getElementById('w-res');
    const dessinerRes = () => { const q = document.getElementById('w-q').value.trim().toLocaleLowerCase();
      const l = residents.filter((r) => !q || `${r.prenom} ${r.nom} ${r.reference}`.toLocaleLowerCase().includes(q)).slice(0, 6);
      zoneRes.innerHTML = etatW.resident && q === `${etatW.resident.prenom} ${etatW.resident.nom}`.toLocaleLowerCase() ? ligneRes(etatW.resident) : l.map(ligneRes).join('');
      zoneRes.querySelectorAll('[data-w-res]').forEach((b) => { b.onclick = () => { etatW.resident = residents.find((r) => r.id === Number(b.dataset.wRes)); document.getElementById('w-q').value = `${etatW.resident.prenom} ${etatW.resident.nom}`; dessinerRes(); }; }); };
    document.getElementById('w-q').oninput = dessinerRes; dessinerRes();
    document.querySelectorAll('[data-w-type]').forEach((b) => { b.onclick = () => {
      etatW.type = b.dataset.wType; etatW.dest = null; document.getElementById('w-dest').innerHTML = '';
      document.querySelectorAll('[data-w-type]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      const ok = ['hopital', 'chsld'].includes(etatW.type);
      document.getElementById('w-non-dispo').hidden = ok; document.getElementById('w-chercher').hidden = !ok;
      document.getElementById('w-urgence-zone').hidden = etatW.type !== 'hopital';
    }; });
    document.getElementById('w-chercher').onclick = async () => {
      const z = document.getElementById('w-dest');
      let d; try { d = await o.api('GET', `/chsld/destinations?etablissement_id=${o.etablissement_id}&type=${etatW.type}`); } catch (err) { z.innerHTML = `<p class="note">${e(err.message)}</p>`; return; }
      etatW.dest = d.recommandation?.id || null;
      z.innerHTML = `<p class="lbl">${e(T('w_dest'))}</p><p class="note">${e(d.avertissement)}</p>${d.destinations.map((x) => `<label class="case w-dest${x.id === etatW.dest ? ' reco' : ''}"><input type="radio" name="w-dest" value="${x.id}"${x.id === etatW.dest ? ' checked' : ''}>
        <span><b class="donnee">${e(x.nom)}</b>${d.recommandation?.id === x.id ? ` <span class="badge fort">${e(T('w_reco'))}</span>` : ''}<br><span class="note">${x.distance_km != null ? e(T('w_km', { km: String(x.distance_km).replace('.', L() === 'en' ? '.' : ','), min: x.minutes_estimees })) : ''}
        · ${e(x.capacite === 'confirmee' ? T('w_conf', { n: x.libres_confirmes }) : x.capacite === 'declaree' ? T('w_decl', { n: x.libres_declares }) : T('w_aucune'))}${x.confirme_le ? ` · ${e(T('w_maj', { h: h(x.confirme_le) }))}` : ''}${x.urgence ? ` · ${e(T('w_urg_etat', { e: T(`etats_urg.${x.urgence}`) }))}` : ''}</span>
        ${x.services?.length ? `<br><span class="note">${e(T('w_services', { s: x.services.map((s) => s.nom).join(', ') }))}</span>` : ''}</span></label>`).join('')}
        ${d.recommandation ? `<p class="note">${e(T('w_reco'))} : ${e(d.recommandation.raison)}</p>` : ''}`;
      z.querySelectorAll('input[name="w-dest"]').forEach((i) => { i.onchange = () => { etatW.dest = Number(i.value); }; });
    };
  }
  /** Accueil du CHSLD : bloc « Mouvements » (compteurs cliquables, même liste que l'écran) et raccourcis vers les actions courantes. */
  const R = {
    fr: { titre: 'Mouvements et raccourcis', k_a_traiter: 'À traiter', k_arrivees: 'Arrivées attendues', k_hosp: 'Résidents hospitalisés', k_retours: 'Retours attendus', k_demandes: 'Demandes d’hébergement en cours', k_departs: 'Départs en cours',
      r_resident: 'Rechercher un résident', r_transfert: 'Demander un transfert', r_place: 'Rechercher une place', r_bourse: 'Bourse des places', r_demandes: 'Demandes d’hébergement', r_mouvements: 'Mouvements', r_agenda: 'Agenda', r_proches: 'Proches', r_chrono: 'Chrono' },
    en: { titre: 'Movements and shortcuts', k_a_traiter: 'To handle', k_arrivees: 'Expected arrivals', k_hosp: 'Residents in hospital', k_retours: 'Expected returns', k_demandes: 'Placement requests in progress', k_departs: 'Departures in progress',
      r_resident: 'Find a resident', r_transfert: 'Request a transfer', r_place: 'Find a bed', r_bourse: 'Bed Availability', r_demandes: 'Placement requests', r_mouvements: 'Resident Movements', r_agenda: 'Visit Calendar', r_proches: 'Family & Caregivers', r_chrono: 'Chrono' } };
  async function raccourcis(v, o) {
    const z = v.querySelector('.ds-accueil') || v; if (z.querySelector('.mvt-raccourcis')) return;
    const ecrans = (typeof etabCtx === 'function' ? etabCtx()?.ecrans : null) || [];
    const peut = (x) => ecrans.includes(x);
    const d = peut('mouvements') ? await o.api('GET', `/chsld/mouvements?etablissement_id=${o.etablissement_id}`).catch(() => null) : null;
    const K = (k) => R[L()][k];
    const ouverts = d ? d.dossiers.filter((x) => x.etat !== 'termine') : [];
    const kpis = d ? [['k_a_traiter', d.compteurs.a_traiter, 'a_traiter', ''], ['k_arrivees', d.compteurs.arrivees, 'arrivees', ''],
      ['k_hosp', ouverts.filter((x) => x.type === 'chsld_hopital' && x.etat === 'en_cours').length, 'en_cours', 'chsld_hopital'], ['k_retours', ouverts.filter((x) => x.type === 'retour_hospitalisation').length, 'tous', 'retour_hospitalisation'],
      ['k_demandes', ouverts.filter((x) => x.type === 'admission_nsa').length, 'tous', 'admission_nsa'], ['k_departs', d.compteurs.departs, 'departs', '']] : [];
    const liens = [['r_resident', 'c-residents'], ['r_transfert', '#transfert'], ['r_place', 'bourse'], ['r_demandes', 'c-demandes'], ['r_mouvements', 'mouvements'], ['r_agenda', 'agenda'], ['r_proches', 'proches'], ['r_chrono', 'chrono']]
      .filter(([, x]) => x === '#transfert' ? peut('mouvements') : peut(x));
    const bloc = document.createElement('section'); bloc.className = 'panneau-c mvt-raccourcis';
    bloc.innerHTML = `<h3>${e(K('titre'))}</h3>${kpis.length ? `<div class="mvt-kpis">${kpis.map(([k, n, vue, type]) => `<button type="button" class="mvt-kpi${n && ['k_a_traiter', 'k_retours'].includes(k) ? ' alerte' : ''}" data-r-vue="${vue}" data-r-type="${type}"><b class="num">${n}</b><span>${e(K(k))}</span></button>`).join('')}</div>` : ''}
      <div class="mvt-liens">${liens.map(([k, x]) => `<button type="button" class="btn${x === '#transfert' ? ' pri' : ''}" data-r-aller="${x}">${e(K(k))}</button>`).join('')}</div>`;
    const id = z.querySelector('#acc-identite'); if (id) id.after(bloc); else z.prepend(bloc);
    bloc.querySelectorAll('[data-r-vue]').forEach((b) => { b.onclick = () => { etat.vue = b.dataset.rVue; etat.type = b.dataset.rType; etat.q = ''; o.ouvrir?.('mouvements'); }; });
    bloc.querySelectorAll('[data-r-aller]').forEach((b) => { b.onclick = () => (b.dataset.rAller === '#transfert' ? demanderTransfert(o) : o.ouvrir?.(b.dataset.rAller)); });
  }
  window.ArrimoMouvements = { afficher, demanderTransfert, raccourcis };
})();
