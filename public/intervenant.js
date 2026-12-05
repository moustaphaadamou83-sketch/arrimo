/* Intervenant d'un prestataire (CLSC, entreprise de soins à domicile), 21 nov. 2026 : ses visites seulement (référence du résident,
   résidence, type, plage) ; « Je suis arrivé » et « Je pars » au clic, ou par la position avec son accord explicite, pendant la plage,
   autour de la résidence (position jamais conservée). */
(() => {
  const TXT = {
    fr: { sous: 'Mes visites', sortir: 'Se déconnecter', o_jour: 'Mes visites', o_demandes: 'Demandes des établissements', o_messages: 'Messages', o_rapport: 'Rapport du mois', d_aucune: 'Aucune demande.', d_accepter: 'Accepter', d_refuser: 'Refuser', d_realiser: 'Réalisée', d_non: 'Non réalisée', d_motif: 'Motif', d_note: 'Référence du résident seulement ; aucune donnée clinique. Une confirmation numérique n’est pas une preuve clinique.', m_aucun: 'Aucun message.', m_lu: 'Marquer lu', m_repondre: 'Répondre', m_envoye: 'Message envoyé.', aucune: 'Aucune visite prévue.', arrive: 'Je suis arrivé', part: 'Je pars',
      o_mah: 'Trajectoires (MAH)',
      mah: { titre: 'Mécanisme d’accès à l’hébergement', note: 'Vous seul évaluez, autorisez l’orientation et attribuez une place publique ou conventionnée. Référence de l’usager seulement ; aucune donnée clinique.',
        prochaine: 'Prochaine étape', consigner: 'Consigner', ressource: 'Ressource attribuée', libres: 'place(s) libre(s)', refuser: 'Refuser', annuler: 'Annuler', retard: 'Signaler un retard',
        types: { admission_permanente: 'Admission permanente', hebergement_temporaire: 'Hébergement temporaire', changement_milieu: 'Changement de milieu' },
        statuts: { en_cours: 'En cours', terminee: 'Terminée', refusee: 'Refusée', annulee: 'Annulée' },
        etapes: { demande: 'Demande', evaluation_requise: 'Évaluation requise', evaluation_realisee: 'Évaluation réalisée', orientation_autorisee: 'Orientation autorisée', attente_place: 'Attente de place', place_confirmee: 'Place confirmée', preparation: 'Préparation', transport: 'Transport', reception: 'Réception', admission_terminee: 'Admission terminée' },
        acteurs: { mah: 'MAH', origine: 'établissement d’origine', destination: 'ressource d’accueil' },
        genres: { chsld_public: 'CHSLD public', chsld_conventionne: 'CHSLD conventionné', ri: 'RI', rtf: 'RTF', maison_aines: 'Maison des aînés', domicile: 'Domicile' },
        motifs: { non_admissible: 'Non admissible', aucune_place: 'Aucune place', capacite_insuffisante: 'Capacité insuffisante', besoin_non_couvert: 'Besoin non couvert', dossier_incomplet: 'Dossier incomplet', choix_usager: 'Choix de l’usager', consentement_retire: 'Consentement retiré', evaluation_en_attente: 'Évaluation en attente', autre: 'Autre' } },
      position: 'Utiliser ma position pendant la plage de visite (jamais conservée)', fait: 'Enregistré.', prevues: '{prevues} prévues · {faites} faites · {manquees} manquées',
      s: { prevue: 'Prévue', en_cours: 'En cours', terminee: 'Faite', manquee: 'Manquée', annulee: 'Annulée' },
      t: { aide_hygiene: 'Aide à l’hygiène', soins_infirmiers: 'Soins infirmiers', medication: 'Médication', readaptation: 'Réadaptation', autre: 'Autre' } },
    en: { sous: 'My visits', sortir: 'Sign out', o_jour: 'My visits', o_demandes: 'Requests from facilities', o_messages: 'Messages', o_rapport: 'Month report', d_aucune: 'No request.', d_accepter: 'Accept', d_refuser: 'Decline', d_realiser: 'Done', d_non: 'Not done', d_motif: 'Reason', d_note: 'Resident reference only; no clinical data. A digital confirmation is not clinical proof.', m_aucun: 'No message.', m_lu: 'Mark read', m_repondre: 'Reply', m_envoye: 'Message sent.', aucune: 'No visit planned.', arrive: 'I have arrived', part: 'I am leaving',
      o_mah: 'Pathways (MAH)',
      mah: { titre: 'Long-term care access mechanism', note: 'Only you assess, authorize referral and assign a public or contracted place. User reference only; no clinical data.',
        prochaine: 'Next step', consigner: 'Record', ressource: 'Assigned resource', libres: 'free place(s)', refuser: 'Refuse', annuler: 'Cancel', retard: 'Report a delay',
        types: { admission_permanente: 'Permanent admission', hebergement_temporaire: 'Temporary stay', changement_milieu: 'Change of setting' },
        statuts: { en_cours: 'Open', terminee: 'Completed', refusee: 'Refused', annulee: 'Cancelled' },
        etapes: { demande: 'Request', evaluation_requise: 'Assessment required', evaluation_realisee: 'Assessment done', orientation_autorisee: 'Referral authorized', attente_place: 'Waiting for a place', place_confirmee: 'Place confirmed', preparation: 'Preparation', transport: 'Transport', reception: 'Reception', admission_terminee: 'Admission completed' },
        acteurs: { mah: 'MAH', origine: 'facility of origin', destination: 'receiving facility' },
        genres: { chsld_public: 'Public LTC', chsld_conventionne: 'Contracted LTC', ri: 'RI', rtf: 'RTF', maison_aines: 'Seniors’ home', domicile: 'Home' },
        motifs: { non_admissible: 'Not eligible', aucune_place: 'No place', capacite_insuffisante: 'Insufficient capacity', besoin_non_couvert: 'Need not covered', dossier_incomplet: 'Incomplete file', choix_usager: 'User’s choice', consentement_retire: 'Consent withdrawn', evaluation_en_attente: 'Assessment pending', autre: 'Other' } },
      position: 'Use my position during the visit time slot (never kept)', fait: 'Recorded.', prevues: '{prevues} planned · {faites} done · {manquees} missed',
      s: { prevue: 'Planned', en_cours: 'In progress', terminee: 'Done', manquee: 'Missed', annulee: 'Cancelled' },
      t: { aide_hygiene: 'Hygiene assistance', soins_infirmiers: 'Nursing care', medication: 'Medication', readaptation: 'Rehabilitation', autre: 'Other' } },
  };
  const lire = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  let L = lire('arrimo-langue') === 'en' ? 'en' : 'fr'; const jeton = lire('arrimo-token'); let onglet = 'jour'; let message = ''; let mah = null;   // profil MAH (5 déc. 2026) : onglet Trajectoires
  const e = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const T = (k, v = {}) => e(String(TXT[L][k]).replace(/\{(\w+)\}/g, (m, x) => v[x] ?? m));
  const h = (d) => new Date(d).toLocaleString(L === 'en' ? 'en-CA' : 'fr-CA', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  async function api(methode, chemin, corps) {
    const r = await fetch(`/api${chemin}`, { method: methode, headers: { Authorization: `Bearer ${jeton}`, 'X-Langue': L, 'Content-Type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined });
    if (r.status === 401) { location.replace('/'); throw new Error('session'); }
    const d = await r.json().catch(() => null); if (!r.ok || d === null) throw new Error((d && d.erreur) || `Erreur ${r.status}`); return d;
  }
  const position = () => new Promise((ok) => { if (!navigator.geolocation) return ok(null); navigator.geolocation.getCurrentPosition((p) => ok(p), () => ok(null), { enableHighAccuracy: true, timeout: 10000 }); });
  async function rendre() {
    document.documentElement.lang = L === 'en' ? 'en-CA' : 'fr-CA';
    document.querySelectorAll('[data-iv-langue]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ivLangue === L)));
    document.getElementById('iv-sous').textContent = TXT[L].sous; document.getElementById('iv-sortir').textContent = TXT[L].sortir;
    if (mah === null) { try { await api('GET', '/trajectoires/mah'); mah = true; onglet = 'mah'; } catch { mah = false; } }
    document.getElementById('iv-onglets').innerHTML = [...(mah ? ['mah'] : []), 'jour', 'demandes', 'messages', 'rapport'].map((o) => `<button role="tab" type="button" data-iv-onglet="${o}" aria-selected="${o === onglet}">${T(`o_${o}`)}</button>`).join('');
    const m = document.getElementById('iv-contenu');
    try {
      if (onglet === 'demandes') {
        const d = await api('GET', '/partenaire/interventions');
        const MOT = ['capacite_insuffisante', 'hors_territoire', 'service_non_offert', 'resident_absent', 'intervenant_absent', 'reporte_partenaire', 'autre'];
        const act = (x) => ({ transmise: ['accepter', 'refuser'], recue: ['accepter', 'refuser'], demandee: ['accepter', 'refuser'], acceptee: ['realiser', 'non_realiser'], planifiee: ['realiser', 'non_realiser'], en_cours: ['realiser', 'non_realiser'] }[x.statut] || []);
        const lib = { accepter: 'd_accepter', refuser: 'd_refuser', realiser: 'd_realiser', non_realiser: 'd_non' };
        m.innerHTML = `${message ? `<p class="bandeau" role="status">${e(message)}</p>` : ''}<p class="note">${T('d_note')}</p>${d.interventions.length ? d.interventions.map((x) => `<article class="panneau-c"><h3>${e(x.numero)} · ${e(x.titre)}</h3>
          <p>${e(x.etablissement || '')} ${e(x.ville || '')} · ${e(x.resident_ref || '')}${x.prevue_le ? ` · ${e(h(x.prevue_le))}` : ''} · <strong>${e(x.statut)}</strong>${x.acte_reserve ? ' · acte réservé' : ''}</p>${x.consignes ? `<p>${e(x.consignes)}</p>` : ''}
          ${act(x).length ? `<select data-motif="${x.id}" aria-label="${T('d_motif')}"><option value="">${T('d_motif')}</option>${MOT.map((k) => `<option>${k}</option>`).join('')}</select> ${act(x).map((a) => `<button class="btn${a === 'accepter' || a === 'realiser' ? ' pri' : ''}" data-ia="${a}" data-id="${x.id}" data-v="${x.version}">${T(lib[a])}</button>`).join(' ')}` : ''}</article>`).join('') : `<p class="note">${T('d_aucune')}</p>`}`;
        return;
      }
      if (onglet === 'messages') {
        const d = await api('GET', '/reseau/messages').catch((err) => ({ messages: [], erreur: err.message }));
        m.innerHTML = `${message ? `<p class="bandeau" role="status">${e(message)}</p>` : ''}${d.erreur ? `<p class="note">${e(d.erreur)}</p>` : ''}${d.messages.length ? d.messages.map((x) => `<article class="panneau-c"><p><strong>${e(x.de_nom)}</strong> → ${e(x.a_nom)} · ${e(h(x.cree_le))}${x.objet_numero ? ` · ${e(x.objet_numero)}` : ''}</p>${x.sujet ? `<p><strong>${e(x.sujet)}</strong></p>` : ''}<p>${e(x.corps)}</p>
          ${x.recu && !x.lu_le ? `<button class="btn" data-lu="${x.id}">${T('m_lu')}</button>` : ''}${x.recu && x.de_etablissement_id ? `<textarea data-rep="${x.id}" maxlength="2000" rows="2" aria-label="${T('m_repondre')}"></textarea><button class="btn" data-envoi="${x.id}" data-a="${x.de_etablissement_id}">${T('m_repondre')}</button>` : ''}</article>`).join('') : `<p class="note">${T('m_aucun')}</p>`}`;
        return;
      }
      if (onglet === 'mah') {
        // Mécanisme d'accès à l'hébergement : évaluer, autoriser l'orientation, gérer l'attente, attribuer la place ; référence seulement
        const d = await api('GET', '/trajectoires/mah'); const M = TXT[L].mah;
        const nom = (k, x) => e(M[k]?.[x] || x);
        const carte = (t) => { const p = t.prochaine; const moi = p && p.responsable === 'mah';
          return `<article class="panneau-c"><h3>${e(t.numero)} · ${nom('types', t.type)} <span class="note">${nom('statuts', t.statut)}</span></h3>
          <p>${e(t.reference)} · ${e(t.origine || M.genres.domicile)} → ${nom('genres', t.destination_genre)}${t.destination ? ` · ${e(t.destination)}` : ''}</p>
          <p class="note">${t.etapes_prevues.map((x) => (x === t.etape ? `<strong>${nom('etapes', x)}</strong>` : nom('etapes', x))).join(' → ')}</p>
          ${p ? `<p>${e(M.prochaine)} : <strong>${nom('etapes', p.etape)}</strong> (${nom('acteurs', p.responsable)})</p>` : ''}
          ${moi ? `${p.etape === 'place_confirmee' || (p.facultative && t.etapes_prevues[t.etapes_prevues.indexOf(p.etape) + 1] === 'place_confirmee') ? `<select data-mdest="${t.id}" aria-label="${e(M.ressource)}"></select>` : ''}<button class="btn pri" data-mah="${t.id}" data-etape="${p.etape}" data-v="${t.version}">${e(M.consigner)} : ${nom('etapes', p.etape)}</button>
            ${p.facultative ? `<button class="btn" data-mah="${t.id}" data-etape="${t.etapes_prevues[t.etapes_prevues.indexOf(p.etape) + 1]}" data-v="${t.version}">${nom('etapes', t.etapes_prevues[t.etapes_prevues.indexOf(p.etape) + 1])}</button>` : ''}` : ''}
          ${t.statut === 'en_cours' ? `<div><select data-mmotif="${t.id}" aria-label="${T('d_motif')}">${Object.keys(M.motifs).map((k) => `<option value="${k}">${nom('motifs', k)}</option>`).join('')}</select>
            ${['preparation', 'transport', 'reception'].includes(t.etape) ? '' : `<button class="btn" data-mact="refuser" data-id="${t.id}" data-v="${t.version}">${e(M.refuser)}</button>`}
            ${['transport', 'reception'].includes(t.etape) ? '' : `<button class="btn" data-mact="annuler" data-id="${t.id}" data-v="${t.version}">${e(M.annuler)}</button>`}
            <button class="btn" data-mact="retard" data-id="${t.id}" data-v="${t.version}">${e(M.retard)}</button></div>` : ''}</article>`; };
        m.innerHTML = `${message ? `<p class="bandeau" role="status">${e(message)}</p>` : ''}<h2>${e(M.titre)}</h2><p class="note">${e(M.note)}</p>${d.trajectoires.length ? d.trajectoires.map(carte).join('') : `<p class="note">${T('d_aucune')}</p>`}`;
        for (const s of m.querySelectorAll('[data-mdest]')) { try { const r = await api('GET', `/trajectoires/${s.dataset.mdest}/ressources`); s.innerHTML = r.ressources.map((x) => `<option value="${x.id}">${e(x.nom)} · ${x.places_libres} ${e(M.libres)}</option>`).join(''); } catch { /* */ } }
        return;
      }
      if (onglet === 'rapport') { const r = await api('GET', '/visites/rapport'); m.innerHTML = `<h2>${T('o_rapport')}</h2><p>${T('prevues', r.total)}</p>`; return; }
      const v = await api('GET', '/visites?jours=2');
      m.innerHTML = `${message ? `<p class="bandeau" role="status">${e(message)}</p>` : ''}<label class="case"><input type="checkbox" id="iv-pos"${lire('arrimo-visites-position') === '1' ? ' checked' : ''}> ${T('position')}</label>
        ${v.length ? v.map((x) => `<article class="panneau-c"><h3>${e(h(x.debut_prevu))} · ${e(x.residence)}</h3><p>${e(x.resident_ref)} · ${e(TXT[L].t[x.type_visite])} · <strong>${e(TXT[L].s[x.statut])}</strong></p>
          ${['prevue', 'manquee'].includes(x.statut) ? `<button class="btn pri" data-iv="arrivee" data-id="${x.id}">${T('arrive')}</button>` : ''}${x.statut === 'en_cours' ? `<button class="btn pri" data-iv="depart" data-id="${x.id}">${T('part')}</button>` : ''}</article>`).join('') : `<p class="note">${T('aucune')}</p>`}`;
    } catch (err) { m.innerHTML = `<p class="note" role="alert">${e(err.message)}</p>`; }
  }
  document.addEventListener('change', (ev) => { if (ev.target.id === 'iv-pos') { try { localStorage.setItem('arrimo-visites-position', ev.target.checked ? '1' : '0'); } catch { /* */ } } });
  document.addEventListener('click', async (ev) => {
    const o = ev.target.closest('[data-iv-onglet]'); if (o) { onglet = o.dataset.ivOnglet; rendre(); return; }
    const l = ev.target.closest('[data-iv-langue]'); if (l) { L = l.dataset.ivLangue; try { localStorage.setItem('arrimo-langue', L); } catch { /* */ } rendre(); return; }
    const ia = ev.target.closest('[data-ia]');
    if (ia) { ia.disabled = true; try { await api('POST', `/continuite/interventions/${ia.dataset.id}/action`, { action: ia.dataset.ia, version: Number(ia.dataset.v), motif: document.querySelector(`[data-motif="${ia.dataset.id}"]`)?.value || undefined }); message = TXT[L].fait; } catch (err) { message = err.message; } rendre(); return; }
    const mb = ev.target.closest('[data-mah]');
    if (mb) { mb.disabled = true; const corps = { action: 'etape', etape: mb.dataset.etape, version: Number(mb.dataset.v) };
      const d = document.querySelector(`[data-mdest="${mb.dataset.mah}"]`); if (d && mb.dataset.etape === 'place_confirmee') corps.destination_id = Number(d.value);
      try { await api('POST', `/trajectoires/${mb.dataset.mah}/action`, corps); message = TXT[L].fait; } catch (err) { message = err.message; } rendre(); return; }
    const ma = ev.target.closest('[data-mact]');
    if (ma) { ma.disabled = true; try { await api('POST', `/trajectoires/${ma.dataset.id}/action`, { action: ma.dataset.mact, version: Number(ma.dataset.v), motif: document.querySelector(`[data-mmotif="${ma.dataset.id}"]`)?.value }); message = TXT[L].fait; } catch (err) { message = err.message; } rendre(); return; }
    const lu = ev.target.closest('[data-lu]');
    if (lu) { try { await api('POST', `/reseau/messages/${lu.dataset.lu}/lu`, {}); } catch (err) { message = err.message; } rendre(); return; }
    const env = ev.target.closest('[data-envoi]');
    if (env) { const corps = document.querySelector(`[data-rep="${env.dataset.envoi}"]`)?.value.trim(); if (!corps) return;
      try { await api('POST', '/reseau/messages', { a_etablissement_id: Number(env.dataset.a), fil_id: Number(env.dataset.envoi), corps }); message = TXT[L].m_envoye; } catch (err) { message = err.message; } rendre(); return; }
    const b = ev.target.closest('[data-iv]');
    if (b) {
      b.disabled = true; const corps = { etape: b.dataset.iv };
      if (document.getElementById('iv-pos')?.checked) { const p = await position(); if (p) Object.assign(corps, { latitude: p.coords.latitude, longitude: p.coords.longitude, horodatage: new Date(p.timestamp).toISOString(), consentement: true }); }
      try { await api('POST', `/visites/${b.dataset.id}/pointer`, corps); message = TXT[L].fait; }
      catch (err) { if (corps.latitude != null) { try { await api('POST', `/visites/${b.dataset.id}/pointer`, { etape: corps.etape }); message = TXT[L].fait; } catch (e2) { message = e2.message; } } else message = err.message; }
      rendre(); return;
    }
    if (ev.target.id === 'iv-sortir') { await fetch('/api/deconnexion', { method: 'POST', headers: { Authorization: `Bearer ${jeton}` } }).catch(() => {}); try { localStorage.removeItem('arrimo-token'); } catch { /* */ } location.replace('/'); }
  });
  if (!jeton) location.replace('/'); else rendre();
})();
