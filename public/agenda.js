/* Agenda des visites des proches (refonte CHSLD / LTC, 2 déc. 2026) : vues jour, semaine, mois ; demandes en attente, prévues, en cours,
   historique. Accepter, refuser, proposer un autre horaire, arrivée et départ réels (durée), visite spontanée. Même table que le portail
   des proches : le proche est prévenu par son portail. Faciliter les visites, jamais les restreindre. */
(() => {
  const TXT = {
    fr: { titre: 'Agenda des visites · {etab}', intro: 'Demandes du portail des proches et visites spontanées. La planification facilite les visites ; elle ne restreint jamais le droit de recevoir des visiteurs.',
      jour: 'Jour', semaine: 'Semaine', mois: 'Mois', precedent: '‹', suivant: '›', aujourdhui: 'Aujourd’hui', attente: 'Demandes en attente', prevues: 'Visites prévues', en_cours: 'Visites en cours', historique: 'Historique',
      aucune: 'Aucune visite.', spontanee: 'Enregistrer une visite spontanée', resident: 'Résident', visiteur: 'Nom du visiteur', nb: 'Visiteurs', enregistrer: 'Enregistrer l’arrivée',
      accepter: 'Confirmer', refuser: 'Refuser', proposer: 'Proposer un autre horaire', arrivee: 'Arrivée', depart: 'Départ', annuler: 'Annuler', autre_horaire: 'Autre horaire', envoyer: 'Envoyer',
      prevue: 'Prévue {h}', alt: 'Autre horaire proposé : {h}', arrive: 'Arrivé à {h}', parti: 'Parti à {h}', duree: 'Durée {d}', conflit: 'Résident actuellement {s} : visite à reprogrammer ?',
      st: { demandee: 'Demande reçue', acceptee: 'Confirmée', alternative_proposee: 'Autre horaire proposé', refusee: 'Refusée', annulee: 'Annulée', en_cours: 'En cours', terminee: 'Terminée' },
      rs: { hospitalise: 'hospitalisé', absent: 'absent', transfert_en_cours: 'en transfert', retour_a_reintegrer: 'de retour, à réintégrer', preadmission: 'en préadmission', sorti: 'sorti', transfere: 'transféré' },
      personnes: '{n} pers.', spontanee_badge: 'spontanée', ok: 'Fait.' },
    en: { titre: 'Visit Calendar · {etab}', intro: 'Requests from the family portal and walk-in visits. Scheduling makes visits easier; it never restricts residents’ right to receive visitors.',
      jour: 'Day', semaine: 'Week', mois: 'Month', precedent: '‹', suivant: '›', aujourdhui: 'Today', attente: 'Pending requests', prevues: 'Scheduled visits', en_cours: 'Visits in progress', historique: 'History',
      aucune: 'No visits.', spontanee: 'Record a walk-in visit', resident: 'Resident', visiteur: 'Visitor name', nb: 'Visitors', enregistrer: 'Record arrival',
      accepter: 'Confirm', refuser: 'Decline', proposer: 'Suggest another time', arrivee: 'Arrival', depart: 'Departure', annuler: 'Cancel', autre_horaire: 'Other time', envoyer: 'Send',
      prevue: 'Scheduled {h}', alt: 'Other time suggested: {h}', arrive: 'Arrived {h}', parti: 'Left {h}', duree: 'Duration {d}', conflit: 'Resident currently {s}: reschedule the visit?',
      st: { demandee: 'Request received', acceptee: 'Confirmed', alternative_proposee: 'Other time suggested', refusee: 'Declined', annulee: 'Cancelled', en_cours: 'In progress', terminee: 'Completed' },
      rs: { hospitalise: 'in hospital', absent: 'away', transfert_en_cours: 'being transferred', retour_a_reintegrer: 'back, to reinstate', preadmission: 'in pre-admission', sorti: 'discharged', transfere: 'transferred' },
      personnes: '{n} ppl', spontanee_badge: 'walk-in', ok: 'Done.' },
  };
  const e = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const L = () => ((document.documentElement.lang || '').startsWith('en') ? 'en' : 'fr');
  const T = (k, p = {}) => String(k.split('.').reduce((o, c) => o?.[c], TXT[L()]) ?? k).replace(/\{(\w+)\}/g, (_, n) => p[n] ?? '');
  const fz = () => (typeof fuseau === 'function' ? fuseau() : undefined);
  const loc = () => (L() === 'en' ? 'en-CA' : 'fr-CA');
  const h = (iso) => (iso ? new Date(iso).toLocaleString(loc(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: fz() }) : '—');
  const hc = (iso) => (iso ? new Date(iso).toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit', timeZone: fz() }) : '—');
  const jourDe = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: fz() });
  const duree = (m) => (m == null ? '—' : m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`);
  const etat = { vue: 'semaine', ancre: null };

  function periode() {
    const a = etat.ancre ? new Date(etat.ancre) : new Date(); a.setHours(0, 0, 0, 0);
    if (etat.vue === 'jour') return [a, new Date(a.getTime() + 86400000)];
    if (etat.vue === 'semaine') { const d = new Date(a); d.setDate(a.getDate() - ((a.getDay() + 6) % 7)); return [d, new Date(d.getTime() + 7 * 86400000)]; }
    const d = new Date(a.getFullYear(), a.getMonth(), 1); return [d, new Date(a.getFullYear(), a.getMonth() + 1, 1)];
  }
  async function afficher(v, o) {
    if (!v) return;
    const [debut, fin] = periode();
    let d; try { d = await o.api('GET', `/chsld/agenda?etablissement_id=${o.etablissement_id}&debut=${debut.toISOString()}&fin=${fin.toISOString()}`); } catch (err) { v.innerHTML = `<p class="note">${e(err.message)}</p>`; return; }
    const residents = await o.api('GET', `/chsld/residents?etablissement_id=${o.etablissement_id}&statut=present`).catch(() => []);
    const att = d.visites.filter((x) => ['demandee', 'alternative_proposee'].includes(x.statut));
    const enc = d.visites.filter((x) => x.statut === 'en_cours');
    const prev = d.visites.filter((x) => x.statut === 'acceptee');
    const hist = d.visites.filter((x) => ['terminee', 'refusee', 'annulee'].includes(x.statut));
    // Grille de la période : un jour par colonne (jour, semaine) ou par case (mois)
    const jours = []; for (let t = debut.getTime(); t < fin.getTime(); t += 86400000) jours.push(new Date(t));
    const parJour = (j) => d.visites.filter((x) => ['acceptee', 'en_cours', 'terminee', 'alternative_proposee', 'demandee'].includes(x.statut) && jourDe(x.arrivee_le || x.prevue_le) === j.toLocaleDateString('en-CA'));
    const etab = (typeof etabCtx === 'function' ? etabCtx()?.nom : '') || '';
    const titrePeriode = etat.vue === 'mois' ? debut.toLocaleDateString(loc(), { month: 'long', year: 'numeric' }) : `${debut.toLocaleDateString(loc(), { day: 'numeric', month: 'short' })} – ${new Date(fin.getTime() - 1).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' })}`;
    v.innerHTML = `<div class="entete"><div><h2>${e(T('titre', { etab }))}</h2><p>${e(T('intro'))}</p></div></div>
      <div class="ligne ag-barre"><div class="chips">${['jour', 'semaine', 'mois'].map((k) => `<button type="button" class="chip" data-ag-vue="${k}" aria-pressed="${etat.vue === k}">${e(T(k))}</button>`).join('')}</div>
        <div class="chips"><button type="button" class="chip" data-ag-nav="-1" aria-label="${e(T('precedent'))}">${e(T('precedent'))}</button><button type="button" class="chip" data-ag-nav="0">${e(T('aujourdhui'))}</button><button type="button" class="chip" data-ag-nav="1" aria-label="${e(T('suivant'))}">${e(T('suivant'))}</button></div>
        <b>${e(titrePeriode)}</b></div>
      <div class="ag-grille ag-${etat.vue}">${jours.map((j) => { const l = parJour(j); return `<div class="ag-jour"><div class="ag-date">${e(j.toLocaleDateString(loc(), { weekday: 'short', day: 'numeric' }))}</div>${l.slice(0, 6).map((x) => `<div class="ag-ev st-${e(x.statut)}"><span class="num">${e(hc(x.arrivee_le || x.prevue_le))}</span> <span class="donnee">${e(x.resident_prenom)} ${e(x.resident_nom)}</span></div>`).join('')}${l.length > 6 ? `<div class="note">+${l.length - 6}</div>` : ''}</div>`; }).join('')}</div>
      <div class="deux"><section class="panneau-c"><h3>${e(T('attente'))} <span class="num">${att.length}</span></h3>${liste(att)}</section>
        <section class="panneau-c"><h3>${e(T('en_cours'))} <span class="num">${enc.length}</span></h3>${liste(enc)}
          <details class="ag-spontanee"><summary>${e(T('spontanee'))}</summary><label class="lbl" for="ag-res">${e(T('resident'))}</label><select id="ag-res">${residents.map((r) => `<option value="${r.id}">${e(r.prenom)} ${e(r.nom)} · ${e(r.reference)}</option>`).join('')}</select>
            <label class="lbl" for="ag-vis">${e(T('visiteur'))}</label><input id="ag-vis" maxlength="80" autocomplete="off"><label class="lbl" for="ag-nb">${e(T('nb'))}</label><input id="ag-nb" type="number" min="1" max="10" value="1">
            <p><button type="button" class="btn pri" id="ag-spont">${e(T('enregistrer'))}</button></p></details></section></div>
      <div class="deux"><section class="panneau-c"><h3>${e(T('prevues'))} <span class="num">${prev.length}</span></h3>${liste(prev)}</section>
        <section class="panneau-c"><h3>${e(T('historique'))} <span class="num">${hist.length}</span></h3>${liste(hist.slice(-20).reverse())}</section></div>`;
    v.querySelectorAll('[data-ag-vue]').forEach((b) => { b.onclick = () => { etat.vue = b.dataset.agVue; afficher(v, o); }; });
    v.querySelectorAll('[data-ag-nav]').forEach((b) => { b.onclick = () => { const n = Number(b.dataset.agNav); if (!n) etat.ancre = null; else { const [db] = periode(); const x = new Date(db); if (etat.vue === 'jour') x.setDate(x.getDate() + n); else if (etat.vue === 'semaine') x.setDate(x.getDate() + 7 * n); else x.setMonth(x.getMonth() + n); etat.ancre = x.toISOString(); } afficher(v, o); }; });
    const agir = async (id, corps) => { try { await o.api('POST', `/chsld/agenda/${id}/action`, corps); o.toast?.(T('ok')); } catch (err) { o.toast?.(err.message, true); } afficher(v, o); };
    v.querySelectorAll('[data-ag-act]').forEach((b) => { b.onclick = () => {
      if (b.dataset.agAct !== 'proposer') return agir(b.dataset.id, { action: b.dataset.agAct });
      o.modale(T('proposer'), `<label class="lbl" for="ag-alt">${e(T('autre_horaire'))}</label><input id="ag-alt" type="datetime-local">`,
        [{ label: T('annuler') }, { label: T('envoyer'), pri: true, run: async () => { const x = document.getElementById('ag-alt').value; if (!x) return false; await agir(b.dataset.id, { action: 'proposer', alternative_le: new Date(x).toISOString() }); return true; } }]);
    }; });
    const sp = v.querySelector('#ag-spont'); if (sp) sp.onclick = async () => {
      try { await o.api('POST', '/chsld/agenda/spontanee', { etablissement_id: o.etablissement_id, resident_id: Number(v.querySelector('#ag-res').value), visiteur_nom: v.querySelector('#ag-vis').value, participants: Number(v.querySelector('#ag-nb').value) || 1 }); o.toast?.(T('ok')); } catch (err) { o.toast?.(err.message, true); }
      afficher(v, o); };
  }
  function liste(l) {
    if (!l.length) return `<p class="note">${e(T('aucune'))}</p>`;
    const actions = { demandee: ['accepter', 'proposer', 'refuser'], alternative_proposee: ['accepter', 'refuser'], acceptee: ['arrivee', 'proposer', 'annuler'], en_cours: ['depart'] };
    return `<div class="liste">${l.map((x) => `<div class="item ag-visite" data-visite="${x.id}"><div>
        <div><b class="donnee">${e(x.resident_prenom)} ${e(x.resident_nom)}</b> <span class="note num">${e(x.resident_ref)}${x.lit ? ` · ${e(x.lit)}` : ''}</span> <span class="pastille">${e(T(`st.${x.statut}`))}</span>${x.spontanee ? ` <span class="badge">${e(T('spontanee_badge'))}</span>` : ''}</div>
        <div><span class="donnee">${e(x.visiteur || '—')}</span>${x.relation ? ` <span class="note">(${e(x.relation)})</span>` : ''} · ${e(T('personnes', { n: x.participants || 1 }))}${x.note ? ` · <span class="note donnee">${e(x.note)}</span>` : ''}</div>
        <div class="note">${e(T('prevue', { h: h(x.souhaitee_le) }))}${x.alternative_le && x.statut === 'alternative_proposee' ? ` · ${e(T('alt', { h: h(x.alternative_le) }))}` : ''}${x.arrivee_le ? ` · ${e(T('arrive', { h: hc(x.arrivee_le) }))}` : ''}${x.depart_le ? ` · ${e(T('parti', { h: hc(x.depart_le) }))}` : ''}${x.duree_min != null ? ` · ${e(T('duree', { d: duree(x.duree_min) }))}` : ''}</div>
        ${x.conflit ? `<div class="note alerte-txt">${e(T('conflit', { s: T(`rs.${x.conflit}`) }))}</div>` : ''}</div>
      <div class="actions">${(actions[x.statut] || []).map((a) => `<button type="button" class="btn${['accepter', 'arrivee', 'depart'].includes(a) ? ' pri' : ''}" data-ag-act="${a}" data-id="${x.id}">${e(T(a))}</button>`).join('')}</div></div>`).join('')}</div>`;
  }
  window.ArrimoAgenda = { afficher };
})();
/* Module Proches (refonte CHSLD, 2 déc. 2026, §11) : tous les proches des résidents, rôles distincts, autorisations, compte au portail,
   visites prévues ; invitation et révocation par les routes existantes du portail. Le lien familial n'ouvre aucun renseignement médical. */
