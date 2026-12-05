/* Trajectoires interétablissements (5 déc. 2026) : admissions et changements de milieu de vie, circuit MAH ou direct,
   et vue unifiée de tous les parcours de l'établissement classés par type (chaque ligne renvoie à son module).
   Toutes les règles sont côté serveur : l'écran ne propose que l'étape dont l'utilisateur est responsable. */
(() => {
  const TX = {
    fr: {
      titre: 'Trajectoires · {etab}', intro: 'Admissions et changements de milieu de vie. Une place en CHSLD public ou conventionné, en RI ou en RTF est attribuée par le mécanisme d’accès à l’hébergement (MAH), jamais par l’établissement d’origine.',
      vue: 'Tous les parcours en cours, par type', nouvelle: 'Nouvelle trajectoire', aucun: 'Aucune trajectoire en cours.', prochaine: 'Prochaine étape', resp: 'responsable',
      types: { hospitalisation_urgente: 'Hospitalisation urgente', hospitalisation_planifiee: 'Hospitalisation planifiée', retour_hospitalier: 'Retour hospitalier', admission_permanente: 'Admission permanente',
        hebergement_temporaire: 'Hébergement temporaire', changement_milieu: 'Changement de milieu de vie', services_externes: 'Demande de services externes' },
      modules: { trajectoires: 'Trajectoires', parcours_hospitaliers: 'Parcours hospitaliers', coordinations: 'Coordination', demandes_hebergement: 'Demandes d’hébergement', interventions: 'Interventions' },
      etapes: { demande: 'Demande', evaluation_requise: 'Évaluation requise', evaluation_realisee: 'Évaluation réalisée', orientation_autorisee: 'Orientation autorisée', attente_place: 'Attente de place',
        place_confirmee: 'Place confirmée', preparation: 'Préparation', transport: 'Transport', reception: 'Réception', admission_terminee: 'Admission terminée' },
      statuts: { en_cours: 'En cours', terminee: 'Terminée', refusee: 'Refusée', annulee: 'Annulée' },
      acteurs: { origine: 'établissement d’origine', destination: 'ressource d’accueil', mah: 'MAH', connecteur: 'logiciel du MAH' },
      genres: { rpa: 'RPA', ri: 'RI', rtf: 'RTF', chsld_public: 'CHSLD public', chsld_conventionne: 'CHSLD privé conventionné', chsld_prive: 'CHSLD privé', maison_aines: 'Maison des aînés', chsld: 'CHSLD', hopital: 'Hôpital', domicile: 'Domicile' },
      circuit: { mah: 'Circuit MAH', direct: 'Admission directe (privée)' },
      motifs: { non_admissible: 'Non admissible', capacite_insuffisante: 'Capacité insuffisante', aucune_place: 'Aucune place', besoin_non_couvert: 'Besoin non couvert', dossier_incomplet: 'Dossier incomplet',
        choix_usager: 'Choix de l’usager', etat_change: 'Situation changée', deces: 'Décès', doublon: 'Doublon', consentement_retire: 'Consentement retiré', autre: 'Autre',
        evaluation_en_attente: 'Évaluation en attente', transport_indisponible: 'Transport indisponible', chambre_non_prete: 'Chambre non prête', documents_manquants: 'Documents manquants', famille_indisponible: 'Famille indisponible' },
      faire: 'Consigner', refuser: 'Refuser', annuler: 'Annuler', decliner: 'Décliner la place', retard: 'Signaler un retard', motif: 'Motif', lit: 'Place réservée', destination: 'Ressource attribuée',
      f_type: 'Type', f_resident: 'Résident', f_lit: 'Lit (patient prêt à partir)', f_genre: 'Ressource visée', f_dest: 'Ressource (admission directe)', f_mah: 'Mécanisme d’accès', f_consent: 'Consentement donné par',
      usager: 'l’usager', representant: 'son représentant', f_fin: 'Fin prévue (hébergement temporaire)', f_prenom: 'Prénom (fictif)', f_nom: 'Nom (fictif)', f_dn: 'Date de naissance (fictive)', creer: 'Transmettre',
      alerte: 'À relancer', historique: 'Historique', ok: 'Enregistré', fermer: 'Fermer', places: '{n} place(s) libre(s)', identite_note: 'Identité fictive : démonstration et recette seulement.',
    },
    en: {
      titre: 'Pathways · {etab}', intro: 'Admissions and moves between residential settings. A public or contracted LTC, RI or RTF place is assigned by the access mechanism (MAH), never by the facility of origin.',
      vue: 'All open pathways, by type', nouvelle: 'New pathway', aucun: 'No open pathway.', prochaine: 'Next step', resp: 'responsible',
      types: { hospitalisation_urgente: 'Emergency hospitalization', hospitalisation_planifiee: 'Planned hospitalization', retour_hospitalier: 'Hospital return', admission_permanente: 'Permanent admission',
        hebergement_temporaire: 'Temporary stay', changement_milieu: 'Change of residential setting', services_externes: 'External services request' },
      modules: { trajectoires: 'Pathways', parcours_hospitaliers: 'Hospital pathways', coordinations: 'Coordination', demandes_hebergement: 'Placement requests', interventions: 'Interventions' },
      etapes: { demande: 'Request', evaluation_requise: 'Assessment required', evaluation_realisee: 'Assessment done', orientation_autorisee: 'Referral authorized', attente_place: 'Waiting for a place',
        place_confirmee: 'Place confirmed', preparation: 'Preparation', transport: 'Transport', reception: 'Reception', admission_terminee: 'Admission completed' },
      statuts: { en_cours: 'Open', terminee: 'Completed', refusee: 'Refused', annulee: 'Cancelled' },
      acteurs: { origine: 'facility of origin', destination: 'receiving facility', mah: 'MAH', connecteur: 'MAH software' },
      genres: { rpa: 'RPA', ri: 'RI', rtf: 'RTF', chsld_public: 'Public LTC', chsld_conventionne: 'Contracted private LTC', chsld_prive: 'Private LTC', maison_aines: 'Seniors’ home', chsld: 'LTC', hopital: 'Hospital', domicile: 'Home' },
      circuit: { mah: 'MAH circuit', direct: 'Direct (private) admission' },
      motifs: { non_admissible: 'Not eligible', capacite_insuffisante: 'Insufficient capacity', aucune_place: 'No place', besoin_non_couvert: 'Need not covered', dossier_incomplet: 'Incomplete file',
        choix_usager: 'User’s choice', etat_change: 'Situation changed', deces: 'Death', doublon: 'Duplicate', consentement_retire: 'Consent withdrawn', autre: 'Other',
        evaluation_en_attente: 'Assessment pending', transport_indisponible: 'Transport unavailable', chambre_non_prete: 'Room not ready', documents_manquants: 'Missing documents', famille_indisponible: 'Family unavailable' },
      faire: 'Record', refuser: 'Refuse', annuler: 'Cancel', decliner: 'Decline the place', retard: 'Report a delay', motif: 'Reason', lit: 'Reserved place', destination: 'Assigned resource',
      f_type: 'Type', f_resident: 'Resident', f_lit: 'Bed (patient ready to leave)', f_genre: 'Target resource', f_dest: 'Resource (direct admission)', f_mah: 'Access mechanism', f_consent: 'Consent given by',
      usager: 'the user', representant: 'their representative', f_fin: 'Planned end (temporary stay)', f_prenom: 'First name (fictitious)', f_nom: 'Last name (fictitious)', f_dn: 'Date of birth (fictitious)', creer: 'Send',
      alerte: 'Follow up', historique: 'History', ok: 'Saved', fermer: 'Close', places: '{n} free place(s)', identite_note: 'Fictitious identity: demo and testing only.',
    },
  };
  const e = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const L = () => ((document.documentElement.lang || '').startsWith('en') ? 'en' : 'fr');
  const T = (k, p = {}) => String(k.split('.').reduce((o, c) => o?.[c], TX[L()]) ?? k).replace(/\{(\w+)\}/g, (_, n) => p[n] ?? '');
  const h = (iso) => (iso ? new Date(iso).toLocaleString(L() === 'en' ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
  const opts = (o) => Object.entries(o).map(([k, l]) => `<option value="${e(k)}">${e(l)}</option>`).join('');
  const champ = (id, label, input) => `<div class="champ"><label class="lbl" for="${id}">${e(label)}</label>${input}</div>`;
  const val = (id) => { const x = document.getElementById(id); return x ? (x.value || '').trim() || undefined : undefined; };
  const essayer = async (fn) => { try { const r = await fn(); toast(T('ok')); return r; } catch (err) { toast(err.message, true); return false; } };
  const ctx = () => etat.ctx;
  // Étape d'un autre module (statut d'une coordination, d'une intervention…) : libellé lisible même sans traduction dédiée
  const etapeLib = (k) => { const v = T(`etapes.${k}`); return v.startsWith('etapes.') ? (k.charAt(0).toUpperCase() + k.slice(1)).replace(/_/g, ' ') : v; };
  const etabNom = () => (typeof etabCtx === 'function' ? etabCtx()?.nom : '') || '';

  function frise(t) {
    return `<ol class="traj-frise">${t.etapes_prevues.map((x) => {
      const i = t.etapes_prevues.indexOf(x); const j = t.etapes_prevues.indexOf(t.etape);
      const cl = i < j || (i === j && t.statut === 'terminee') ? 'fait' : i === j ? 'courant' : '';
      return `<li class="${cl}">${e(T(`etapes.${x}`))}</li>`; }).join('')}</ol>`;
  }
  function carte(t) {
    const p = t.prochaine; const peut = p && t.mes_roles.includes(p.responsable);
    const motifs = (l) => `<select data-motif="${t.id}">${l.map((m) => `<option value="${m}">${e(T(`motifs.${m}`))}</option>`).join('')}</select>`;
    let actions = '';
    if (t.statut === 'en_cours') {
      if (peut) {
        const apres = t.etapes_prevues[t.etapes_prevues.indexOf(p.etape) + 1];
        // Audit vidéo du 5 déc. 2026 : la place peut être confirmée en sautant l'attente facultative ; la ressource doit alors être choisie aussi
        const vers = p.etape === 'place_confirmee' || (p.facultative && apres === 'place_confirmee');
        const extra = vers && t.circuit === 'mah' ? `<select data-dest="${t.id}"></select>` : p.etape === 'preparation' ? `<select data-lit="${t.id}"></select>` : '';
        actions += `<div class="ligne">${extra}<button type="button" class="btn pri" data-faire="${t.id}" data-etape="${p.etape}" data-v="${t.version}">${e(T('faire'))} : ${e(T(`etapes.${p.etape}`))}</button>`;
        if (p.facultative && apres) actions += `<button type="button" class="btn" data-faire="${t.id}" data-etape="${apres}" data-v="${t.version}">${e(T(`etapes.${apres}`))}</button>`;
        actions += '</div>';
      }
      actions += `<div class="ligne">${motifs(['aucune_place', 'non_admissible', 'capacite_insuffisante', 'besoin_non_couvert', 'dossier_incomplet', 'choix_usager', 'etat_change', 'deces', 'doublon', 'consentement_retire', 'evaluation_en_attente', 'transport_indisponible', 'chambre_non_prete', 'documents_manquants', 'famille_indisponible', 'autre'])}
        <button type="button" class="btn" data-act="retard" data-id="${t.id}" data-v="${t.version}">${e(T('retard'))}</button>
        ${t.mes_roles.includes('mah') || (t.mes_roles.includes('destination') && t.circuit === 'direct') ? `<button type="button" class="btn" data-act="refuser" data-id="${t.id}" data-v="${t.version}">${e(T('refuser'))}</button>` : ''}
        ${t.mes_roles.includes('destination') && t.circuit === 'mah' && ['place_confirmee', 'preparation'].includes(t.etape) ? `<button type="button" class="btn" data-act="decliner_place" data-id="${t.id}" data-v="${t.version}">${e(T('decliner'))}</button>` : ''}
        ${t.mes_roles.includes('origine') || t.mes_roles.includes('mah') ? `<button type="button" class="btn" data-act="annuler" data-id="${t.id}" data-v="${t.version}">${e(T('annuler'))}</button>` : ''}</div>`;
    }
    const nom = t.identite ? ` · ${e(t.identite.prenom)} ${e(t.identite.nom)}` : '';
    return `<section class="panneau-c traj"><h3>${e(t.numero)} · ${e(T(`types.${t.type}`))} <span class="note">${e(T(`circuit.${t.circuit}`))} · ${e(T(`statuts.${t.statut}`))}${t.motif ? ` · ${e(T(`motifs.${t.motif}`))}` : ''}</span></h3>
      <p class="note">${e(t.reference)}${nom} · ${e(T(`genres.${t.origine_genre}`))} ${e(t.origine || '')} → ${e(T(`genres.${t.destination_genre}`))} ${e(t.destination || '')}${t.mah ? ` · ${e(t.mah)}` : ''}</p>
      ${frise(t)}
      ${p ? `<p>${e(T('prochaine'))} : <b>${e(T(`etapes.${p.etape}`))}</b> — ${e(T('resp'))} : ${e(T(`acteurs.${p.responsable}`))}</p>` : ''}
      ${t.alerte ? `<p class="alerte-911">${e(T('alerte'))} : ${e(t.alerte.motif ? T(`motifs.${t.alerte.motif}`) : `${T(`etapes.${t.alerte.etape}`)} > ${t.alerte.limite_h} h`)}</p>` : ''}
      ${actions}
      <details><summary>${e(T('historique'))}</summary><ul class="liste-simple">${(t.historique || []).map((x) => `<li>${h(x.survenu_le)} · ${e(T(`etapes.${x.etape}`))}${x.evenement !== 'etape' ? ` (${e(x.evenement)})` : ''} · ${e(T(`acteurs.${x.acteur}`))} ${e(x.etablissement || x.organisation || '')}${x.motif ? ` · ${e(T(`motifs.${x.motif}`))}` : ''}</li>`).join('')}</ul></details></section>`;
  }
  async function brancher(v, rafraichir) {
    v.querySelectorAll('[data-dest]').forEach(async (s) => {
      try { const r = await api('GET', `/trajectoires/${s.dataset.dest}/ressources`); s.innerHTML = r.ressources.map((x) => `<option value="${x.id}">${e(x.nom)} · ${e(T('places', { n: x.places_libres }))}</option>`).join(''); } catch { /* MAH seulement */ }
    });
    v.querySelectorAll('[data-lit]').forEach(async (s) => {
      try { const r = await api('GET', `/chsld/places?etablissement_id=${ctx()}`); const libres = (Array.isArray(r) ? r : (r.lits || r.places || [])).filter((x) => x.etat === 'libre');
        s.innerHTML = libres.map((x) => `<option value="${x.id}">${e(x.code)}</option>`).join(''); } catch { /* liste indisponible */ }
    });
    v.querySelectorAll('[data-faire]').forEach((b) => { b.onclick = async () => {
      const id = b.dataset.faire; const corps = { action: 'etape', etape: b.dataset.etape, version: Number(b.dataset.v) };
      const d = v.querySelector(`[data-dest="${id}"]`); if (d && b.dataset.etape === 'place_confirmee') corps.destination_id = Number(d.value);
      const l = v.querySelector(`[data-lit="${id}"]`); if (l) corps.lit_id = Number(l.value);
      if (await essayer(() => api('POST', `/trajectoires/${id}/action`, corps))) rafraichir(); }; });
    v.querySelectorAll('[data-act]').forEach((b) => { b.onclick = async () => {
      const m = v.querySelector(`[data-motif="${b.dataset.id}"]`)?.value;
      if (await essayer(() => api('POST', `/trajectoires/${b.dataset.id}/action`, { action: b.dataset.act, motif: m, version: Number(b.dataset.v) }))) rafraichir(); }; });
  }

  async function vueTrajectoires() {
    const v = document.getElementById('v-c-trajectoires'); if (!v) return;
    let d; let vu; try { [d, vu] = await Promise.all([api('GET', `/trajectoires?etablissement_id=${ctx()}`), api('GET', `/trajectoires/vue?etablissement_id=${ctx()}`)]); } catch (err) { v.innerHTML = `<p class="note">${e(err.message)}</p>`; return; }
    v.innerHTML = `<div class="entete"><div><h2>${e(T('titre', { etab: etabNom() }))}</h2><p>${e(T('intro'))}</p></div><div class="actions"><button type="button" class="btn pri" id="traj-nouvelle">${e(T('nouvelle'))}</button></div></div>
      <section class="panneau-c"><h3>${e(T('vue'))}</h3><div class="mvt-kpis">${vu.types.map((x) => `<div class="mvt-kpi"><b class="num">${vu.par_type[x]}</b><span>${e(T(`types.${x}`))}</span></div>`).join('')}</div>
        <table class="tableau"><tbody>${vu.parcours.slice(0, 40).map((x) => `<tr><td>${e(T(`types.${x.type}`))}</td><td>${e(x.numero)}</td><td>${e(etapeLib(x.etape))}</td><td>${e(x.partenaire || '')}</td><td class="note">${e(T(`modules.${x.module}`))}</td></tr>`).join('')}</tbody></table></section>
      ${d.trajectoires.length ? d.trajectoires.map(carte).join('') : `<p class="note">${e(T('aucun'))}</p>`}`;
    await brancher(v, vueTrajectoires);
    document.getElementById('traj-nouvelle').onclick = () => nouvelle();
  }
  async function nouvelle() {
    let o; try { o = await api('GET', `/trajectoires/options?etablissement_id=${ctx()}`); } catch (err) { toast(err.message, true); return; }
    const hopital = o.genre_origine === 'hopital';
    let source = '';
    try {
      if (hopital) { const l = await api('GET', `/lits?etablissement_id=${ctx()}`); source = (Array.isArray(l) ? l : (l.lits || [])).filter((x) => x.etat === 'occupe' && x.patient_ref).map((x) => `<option value="${x.id}">${e(x.code)} · ${e(x.patient_ref)}</option>`).join(''); }
      else { const r = await api('GET', `/continuite/residents?etablissement_id=${ctx()}`); source = r.residents.filter((x) => x.statut === 'present').map((x) => `<option value="${x.id}">${e(x.reference)} · ${e(x.nom || '')}</option>`).join(''); }
    } catch { /* liste vide */ }
    const genres = Object.fromEntries(['chsld_public', 'chsld_conventionne', 'ri', 'rtf', 'maison_aines', 'rpa', 'chsld_prive'].map((g) => [g, T(`genres.${g}`)]));
    modale(T('nouvelle'), `<div class="form-modale">${champ('tf-type', T('f_type'), `<select id="tf-type">${opts(Object.fromEntries(o.types.map((x) => [x, T(`types.${x}`)])))}</select>`)}
      ${hopital ? champ('tf-lit', T('f_lit'), `<select id="tf-lit">${source}</select>`) : champ('tf-res', T('f_resident'), `<select id="tf-res">${source}</select>`)}
      ${champ('tf-genre', T('f_genre'), `<select id="tf-genre">${opts(genres)}</select>`)}
      ${champ('tf-mah', T('f_mah'), `<select id="tf-mah">${o.mecanismes.map((m) => `<option value="${m.id}">${e(m.nom)}</option>`).join('')}</select>`)}
      ${champ('tf-dest', T('f_dest'), `<select id="tf-dest"><option value="">—</option>${o.destinations_directes.map((x) => `<option value="${x.id}">${e(x.nom)} · ${e(T(`genres.${x.genre}`))} · ${e(T('places', { n: x.places_libres }))}</option>`).join('')}</select>`)}
      ${champ('tf-consent', T('f_consent'), `<select id="tf-consent">${opts({ usager: T('usager'), representant: T('representant') })}</select>`)}
      ${champ('tf-fin', T('f_fin'), '<input id="tf-fin" type="date">')}
      ${hopital ? `<p class="note">${e(T('identite_note'))}</p>${champ('tf-prenom', T('f_prenom'), '<input id="tf-prenom" maxlength="60">')}${champ('tf-nom', T('f_nom'), '<input id="tf-nom" maxlength="60">')}${champ('tf-dn', T('f_dn'), '<input id="tf-dn" type="date">')}` : ''}</div>`,
    [{ label: T('fermer') }, { label: T('creer'), pri: true, run: async () => {
      const g = val('tf-genre'); const direct = ['rpa', 'chsld_prive'].includes(g);
      const corps = { etablissement_id: ctx(), type: val('tf-type'), consentement: { par: val('tf-consent') }, destination_genre: g, fin_prevue_le: val('tf-fin'),
        ...(direct ? { destination_id: Number(val('tf-dest')) || undefined } : { mah_organisation_id: Number(val('tf-mah')) || undefined }),
        ...(hopital ? { lit_id: Number(val('tf-lit')), identite: val('tf-prenom') ? { prenom: val('tf-prenom'), nom: val('tf-nom'), date_naissance: val('tf-dn') } : undefined } : { resident_id: Number(val('tf-res')) }) };
      const r = await essayer(() => api('POST', '/trajectoires', corps));
      if (r) vueTrajectoires(); return !!r; } }]);
  }
  window.ArrimoTrajectoires = { vues: { 'c-trajectoires': vueTrajectoires }, carte, brancher, T };
})();