(() => {
  const TXT = {
    fr: { titre: 'Proches · {etab}', intro: 'Contacts des résidents, rôles et autorisations. Le lien familial ne donne aucun accès aux renseignements médicaux.', rechercher: 'Rechercher un proche ou un résident',
      tous: 'Tous', urgence: 'Contacts d’urgence', aidant: 'Proches aidants', legal: 'Représentants légaux', portail_actif: 'Portail actif', aucun: 'Aucun proche.',
      r_urgence: 'Contact d’urgence', r_aidant: 'Proche aidant', r_legal: 'Représentant légal', r_principal: 'À contacter en priorité', verifie: 'vérifié', a_verifier: 'à vérifier',
      portail: { aucun: 'Pas de compte au portail', invite: 'Invitation envoyée', actif: 'Compte actif' }, autorisations: 'Autorisations : {a}', aucune_aut: 'aucune autorisation',
      cat: { administratif: 'administratif', hebergement: 'hébergement', rendez_vous: 'visites', mouvements: 'hospitalisation et retour' },
      visites: 'Visites prévues : {n}', prochaine: 'Prochaine : {h}', inviter: 'Inviter au portail', revoquer: 'Révoquer l’accès', fiche: 'Fiche du résident', ok: 'Fait.', confirmer_rev: 'Révoquer l’accès de {n} au portail ?' },
    en: { titre: 'Family & Caregivers · {etab}', intro: 'Residents’ contacts, roles and permissions. A family tie gives no access to medical information.', rechercher: 'Search a family member or resident',
      tous: 'All', urgence: 'Emergency contacts', aidant: 'Caregivers', legal: 'Legal representatives', portail_actif: 'Portal active', aucun: 'No family member.',
      r_urgence: 'Emergency contact', r_aidant: 'Caregiver', r_legal: 'Legal representative', r_principal: 'Contact first', verifie: 'verified', a_verifier: 'to verify',
      portail: { aucun: 'No portal account', invite: 'Invitation sent', actif: 'Active account' }, autorisations: 'Permissions: {a}', aucune_aut: 'no permission',
      cat: { administratif: 'administrative', hebergement: 'residence', rendez_vous: 'visits', mouvements: 'hospital stay and return' },
      visites: 'Scheduled visits: {n}', prochaine: 'Next: {h}', inviter: 'Invite to the portal', revoquer: 'Revoke access', fiche: 'Resident file', ok: 'Done.', confirmer_rev: 'Revoke {n}’s portal access?' },
  };
  const e = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const L = () => ((document.documentElement.lang || '').startsWith('en') ? 'en' : 'fr');
  const T = (k, p = {}) => String(k.split('.').reduce((o, c) => o?.[c], TXT[L()]) ?? k).replace(/\{(\w+)\}/g, (_, n) => p[n] ?? '');
  const h = (iso) => (iso ? new Date(iso).toLocaleString(L() === 'en' ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: typeof fuseau === 'function' ? fuseau() : undefined }) : '—');
  const etat = { filtre: 'tous', q: '' };
  async function afficher(v, o) {
    if (!v) return;
    let l; try { l = await o.api('GET', `/chsld/proches?etablissement_id=${o.etablissement_id}`); } catch (err) { v.innerHTML = `<p class="note">${e(err.message)}</p>`; return; }
    const f = { tous: () => true, urgence: (x) => x.contact_urgence, aidant: (x) => x.proche_aidant, legal: (x) => x.representant_legal, portail_actif: (x) => x.portail === 'actif' };
    const vus = l.filter(f[etat.filtre]).filter((x) => !etat.q || `${x.prenom} ${x.nom} ${x.resident_prenom} ${x.resident_nom} ${x.resident_ref}`.toLocaleLowerCase().includes(etat.q.toLocaleLowerCase()));
    const etab = (typeof etabCtx === 'function' ? etabCtx()?.nom : '') || '';
    v.innerHTML = `<div class="entete"><div><h2>${e(T('titre', { etab }))}</h2><p>${e(T('intro'))}</p></div></div>
      <div class="ligne mvt-filtres"><label class="sr-only" for="pr-q">${e(T('rechercher'))}</label><input id="pr-q" type="search" autocomplete="off" placeholder="${e(T('rechercher'))}" value="${e(etat.q)}">
        <div class="chips">${Object.keys(f).map((k) => `<button type="button" class="chip" data-pr-f="${k}" aria-pressed="${etat.filtre === k}">${e(T(k))} <b class="num">${l.filter(f[k]).length}</b></button>`).join('')}</div></div>
      <div class="mvt-liste">${vus.length ? vus.map((x) => `<article class="item"><div>
          <div><b class="donnee">${e(x.prenom)} ${e(x.nom)}</b> <span class="note">(${e(x.relation)})</span> → <span class="donnee">${e(x.resident_prenom)} ${e(x.resident_nom)}</span> <span class="note num">${e(x.resident_ref)}</span></div>
          <div class="chips">${x.principal ? `<span class="badge fort">${e(T('r_principal'))}</span>` : ''}${x.contact_urgence ? `<span class="badge">${e(T('r_urgence'))}</span>` : ''}${x.proche_aidant ? `<span class="badge">${e(T('r_aidant'))}</span>` : ''}${x.representant_legal ? `<span class="badge">${e(T('r_legal'))} · ${e(T(x.representant_verifie_le ? 'verifie' : 'a_verifier'))}</span>` : ''}<span class="pastille">${e(T(`portail.${x.portail}`))}</span></div>
          <div class="note"><span class="donnee">${e(x.telephone || '')}</span>${x.telephone && x.courriel ? ' · ' : ''}<span class="donnee">${e(x.courriel || '')}</span></div>
          <div class="note">${e(T('autorisations', { a: (x.autorisations || []).map((c) => T(`cat.${c}`)).join(', ') || T('aucune_aut') }))}${x.visites_prevues ? ` · ${e(T('visites', { n: x.visites_prevues }))}` : ''}${x.prochaine_visite ? ` · ${e(T('prochaine', { h: h(x.prochaine_visite) }))}` : ''}</div></div>
        <div class="actions">${x.portail === 'aucun' && x.courriel && (x.autorisations || []).length ? `<button type="button" class="btn" data-pr-inviter="${x.id}">${e(T('inviter'))}</button>` : ''}${x.acces_id ? `<button type="button" class="btn" data-pr-revoquer="${x.acces_id}" data-nom="${e(`${x.prenom} ${x.nom}`)}">${e(T('revoquer'))}</button>` : ''}<button type="button" class="btn" data-pr-fiche="${x.resident_id}">${e(T('fiche'))}</button></div></article>`).join('') : `<p class="note">${e(T('aucun'))}</p>`}</div>`;
    v.querySelectorAll('[data-pr-f]').forEach((b) => { b.onclick = () => { etat.filtre = b.dataset.prF; afficher(v, o); }; });
    const q = v.querySelector('#pr-q'); q.oninput = () => { clearTimeout(q.t); q.t = setTimeout(() => { etat.q = q.value; afficher(v, o).then(() => { const n = v.querySelector('#pr-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }); }, 300); };
    const agir = async (fn) => { try { await fn(); o.toast?.(T('ok')); } catch (err) { o.toast?.(err.message, true); } afficher(v, o); };
    v.querySelectorAll('[data-pr-inviter]').forEach((b) => { b.onclick = () => agir(() => o.api('POST', `/chsld/contacts/${b.dataset.prInviter}/acces-portail`, {})); });
    v.querySelectorAll('[data-pr-revoquer]').forEach((b) => { b.onclick = () => o.modale(T('revoquer'), `<p>${e(T('confirmer_rev', { n: b.dataset.nom }))}</p>`,
      [{ label: L() === 'en' ? 'Cancel' : 'Annuler' }, { label: T('revoquer'), pri: true, run: async () => { await agir(() => o.api('POST', `/chsld/acces-portail/${b.dataset.prRevoquer}/revoquer`)); return true; } }]); });
    v.querySelectorAll('[data-pr-fiche]').forEach((b) => { b.onclick = () => { if (window.etat) window.etat.chResident = Number(b.dataset.prFiche); o.ouvrir?.('c-residents'); }; });
  }
  window.ArrimoProches = { afficher };
})();
